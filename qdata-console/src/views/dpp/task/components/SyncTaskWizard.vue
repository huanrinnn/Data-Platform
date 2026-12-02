<script setup lang="ts">
import ScheduleEditor from './ScheduleEditor.vue'
import { computed, h, reactive, ref, watch } from 'vue'
import {
  NAlert,
  NButton,
  NCheckbox,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NForm,
  NFormItem,
  NInput,
  NRadioButton,
  NRadioGroup,
  NSelect,
  NSpace,
  NSpin,
  NStep,
  NSteps,
  NSwitch,
  useMessage,
  type DataTableColumns,
  type SelectOption,
} from 'naive-ui'
import { PhArrowLeft, PhArrowRight, PhCheck } from '@phosphor-icons/vue'
import { useAuthStore } from '@/stores/auth'
import { useProjectStore } from '@/stores/project'
import { listDppDataSource, type DataSourceItem } from '@/api/da/datasource'
import { listUser } from '@/api/system/user'
import { taskCatApi, type CatNode } from '@/api/att/cat'
import { createEtlTaskFront, deleteEtlTask } from '@/api/dpp/task'
import {
  buildCreateTableSql,
  createTargetTable,
  getTaskGraph,
  listDbColumns,
  listDbTables,
  submitSyncTask,
  updateSyncTask,
  type DbColumn,
  type NodeField,
  type SyncNode,
  type SyncRelation,
} from '@/api/dpp/sync'
import { describeActionError } from '../../shared/action-error'
import { describeDatasourceError } from '../../datasource/datasource-error'
import {
  buildSyncNodes,
  buildCreateTableColumns,
  decideWriteMode,
  resolveTargetTableName,
  type TargetNamingMode,
} from './build-sync-nodes'

/**
 * 单表同步向导：读取 → 字段映射 → 写入。
 *
 * 新建与编辑共用同一套界面与报文：
 * - 新建：createEtlTaskFront（草稿）→ createEtlTaskFrontPostposition（编排）
 * - 编辑：updateQuery/{id} 回填 → updateEtlTask（后端不允许改已上线任务，需先下线）
 */
const props = defineProps<{ show: boolean; taskId?: number | null }>()
const emit = defineEmits<{
  (e: 'update:show', v: boolean): void
  (e: 'created'): void
  (e: 'saved'): void
}>()

const message = useMessage()
const auth = useAuthStore()
const project = useProjectStore()

const step = ref(1)
const submitting = ref(false)
const loadingTables = ref(false)
const loadingSourceCols = ref(false)
const loadingTask = ref(false)
/** 非空表示当前是「编辑已有任务」 */
const editingId = ref<number | null>(null)

// ---------- 数据源 ----------
const datasources = ref<DataSourceItem[]>([])
const dsOptions = computed<SelectOption[]>(() =>
  datasources.value.map((d) => ({
    label: `${d.datasourceName}（${d.datasourceType} ${d.ip}:${d.port}）${d.validFlag === false ? ' · 已停用' : ''}`,
    value: d.id as number,
    disabled: d.validFlag === false,
  })),
)
const dsById = (id: number | null) => datasources.value.find((d) => d.id === id)

async function loadDatasources() {
  try {
    const res = await listDppDataSource({
      pageNum: 1,
      pageSize: 200,
      projectCode: project.currentCode || undefined,
    })
    datasources.value = res.data?.rows || []
  } catch {
    datasources.value = []
  }
}

// ---------- 第 1 步：读取 ----------
const form = reactive({
  sourceDsId: null as number | null,
  sourceTable: null as string | null,
})
const sourceTables = ref<Array<{ tableName: string; tableComment?: string }>>([])
const sourceColumns = ref<DbColumn[]>([])
const sourceTableOptions = computed<SelectOption[]>(() =>
  sourceTables.value.map((t) => ({
    label: t.tableComment ? `${t.tableName}（${t.tableComment}）` : t.tableName,
    value: t.tableName,
  })),
)

async function loadTables(dsId: number, target: 'source' | 'target') {
  if (target === 'source') loadingTables.value = true
  try {
    const res = await listDbTables(dsId)
    const list = res.data || []
    if (target === 'source') sourceTables.value = list
    else targetTables.value = list
  } catch {
    if (target === 'source') sourceTables.value = []
    else targetTables.value = []
  } finally {
    if (target === 'source') loadingTables.value = false
  }
}

watch(
  () => form.sourceDsId,
  async (id) => {
    form.sourceTable = null
    sourceColumns.value = []
    mapping.value = []
    if (id) await loadTables(id, 'source')
  },
)

async function onSourceTableChange(table: string) {
  const ds = dsById(form.sourceDsId)
  if (!ds || !table) return
  loadingSourceCols.value = true
  try {
    const res = await listDbColumns({ id: ds.id as number, type: ds.datasourceType, tableName: table })
    sourceColumns.value = res.data || []
    buildMapping()
    // 自定义模式下默认填源表名，用户在此基础上改
    if (!target.table.trim()) target.table = table
    await detectTargetTable()
  } finally {
    loadingSourceCols.value = false
  }
}

/** 切换命名方式：切到自定义时，若还是空的就用源表名做初值 */
function onNamingModeChange(mode: TargetNamingMode) {
  target.namingMode = mode
  if (mode === 'custom' && !target.table.trim()) {
    target.table = form.sourceTable || ''
  }
}

// ---------- 第 2 步：字段映射 ----------
interface MappingRow {
  checked: boolean
  source: NodeField
  targetName: string
}
const mapping = ref<MappingRow[]>([])

function toNodeField(c: DbColumn): NodeField {
  return {
    columnName: c.engName,
    columnComment: c.cnName || '',
    columnType: String(c.columnType || 'varchar').toLowerCase(),
    columnLength: c.columnLength || 255,
    columnScale: c.columnScale || 0,
    nullableFlag: String(c.nullableFlag ?? '1'),
    pkFlag: String(c.pkFlag ?? '0'),
  }
}

function buildMapping() {
  mapping.value = sourceColumns.value
    .slice()
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
    .map((c) => ({ checked: true, source: toNodeField(c), targetName: c.engName }))
}

function selectAll(value: boolean) {
  mapping.value.forEach((row) => (row.checked = value))
}

const checkedFields = computed(() => mapping.value.filter((row) => row.checked))
const duplicateTarget = computed(() => {
  const names = checkedFields.value.map((r) => r.targetName.trim())
  return names.length !== new Set(names).size
})

const mappingColumns: DataTableColumns<MappingRow> = [
  {
    title: '',
    key: '__checked',
    width: 44,
    render: (row) =>
      h(NCheckbox, {
        checked: row.checked,
        'onUpdate:checked': (v: boolean) => (row.checked = v),
      }),
  },
  {
    title: '源字段',
    key: 'source',
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium' }, row.source.columnName),
        h('span', { class: 'qd-mono text-[11px]', style: 'color: var(--qd-text-tertiary)' },
          `${row.source.columnType}(${row.source.columnLength ?? ''}${row.source.columnScale ? ',' + row.source.columnScale : ''})`),
      ]),
  },
  {
    title: '目标字段',
    key: 'targetName',
    render: (row) =>
      h(NInput, {
        value: row.targetName,
        size: 'small',
        'onUpdate:value': (v: string) => (row.targetName = v),
      }),
  },
  {
    title: '匹配',
    key: '__match',
    width: 90,
    render: (row) =>
      h(
        'span',
        { class: 'text-[12px]', style: `color:${row.targetName === row.source.columnName ? 'var(--qd-success)' : 'var(--qd-warning)'}` },
        row.targetName === row.source.columnName ? '同名' : '改名',
      ),
  },
]

// ---------- 第 3 步：写入 ----------
const target = reactive({
  dsId: null as number | null,
  table: '',
  /** 'same' 沿用源表名 / 'custom' 自定义 */
  namingMode: 'same' as TargetNamingMode,
  autoCreate: true,
  /** 'auto' = 系统自动决定（默认）；'overwrite' = 每次清空重建 */
  writeStrategy: 'auto' as 'auto' | 'overwrite',
  /** 编辑回填时记录原来的具体模式，避免自动策略覆盖用户显式选择 */
  savedWriteMode: 0,
})
const targetTables = ref<Array<{ tableName: string; tableComment?: string }>>([])
const targetExists = ref(false)
/** 目标表是否已有主键（自动策略据此决定用「按主键更新」还是「追加」） */
const targetHasPrimaryKey = ref(false)

/**
 * 写入方式自动决策 —— 用户不用再选，系统按目标表状态挑一个「不会报错」的策略：
 *   目标表将新建        → 追加（首次写入，不可能冲突）
 *   已存在 + 有主键      → 按主键更新（幂等，重复执行不报错也不丢数据）
 *   已存在 + 无主键      → 追加（不清空历史数据）
 *   用户显式选「全量覆盖」→ 先清空再写（镜像整表）
 */
const effectiveWriteMode = computed<1 | 2 | 3>(() =>
  decideWriteMode({
    strategy: target.writeStrategy,
    targetExists: targetExists.value,
    hasPrimaryKey: targetHasPrimaryKey.value,
  }),
)

const writeModeHint = computed(() => {
  if (target.writeStrategy === 'overwrite') return '每次全量覆盖：先清空目标表再写入（适合镜像整表）'
  if (!targetExists.value) return '系统自动：目标表会新建，本次是首次写入（追加）'
  if (targetHasPrimaryKey.value) return '系统自动：目标表有主键 → 按主键更新（重复执行不报错、不丢数据）'
  return '系统自动：目标表无主键 → 追加写入（不会清空已有数据）'
})

/** 读取目标表列，判断有没有主键 */
async function detectTargetPrimaryKey() {
  const ds = dsById(target.dsId)
  const name = effectiveTargetTable.value
  targetHasPrimaryKey.value = false
  if (!ds || !name || !targetExists.value) return
  try {
    const res = await listDbColumns({ id: ds.id as number, type: ds.datasourceType, tableName: name })
    targetHasPrimaryKey.value = (res.data || []).some((c) => String(c.pkFlag) === '1')
  } catch {
    targetHasPrimaryKey.value = false
  }
}

/** 自动建表失败过：界面上退回「手工执行建表语句」 */
const autoCreateBroken = ref(false)
/** 建表语句预览是否展开 */
const showDdl = ref(false)
const targetTableOptions = computed<SelectOption[]>(() =>
  targetTables.value.map((t) => ({
    label: t.tableComment ? `${t.tableName}（${t.tableComment}）` : t.tableName,
    value: t.tableName,
  })),
)

/** 实际使用的目标表名：沿用模式取源表名，自定义模式取输入值 */
const effectiveTargetTable = computed(() =>
  resolveTargetTableName(target.namingMode, form.sourceTable || '', target.table),
)

/** 源表与目标表完全相同（同库同表）时不合法，会自己读自己写 */
const sameAsSource = computed(
  () =>
    !!form.sourceDsId &&
    form.sourceDsId === target.dsId &&
    !!form.sourceTable &&
    form.sourceTable === effectiveTargetTable.value,
)

watch(
  () => target.dsId,
  async (id) => {
    targetExists.value = false
    target.table = ''
    if (id) await loadTables(id, 'target')
  },
)

async function detectTargetTable() {
  const name = effectiveTargetTable.value
  if (!target.dsId || !name) {
    targetExists.value = false
    return
  }
  if (!targetTables.value.length) await loadTables(target.dsId, 'target')
  targetExists.value = targetTables.value.some((t) => t.tableName === name)
  // 目标表存在时同步判断主键，自动写入方式要用
  if (targetExists.value) await detectTargetPrimaryKey()
  else targetHasPrimaryKey.value = false
}

/** 用户执行完建表语句后，重新拉一次表列表刷新存在性判断 */
const rechecking = ref(false)
async function recheckTarget() {
  if (!target.dsId) return
  rechecking.value = true
  try {
    await loadTables(target.dsId, 'target')
    await detectTargetTable()
    if (targetExists.value) message.success('已检测到目标表，现在可以直接试跑')
    else message.warning('仍未检测到目标表，请确认建表语句已在目标库执行')
  } finally {
    rechecking.value = false
  }
}

// 目标表名（自动生成/手填）变化时刷新存在性，并给自动建表一次重试机会
watch([effectiveTargetTable, () => target.dsId], () => {
  autoCreateBroken.value = false
  void detectTargetTable()
})

const ddl = computed(() =>
  effectiveTargetTable.value && checkedFields.value.length
    ? buildCreateTableSql(
        effectiveTargetTable.value,
        checkedFields.value.map((r) => ({ ...r.source, columnName: r.targetName })),
      )
    : '',
)

/** 建表语句一键复制（本环境后端无建表接口，只能人工执行） */
async function copyDdl() {
  if (!ddl.value) return
  try {
    await navigator.clipboard.writeText(ddl.value)
    message.success('建表语句已复制')
  } catch {
    message.warning('复制失败，请手动选中上面的语句复制')
  }
}

// ---------- 任务配置 ----------
const taskConfig = reactive({
  name: '',
  catCode: null as string | null,
  personCharge: '',
  contactNumber: '',
  description: '',
  executionType: 'PARALLEL',
  crontab: '0 0 2 * * ?',
  actuator: 'DATAX',
})
const catOptions = ref<SelectOption[]>([])

// ---------- 负责人：下拉选择，选中后自动带出联系方式 ----------
const users = ref<Array<{ userId?: number; nickName?: string; userName?: string; phonenumber?: string }>>([])
const userOptions = computed<SelectOption[]>(() =>
  users.value
    .filter((u) => u.userId != null)
    .map((u) => ({
      label: `${u.nickName || u.userName}${u.userName && u.nickName ? `（${u.userName}）` : ''}`,
      value: String(u.userId),
    })),
)

async function loadUsers() {
  try {
    const res = await listUser({ pageNum: 1, pageSize: 200, status: '0' })
    users.value = res.rows || []
  } catch {
    users.value = []
  }
  // 没有用户列表权限时，至少保证「负责人」能选中当前登录人，不阻断新建
  if (!users.value.length && auth.userId) {
    users.value = [{ userId: Number(auth.userId), nickName: auth.nickName || auth.userName || '当前用户' }]
  }
}

/** 选中负责人后同步联系方式（手机号），减少手填 */
function onPersonChargeChange(value: string | null) {
  const user = users.value.find((u) => String(u.userId) === String(value))
  if (user?.phonenumber) {
    taskConfig.contactNumber = user.phonenumber
  }
}

const executionTypeOptions: SelectOption[] = [
  { label: '并行', value: 'PARALLEL' },
  { label: '串行', value: 'SERIAL' },
]

watch(
  () => props.show,
  async (show) => {
    if (!show) return
    reset()
    await Promise.all([loadDatasources(), loadCats(), loadUsers()])
    // 编辑模式：回填已有任务
    if (props.taskId) {
      await loadTaskForEdit(props.taskId)
      return
    }
    // 用户列表到位后再补默认负责人与联系方式
    if (!taskConfig.personCharge && auth.userId) {
      taskConfig.personCharge = String(auth.userId)
    }
    if (taskConfig.personCharge) onPersonChargeChange(taskConfig.personCharge)
  },
)

/** 编辑模式：把已有任务的节点编排反解回表单 */
async function loadTaskForEdit(taskId: number) {
  loadingTask.value = true
  try {
    const graph = (await getTaskGraph(taskId)).data
    if (!graph) throw new Error('读取任务失败')
    editingId.value = taskId
    Object.assign(taskConfig, {
      name: graph.name || '',
      catCode: graph.catCode || null,
      personCharge: graph.personCharge ? String(graph.personCharge) : '',
      contactNumber: graph.contactNumber || '',
      description: graph.description || '',
      executionType: graph.executionType || 'PARALLEL',
      crontab: graph.crontab || graph.cronExpression || '0 0 2 * * ?',
      actuator: graph.actuator || 'DATAX',
    })

    const nodes = graph.taskDefinitionList || []
    const readerNode = nodes.find((n) => String(n.componentType) === '1')
    const writerNode = nodes.find((n) => String(n.componentType) === '91')
    const readerParams = (readerNode?.taskParams || {}) as Record<string, unknown>
    const writerParams = (writerNode?.taskParams || {}) as Record<string, unknown>

    const readerDs = (readerParams.readerDatasource || {}) as Record<string, unknown>
    const writerDs = (writerParams.writerDatasource || {}) as Record<string, unknown>
    const sourceDsId = Number(readerDs.datasourceId ?? readerDs.datasource_id ?? 0) || null
    const targetDsId =
      Number(writerDs.datasourceId ?? writerDs.target_asset_id ?? 0) || null

    form.sourceDsId = sourceDsId
    form.sourceTable = (readerParams.table_name as string) || null
    if (sourceDsId) await loadTables(sourceDsId, 'source')
    if (targetDsId) {
      target.dsId = targetDsId
      await loadTables(targetDsId, 'target')
    }
    const targetTableName = (writerParams.target_table_name as string) || ''
    target.namingMode = targetTableName && targetTableName === form.sourceTable ? 'same' : 'custom'
    target.table = targetTableName
    const savedMode = [1, 2, 3].includes(Number(writerParams.writeModeType)) ? Number(writerParams.writeModeType) : 2
    target.savedWriteMode = savedMode
    target.writeStrategy = savedMode === 1 ? 'overwrite' : 'auto'
    await detectTargetTable()

    // 源字段（读节点）与目标列名（写节点）按顺序对齐
    const readerFields = (readerParams.tableFields || []) as Array<Record<string, unknown>>
    sourceColumns.value = readerFields.map((f, index) => ({
      engName: String(f.columnName || ''),
      cnName: String(f.columnComment || ''),
      columnType: String(f.columnType || 'varchar').toUpperCase(),
      columnLength: Number(f.columnLength) || undefined,
      columnScale: Number(f.columnScale) || undefined,
      nullableFlag: String(f.nullableFlag ?? '1'),
      pkFlag: String(f.pkFlag ?? '0'),
      sortOrder: index + 1,
    }))
    const targetColumns = (writerParams.target_columns || writerParams.columns || []) as string[]
    mapping.value = sourceColumns.value.map((c, index) => ({
      checked: true,
      source: toNodeField(c),
      targetName: targetColumns[index] || c.engName,
    }))
  } catch (error) {
    message.error(describeActionError(error))
    emit('update:show', false)
  } finally {
    loadingTask.value = false
  }
}

async function loadCats() {
  try {
    const res = await taskCatApi.list()
    catOptions.value = (res.data || []).map((item: CatNode) => ({
      label: item.name || String(item.id),
      value: item.code || '',
    }))
  } catch {
    catOptions.value = []
  }
}

function reset() {
  step.value = 1
  editingId.value = null
  Object.assign(form, { sourceDsId: null, sourceTable: null })
  Object.assign(target, { dsId: null, table: '', namingMode: 'same', autoCreate: true, writeStrategy: 'auto', savedWriteMode: 0 })
  sourceTables.value = []
  sourceColumns.value = []
  targetTables.value = []
  targetExists.value = false
  autoCreateBroken.value = false
  showDdl.value = false
  mapping.value = []
  Object.assign(taskConfig, {
    name: '',
    catCode: catOptions.value[0]?.value ?? null,
    personCharge: auth.userId ? String(auth.userId) : '',
    contactNumber: '',
    description: '',
    executionType: 'PARALLEL',
    crontab: '0 0 2 * * ?',
    actuator: 'DATAX',
  })
}

function close() {
  emit('update:show', false)
}

// ---------- 步骤校验 ----------
function validateStep(current: number): string | null {
  if (current === 1) {
    if (!form.sourceDsId) return '请选择源数据源'
    if (!form.sourceTable) return '请选择源表'
    if (!sourceColumns.value.length) return '该表没有读到字段'
  }
  if (current === 2) {
    if (!checkedFields.value.length) return '至少保留一个要同步的字段'
    if (duplicateTarget.value) return '目标字段名有重复，请修改'
    if (checkedFields.value.some((r) => !r.targetName.trim())) return '目标字段名不能为空'
  }
  return null
}

function next() {
  const error = validateStep(step.value)
  if (error) {
    message.warning(error)
    return
  }
  step.value = Math.min(3, step.value + 1)
}

function prev() {
  step.value = Math.max(1, step.value - 1)
}

// ---------- 提交 ----------
/** 组装节点报文（纯函数见 build-sync-nodes.ts，便于单测） */
function buildNodes() {
  const src = dsById(form.sourceDsId)
  const dst = dsById(target.dsId)
  const srcCfg = parseConfig(src?.datasourceConfig)
  const dstCfg = parseConfig(dst?.datasourceConfig)

  const fields = checkedFields.value.map((r) => ({ ...r.source, columnName: r.targetName.trim() }))

  return buildSyncNodes({
    source: {
      datasourceId: src?.id as number,
      datasourceType: src?.datasourceType,
      datasourceConfig: src?.datasourceConfig,
      ip: src?.ip,
      port: Number(src?.port) || undefined,
      dbname: srcCfg.dbname as string | undefined,
      tableName: form.sourceTable as string,
    },
    target: {
      datasourceId: dst?.id as number,
      datasourceType: dst?.datasourceType,
      datasourceConfig: dst?.datasourceConfig,
      ip: dst?.ip,
      port: Number(dst?.port) || undefined,
      dbname: dstCfg.dbname as string | undefined,
      tableName: effectiveTargetTable.value,
    },
    fields,
    autoCreate: target.autoCreate,
    // 写入方式由系统自动决定（见 effectiveWriteMode 的规则），用户不需要选
    writeMode: effectiveWriteMode.value,
    projectId: project.currentId ?? undefined,
    projectCode: project.currentCode || undefined,
  })
}


function parseConfig(raw?: string): Record<string, unknown> {
  try {
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

async function submit() {
  if (!taskConfig.name.trim()) {
    message.warning('请填写任务名称')
    return
  }
  if (!taskConfig.catCode) {
    message.warning('请选择任务类目')
    return
  }
  if (!taskConfig.crontab.trim()) {
    message.warning('请填写调度 cron')
    return
  }
  if (!target.dsId) {
    message.warning('请选择目标数据源')
    return
  }
  if (!effectiveTargetTable.value) {
    message.warning('请先选择源表，或切到「自定义表名」填写目标表')
    return
  }
  if (sameAsSource.value) {
    message.warning('源表与目标表是同一张表，请改成自定义表名或更换目标数据源')
    return
  }
  if (!targetExists.value && !target.autoCreate) {
    message.warning(
      `目标表「${effectiveTargetTable.value}」不存在且未开启自动建表，请勾选「表不存在时自动建表」`,
    )
    return
  }

  submitting.value = true
  let taskId: number | null = null
  // 只有"本次新建的草稿"才允许在失败时回滚删除；
  // 编辑模式下 taskId 是原任务 id，保存失败绝不能把用户原来的任务删掉。
  let createdDraftId: number | null = null
  try {
    // 0) 自动建表：必须在建任务之前完成（DataX 初始化即校验目标表）
    if (!targetExists.value && target.autoCreate) {
      const dst = dsById(target.dsId)
      const dstCfg = parseConfig(dst?.datasourceConfig)
      const autoColumns = buildCreateTableColumns(
        checkedFields.value.map((r) => ({ ...r.source, columnName: r.targetName.trim() })),
        // 目标库类型：DM 风格类型（VARCHAR2/CLOB/NUMBER）要按目标库归一化，否则 MySQL 建表会报语法错误
        dst?.datasourceType,
      )
      try {
        await createTargetTable({
          datasourceType: dst?.datasourceType || '',
          datasourceConfig: dst?.datasourceConfig,
          ip: dst?.ip,
          port: Number(dst?.port) || undefined,
          dbname: dstCfg.dbname as string | undefined,
          tableName: effectiveTargetTable.value,
          tableComment: `${form.sourceTable || ''} 同步自 数据研发`,
          columnsList: autoColumns,
        })
        targetExists.value = true
        message.success(`已在目标库创建表 ${effectiveTargetTable.value}`)
      } catch (createError) {
        // 自动建表失败：切到「手工执行」模式，把 DDL 复制到剪贴板
        autoCreateBroken.value = true
        try {
          await navigator.clipboard.writeText(ddl.value)
        } catch {
          /* 剪贴板不可用不阻断提示 */
        }
        message.error(
          `自动建表失败：${describeDatasourceError(createError)}。建表语句已尝试复制到剪贴板，可手工执行后再保存。`,
          { duration: 9000 },
        )
        return
      }
    }

    // 1) 新建才建草稿（拿到 id 才能提交节点）；编辑直接用已有 id
    if (editingId.value) {
      taskId = editingId.value
    } else {
      const draft = await createEtlTaskFront({
        name: taskConfig.name.trim(),
        type: '1',
        catCode: taskConfig.catCode || undefined,
        projectId: project.currentId ?? undefined,
        projectCode: project.currentCode ? Number(project.currentCode) : undefined,
        personCharge: taskConfig.personCharge || undefined,
        contactNumber: taskConfig.contactNumber || undefined,
        description: taskConfig.description || undefined,
        executionType: taskConfig.executionType,
        crontab: taskConfig.crontab.trim(),
        scheduler: 'QUARTZ',
        actuator: taskConfig.actuator,
        draftJson: '{}',
      })
      taskId = draft.data?.id ?? null
      if (!taskId) throw new Error('创建草稿任务失败：未返回任务 id')
      createdDraftId = taskId
    }

    // 2) 提交节点编排（新建走 createEtlTaskFrontPostposition，编辑走 updateEtlTask）
    const { nodes, relations, locations } = buildNodes()
    const payload = {
      id: String(taskId),
      projectId: project.currentId ?? undefined,
      projectCode: project.currentCode ? Number(project.currentCode) : undefined,
      name: taskConfig.name.trim(),
      type: '1' as const,
      catCode: taskConfig.catCode || '',
      personCharge: taskConfig.personCharge || undefined,
      contactNumber: taskConfig.contactNumber || undefined,
      description: taskConfig.description || undefined,
      executionType: taskConfig.executionType,
      crontab: taskConfig.crontab.trim(),
      scheduler: 'QUARTZ' as const,
      actuator: taskConfig.actuator,
      releaseState: editingId.value ? undefined : '0',
      locations,
      taskRelationJson: JSON.stringify(relations),
      taskDefinitionList: JSON.stringify(nodes),
    }
    if (editingId.value) await updateSyncTask(payload)
    else await submitSyncTask(payload)

    if (editingId.value) {
      message.success(`已保存「${taskConfig.name}」的配置`)
      emit('saved')
      close()
      return
    }

    if (targetExists.value) {
      message.success(`已创建同步任务「${taskConfig.name}」，可直接试跑`)
    } else {
      // 表还不存在：把建表语句直接放进剪贴板，减少用户找 SQL 的动作
      try {
        await navigator.clipboard.writeText(ddl.value)
        message.warning(
          `已创建「${taskConfig.name}」。目标表 ${effectiveTargetTable.value} 尚不存在，建表语句已复制到剪贴板：请执行后点任务列表「立即执行」。`,
          { duration: 8000 },
        )
      } catch {
        message.warning(
          `已创建「${taskConfig.name}」。目标表 ${effectiveTargetTable.value} 尚不存在，请先执行建表语句再试跑。`,
          { duration: 8000 },
        )
      }
    }
    emit('created')
    close()
  } catch (error) {
    // 编排失败时只回滚"本次新建的草稿"，避免留下空任务；
    // 编辑模式（createdDraftId 为 null）什么都不删，否则会把原任务删掉
    if (createdDraftId) {
      try {
        await deleteEtlTask(createdDraftId)
      } catch {
        /* 回滚失败不掩盖原始错误 */
      }
    }
    message.error(`保存同步任务失败：${describeActionError(error)}`)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <NDrawer :show="show" :width="980" placement="right" @update:show="(v: boolean) => emit('update:show', v)">
    <NDrawerContent :title="editingId ? '编辑同步任务' : '新建同步任务'" closable>
      <NSpin :show="loadingTask">
        <NSteps :current="step" size="small" class="mb-5">
          <NStep title="读取" description="选择源数据源与表" />
          <NStep title="字段映射" description="确认同步哪些字段" />
          <NStep title="写入" description="目标表、建表与调度" />
        </NSteps>

        <!-- 第 1 步 -->
        <div v-if="step === 1" class="flex flex-col gap-4">
          <div class="grid grid-cols-2 gap-4">
            <NForm label-placement="top">
              <NFormItem label="源数据源">
                <NSelect
                  v-model:value="form.sourceDsId"
                  :options="dsOptions"
                  filterable
                  placeholder="选择已启用的数据源"
                />
              </NFormItem>
            </NForm>
            <NForm label-placement="top">
              <NFormItem :label="`源表${loadingTables ? '（加载中…）' : ''}`">
                <NSelect
                  v-model:value="form.sourceTable"
                  :options="sourceTableOptions"
                  :disabled="!form.sourceDsId"
                  filterable
                  clearable
                  placeholder="选择要同步的表"
                  @update:value="onSourceTableChange"
                />
              </NFormItem>
            </NForm>
          </div>

          <NAlert v-if="!datasources.length" type="warning" :bordered="false">
            当前项目还没有可用的数据源，请先在「数据连接」里新建并启用。
          </NAlert>

          <div
            v-if="sourceColumns.length"
            class="rounded-md px-3 py-2 text-[13px]"
            :style="{ background: 'var(--qd-bg-sunken)', color: 'var(--qd-text-secondary)' }"
          >
            已读取 <span class="qd-num font-semibold">{{ sourceColumns.length }}</span> 个字段，下一步确认映射关系。
          </div>
        </div>

        <!-- 第 2 步 -->
        <div v-else-if="step === 2" class="flex flex-col gap-3">
          <div class="flex items-center gap-2">
            <NButton size="tiny" secondary @click="selectAll(true)">全选</NButton>
            <NButton size="tiny" secondary @click="selectAll(false)">全不选</NButton>
            <NButton size="tiny" quaternary @click="buildMapping">恢复默认</NButton>
            <span class="qd-caption ml-auto">
              已选 <span class="qd-num">{{ checkedFields.length }}</span> / {{ mapping.length }} 个字段
            </span>
          </div>
          <NDataTable
            :columns="mappingColumns"
            :data="mapping"
            size="small"
            :max-height="360"
            :row-key="(row: MappingRow) => row.source.columnName"
          />
          <NAlert v-if="duplicateTarget" type="error" :bordered="false">目标字段名存在重复</NAlert>
        </div>

        <!-- 第 3 步 -->
        <div v-else class="flex flex-col gap-4">
          <div class="grid grid-cols-2 gap-4">
            <NForm label-placement="top">
              <NFormItem label="目标数据源">
                <NSelect v-model:value="target.dsId" :options="dsOptions" filterable placeholder="选择写入的数据源" />
              </NFormItem>
            </NForm>
            <NForm label-placement="top">
              <NFormItem label="目标表命名">
                <NRadioGroup
                  :value="target.namingMode"
                  size="small"
                  @update:value="onNamingModeChange"
                >
                  <NRadioButton value="same">沿用源表名</NRadioButton>
                  <NRadioButton value="custom">自定义表名</NRadioButton>
                </NRadioGroup>
              </NFormItem>
            </NForm>
            <NForm label-placement="top">
              <NFormItem :label="target.namingMode === 'same' ? '目标表（同源表）' : '目标表'">
                <NInput
                  v-if="target.namingMode === 'same'"
                  :value="effectiveTargetTable"
                  disabled
                  placeholder="先选择源表"
                />
                <NSelect
                  v-else
                  v-model:value="target.table"
                  :options="targetTableOptions"
                  tag
                  filterable
                  clearable
                  :disabled="!target.dsId"
                  placeholder="选择已有表，或直接输入新表名"
                  @update:value="detectTargetTable"
                />
              </NFormItem>
            </NForm>
          </div>

          <NAlert v-if="sameAsSource" type="error" :bordered="false">
            源表与目标表是同一张表（同数据源同名），会自己读自己写，请改成自定义表名或换目标数据源。
          </NAlert>

          <div class="flex flex-wrap items-center gap-4">
            <div class="flex items-center gap-2">
              <NSwitch v-model:value="target.autoCreate" />
              <span class="text-[13px]">表不存在时自动建表</span>
            </div>
            <div
              class="text-[12px]"
              :style="{ color: targetExists ? 'var(--qd-success)' : 'var(--qd-warning)' }"
            >
              {{
                !effectiveTargetTable
                  ? '请先选择源表'
                  : targetExists
                    ? '目标表已存在，将直接写入'
                    : target.autoCreate
                      ? '目标表不存在，保存时自动创建'
                      : '目标表不存在，请开启自动建表'
              }}
            </div>
            <NSelect
              v-model:value="target.writeStrategy"
              class="w-[190px]"
              :options="[
                { label: '自动（推荐）', value: 'auto' },
                { label: '每次全量覆盖', value: 'overwrite' },
              ]"
            />
            <NButton size="tiny" quaternary :loading="rechecking" :disabled="!target.dsId" @click="recheckTarget">
              重新检测表
            </NButton>
          </div>

          <!-- 写入方式：系统自动决定，用户只需要知道结果 -->
          <div class="mt-2 rounded-md px-3 py-2 text-[13px]" :style="{ background: 'var(--qd-bg-sunken)' }">
            {{ writeModeHint }}
          </div>

          <NAlert v-if="targetExists" type="warning" :bordered="false" class="mt-2">
            <div>
              目标表已存在，将直接写入。系统会按目标表状态自动选写入方式：
              有主键 → <b>按主键更新</b>（重复执行不报错、不丢数据）；无主键 → <b>追加</b>（建议先给目标表建主键）。
            </div>
            <div class="mt-1">
              若目标表有 <b>NOT NULL</b> 列而源数据里有空值，这些行会被判为脏数据丢弃。
              同步的职责是"一行不落地搬过来"：想保证完整，就填一个<b>新表名</b>（保存时自动建表，列一律允许为空），
              非空/唯一等约束留给「数据加工」或数据质量环节。
            </div>
          </NAlert>

          <!-- 表不存在：默认走「保存时自动建表」；只有自动建表真的失败过，才退回手工执行 -->
          <div v-if="target.autoCreate && !targetExists && ddl" class="rounded-md border px-3 py-2" :style="{ borderColor: 'var(--qd-border)' }">
            <template v-if="!autoCreateBroken">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[13px] font-medium">
                  目标表 <span class="qd-mono">{{ effectiveTargetTable }}</span> 不存在，保存任务时会自动创建
                </span>
                <NButton size="tiny" quaternary @click="showDdl = !showDdl">
                  {{ showDdl ? '收起建表语句' : '预览建表语句' }}
                </NButton>
              </div>
              <pre v-if="showDdl" class="qd-mono mt-2 max-h-[140px] overflow-auto text-[11px] leading-relaxed" :style="{ color: 'var(--qd-text-secondary)' }">{{ ddl }}</pre>
            </template>
            <template v-else>
              <div class="flex items-center justify-between gap-2">
                <span class="text-[13px] font-medium">自动建表没成功，请手工执行建表语句</span>
                <NSpace>
                  <NButton size="tiny" secondary @click="copyDdl">复制建表语句</NButton>
                  <NButton size="tiny" quaternary :loading="rechecking" @click="recheckTarget">我已执行，重新检测</NButton>
                </NSpace>
              </div>
              <pre class="qd-mono mt-2 max-h-[140px] overflow-auto text-[11px] leading-relaxed" :style="{ color: 'var(--qd-text-secondary)' }">{{ ddl }}</pre>
              <NAlert type="warning" :bordered="false" class="mt-2">
                后端返回了错误（原因见提示），通常是后端未包含建表接口或目标库连接失败。
                把上面的 SQL 在目标库执行一次，再点「我已执行，重新检测」即可继续。
              </NAlert>
            </template>
          </div>

          <div class="qd-divider" />

          <NForm label-placement="top">
            <div class="grid grid-cols-2 gap-x-4">
              <NFormItem label="任务名称" class="col-span-2">
                <NInput v-model:value="taskConfig.name" placeholder="如：客户表同步" />
              </NFormItem>
              <NFormItem label="任务类目">
                <NSelect v-model:value="taskConfig.catCode" :options="catOptions" placeholder="选择类目" />
              </NFormItem>
              <NFormItem label="执行方式">
                <NSelect v-model:value="taskConfig.executionType" :options="executionTypeOptions" />
              </NFormItem>
              <NFormItem label="负责人">
                <NSelect
                  v-model:value="taskConfig.personCharge"
                  :options="userOptions"
                  filterable
                  placeholder="选择负责人"
                  @update:value="onPersonChargeChange"
                />
              </NFormItem>
              <NFormItem label="联系方式">
                <NInput
                  v-model:value="taskConfig.contactNumber"
                  placeholder="选择负责人后自动填入手机号，可修改"
                />
              </NFormItem>
              <NFormItem label="调度 cron">
                <ScheduleEditor v-model:cron="taskConfig.crontab" />
              </NFormItem>
              <NFormItem label="描述">
                <NInput v-model:value="taskConfig.description" placeholder="可选" />
              </NFormItem>
            </div>
          </NForm>
        </div>
      </NSpin>

      <template #footer>
        <NSpace justify="space-between" class="w-full">
          <NButton @click="close">取消</NButton>
          <NSpace>
            <NButton v-if="step > 1" secondary @click="prev">
              <template #icon><PhArrowLeft :size="15" /></template>
              上一步
            </NButton>
            <NButton v-if="step < 3" type="primary" @click="next">
              下一步
              <template #icon><PhArrowRight :size="15" /></template>
            </NButton>
            <NButton v-else type="primary" :loading="submitting" @click="submit">
              <template #icon><PhCheck :size="15" /></template>
              {{ editingId ? '保存修改' : '创建任务' }}
            </NButton>
          </NSpace>
        </NSpace>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
