<script setup lang="ts">
import ScheduleEditor from '../task/components/ScheduleEditor.vue'
import { computed, h, reactive, ref, watch } from 'vue'
import {
  NAlert,
  NButton,
  NCard,
  NCheckbox,
  NCollapse,
  NCollapseItem,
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
  NSwitch,
  NTag,
  useMessage,
  type DataTableColumns,
  type SelectOption,
} from 'naive-ui'
import { PhCheck, PhPlus, PhTrash } from '@phosphor-icons/vue'
import { useAuthStore } from '@/stores/auth'
import { useProjectStore } from '@/stores/project'
import { listDppDataSource, type DataSourceItem } from '@/api/da/datasource'
import { listUser } from '@/api/system/user'
import { dataDevCatApi } from '@/api/att/cat'
import { createEtlTaskFront, deleteEtlTask, updateEtlTaskCrontab } from '@/api/dpp/task'
import { getTaskGraph, listDbColumns, listDbTables, submitSyncTask, updateDevTask, type DbColumn } from '@/api/dpp/sync'
import { alterTargetTable, renameTargetColumns } from '@/api/dpp/sync'
import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'
import { buildDevTaskNode } from '../task/components/build-dev-node'
import CleanRecipeModal from '../task/components/CleanRecipeModal.vue'
import { normalizeDbType } from '../task/components/build-sync-nodes'
import { describeActionError } from '../shared/action-error'
import {
  buildProcessSql,
  defaultNullReplacement,
  findNullRiskColumns,
  findRenameCandidates,
  findUncoveredRequiredColumns,
  isSameTable,
  type FieldRule,
  type ProcessTargetMode,
} from './build-process-sql'
import {
  buildDraftJson as buildDraftJsonFromSnapshot,
  buildProcessConfigSnapshot,
  hydrateRowRules,
  parseProcessConfig,
  type RowRuleState,
  type SavedProcessConfig,
} from './process-config'

/**
 * 数据加工配置器（可视化，不要求会写 SQL）。
 *
 * 用户只需要：选源表 → 勾要哪些字段 → 给字段选"怎么加工" → 目标表新建或选已有表。
 * SQL 由 `buildProcessSql` 生成；懂 SQL 的人可以在「高级」里看/改，但默认不暴露。
 */
const props = defineProps<{ show: boolean; taskId?: number | null }>()
const emit = defineEmits<{
  (e: 'update:show', v: boolean): void
  (e: 'saved'): void
}>()

const message = useMessage()
const auth = useAuthStore()
const project = useProjectStore()

const PROCESS_CAT_NAME = '数据加工'
const processCatCode = ref('')

const saving = ref(false)
const loading = ref(false)
const editingId = ref<number | null>(null)
const loadedCode = ref('')
const loadedDraft = ref('')

/**
 * 加工配置的序列化/回填逻辑放在 process-config.ts（纯函数，有单测）：
 * parseProcessConfig / buildProcessConfigSnapshot / buildDraftJson / hydrateRowRules
 */
function readProcessConfig(draftJson?: string): SavedProcessConfig | null {
  return parseProcessConfig(draftJson)
}

/** 组装 draft_json：保留原有其它字段（如执行延迟/重试配置），只覆盖 processConfig */
function buildDraftJson(): string {
  return buildDraftJsonFromSnapshot(
    loadedDraft.value,
    buildProcessConfigSnapshot({
      sourceTable: form.sourceTable,
      targetMode: form.targetMode,
      targetTable: form.targetTable,
      distinct: form.distinct,
      fields: form.fields,
      rowRules: rowRules.value,
      advanced: form.advanced,
      sql: form.sql,
    }),
  )
}
const loadingColumns = ref(false)

// ---------- 数据源 / 表 ----------
const datasources = ref<DataSourceItem[]>([])
const tables = ref<Array<{ tableName: string; tableComment?: string }>>([])
const sourceColumns = ref<DbColumn[]>([])
const targetColumns = ref<DbColumn[]>([])
const users = ref<Array<{ userId?: number; nickName?: string; userName?: string; phonenumber?: string }>>([])

const dsOptions = computed<SelectOption[]>(() =>
  datasources.value.map((d) => ({
    label: `${d.datasourceName}（${d.datasourceType} ${d.ip}:${d.port}）${d.validFlag === false ? ' · 已停用' : ''}`,
    value: d.id as number,
    disabled: d.validFlag === false,
  })),
)
const tableOptions = computed<SelectOption[]>(() =>
  tables.value.map((t) => ({
    label: t.tableComment ? `${t.tableName}（${t.tableComment}）` : t.tableName,
    value: t.tableName,
  })),
)
const userOptions = computed<SelectOption[]>(() =>
  users.value
    .filter((u) => u.userId != null)
    .map((u) => ({
      label: `${u.nickName || u.userName}${u.userName && u.nickName ? `（${u.userName}）` : ''}`,
      value: String(u.userId),
    })),
)

// ---------- 表单 ----------
const form = reactive({
  name: '',
  datasourceId: null as number | null,
  sourceTable: null as string | null,
  targetMode: 'new' as ProcessTargetMode,
  targetTable: '',
  /** 输出字段配置 */
  fields: [] as FieldRule[],
  /** 整行去重 */
  distinct: false,
  /** 高级模式：直接编辑 SQL */
  advanced: false,
  sql: '',
  crontab: '0 0 2 * * ?',
  personCharge: '',
  contactNumber: '',
  description: '',
})

function inferTargetTable(sourceTable: string): string {
  const stripped = sourceTable.replace(/^(ods|dwd|dws|ads)_/, '')
  if (sourceTable.startsWith('ods_')) return `dwd_${stripped}`
  if (sourceTable.startsWith('dwd_')) return `dws_${stripped}`
  if (sourceTable.startsWith('dws_')) return `ads_${stripped}`
  return `dwd_${stripped}`
}

const kindOptions: SelectOption[] = [
  { label: '原样输出', value: 'plain' },
  { label: '改列名', value: 'rename' },
  { label: '拼接多列', value: 'concat' },
  { label: '值映射', value: 'map' },
  { label: '空值替换', value: 'coalesce' },
  { label: '清洗配方', value: 'clean' },
  { label: '常量列', value: 'const' },
]
const kindLabel = (kind?: string) => kindOptions.find((o) => o.value === kind)?.label || '原样输出'

// ---------- 清洗配方（规则库驱动，编译成 SQL 表达式） ----------
const cleanShow = ref(false)

// ---------- 行级清洗（过滤 / 去重），与 cleanSteps 一样存"编译后的表达式" ----------
type RowRule = RowRuleState
const rowRules = ref<RowRule[]>([])
const rowRuleCode = ref<string | null>(null)
const rowRuleOptions = ref<Array<{ label: string; value: string }>>([])
const rowRuleMeta = ref<Record<string, { name: string; schema: RowRule['schema']; kind: 'filter' | 'window' }>>({})

async function loadRowRules() {
  try {
    const res = await request.get<AjaxResult<{ rows?: Array<Record<string, unknown>> }>>('/att/cleanRule/list', { pageNum: 1, pageSize: 300 })
    const rows = (res.data?.rows || []) as Array<Record<string, unknown>>
    const rowOnes = rows.filter((r) => String(r.scope || '') === 'row')
    rowRuleOptions.value = rowOnes.map((r) => ({ label: String(r.name || r.code), value: String(r.code) }))
    const meta: Record<string, { name: string; schema: RowRule['schema']; kind: 'filter' | 'window' }> = {}
    for (const r of rowOnes) {
      let schema: RowRule['schema'] = []
      try { schema = JSON.parse(String(r.paramSchema || '[]')) } catch { schema = [] }
      const code = String(r.code)
      meta[code] = {
        name: String(r.name || code),
        schema,
        kind: /DEDUP|KEEP_BY/.test(code) ? 'window' : 'filter',
      }
    }
    rowRuleMeta.value = meta
  } catch { /* ignore */ }
}

async function addRowRule() {
  const code = rowRuleCode.value
  if (!code) return message.warning('请选择一条行级规则')
  const meta = rowRuleMeta.value[code]
  if (!meta) return
  // "取一条"类规则（去重/按优先级保留）语义上只能有一条：
  // SQL 只按第一条算 rn，允许多条只会让后面几条静默失效
  if (meta.kind === 'window' && rowRules.value.some((r) => r.kind === 'window')) {
    return message.warning('「取一条」类规则（去重/按优先级保留）只能配置一条，请先移除已有的那条')
  }
  const params: Record<string, string> = {}
  for (const p of meta.schema) params[p.key] = p.default == null ? '' : String(p.default)
  rowRules.value.push({ code, name: meta.name, kind: meta.kind, params, schema: meta.schema, expr: '' })
  rowRuleCode.value = null
  await compileRowRules()
}

/** 行级规则里还没填的必填参数（如"去重列""时间列"） */
function missingRowParams(rule: RowRule): string[] {
  return rule.schema
    .filter((p) => p.required && !String(rule.params[p.key] ?? '').trim())
    .map((p) => p.label || p.key)
}

async function compileRowRules() {
  for (const rule of rowRules.value) {
    // 必填参数没填就编译不出来（后端也只会返回空串）：
    // 直接留空并在界面上提示补齐，避免生成 `PARTITION BY  ORDER BY` 这种非法 SQL 后才发现
    if (missingRowParams(rule).length) {
      rule.expr = ''
      continue
    }
    try {
      // 行级规则没有"输入列"，列名由 params 提供，所以 column 传空串
      const res = await request.post<AjaxResult<string>>('/att/cleanRule/compile', {
        column: '', steps: [{ code: rule.code, params: rule.params }],
      })
      rule.expr = String(res.data || '')
    } catch { rule.expr = '' }
  }
}

function removeRowRule(index: number) {
  rowRules.value.splice(index, 1)
}
const cleanRow = ref<FieldRule | null>(null)

function openCleanRecipe(row: FieldRule) {
  cleanRow.value = row
  cleanShow.value = true
}

/** 按 cleanSteps 重新编译所有清洗字段，避免历史任务用旧模板 */
async function recompileCleanFields() {
  for (const field of form.fields) {
    if (field.kind !== 'clean' || !field.cleanSteps?.length) continue
    try {
      const res = await request.post<AjaxResult<string>>('/att/cleanRule/compile', {
        column: String(field.sourceName || ''),
        steps: field.cleanSteps,
      })
      if (res.data) field.expr = String(res.data)
    } catch {
      /* 编译失败就保留原表达式 */
    }
  }
}

/** 按源表类型对齐目标列（源 varchar → 目标 datetime 这类冲突，改成源类型后原样输出就不会失败） */
async function alignTargetColumnTypes() {
  if (!form.datasourceId || !form.targetTable) return message.warning('请先选择数据源与目标表')
  const srcMap = new Map(sourceColumns.value.map((col) => [String(col.engName).toLowerCase(), col]))
  const tgtMap = new Map(targetColumns.value.map((col) => [String(col.engName).toLowerCase(), col]))
  const cols: Array<Record<string, unknown>> = []
  for (const field of enabledFields.value) {
    const name = String(field.targetName || '').toLowerCase()
    const src = srcMap.get(String(field.sourceName || '').toLowerCase())
    const tgt = tgtMap.get(name)
    if (!src || !tgt) continue
    const srcType = String(src.columnType || '').toLowerCase()
    const tgtType = String(tgt.columnType || '').toLowerCase()
    const srcText = /char|text/.test(srcType)
    const tgtStrict = /date|time|int|decimal|numeric|float|double|number/.test(tgtType)
    if (srcText && tgtStrict) {
      cols.push({ colName: tgt.engName, dataType: src.columnType, dataLength: src.columnLength })
    }
  }
  if (!cols.length) return message.info('没有需要对齐的列（源与目标类型一致或无冲突）')
  try {
    const ds = await request.get<AjaxResult<Record<string, unknown>>>(`/da/dataSource/${form.datasourceId}`)
    const d = ds.data || {}
    const res = await request.post<AjaxResult<number>>('/da/dataSource/modifyColumnType', {
      datasourceType: d.datasourceType,
      datasourceConfig: d.datasourceConfig,
      ip: d.ip,
      port: d.port,
      dbname: (d.datasourceConfig as string) ? undefined : undefined,
      tableName: form.targetTable,
      columnsList: cols,
    })
    message.success(`已对齐 ${res.data ?? 0} 列，可重新执行任务`)
    await onTargetTableChange()
  } catch (error) {
    message.error((error as Error)?.message || '对齐失败')
  }
}
function applyCleanExpr(expr: string, steps?: Array<{ code: string; params: Record<string, string> }>) {
  if (!cleanRow.value) return
  const row = cleanRow.value
  // 回填校验：表达式与源字段相同时说明配方没生效（之前踩过：存成裸字段，字符串塞 DATE 列变 NULL）
  if (!expr || expr.trim() === String(row.sourceName || '').trim()) {
    message.warning('配方未生效：生成的表达式与源字段相同，请检查是否选择了规则')
    return
  }
  row.expr = expr
  row.cleanSteps = steps?.length ? steps : undefined
  cleanShow.value = false
  message.success('已应用清洗配方')
}

/** 生成 SQL（可视化模式下实时预览，高级模式下以手改为准） */
const generatedSql = computed(() => {
  if (form.advanced) return form.sql
  return buildProcessSql({
    sourceTable: form.sourceTable || '',
    targetTable: form.targetTable || '',
    targetMode: form.targetMode,
    fields: form.fields,
    distinct: form.distinct,
    rowFilters: rowRules.value.filter((r) => r.kind === 'filter').map((r) => r.expr),
    rowWindows: rowRules.value.filter((r) => r.kind === 'window').map((r) => r.expr),
  })
})

const effectiveSql = computed(() => (form.advanced ? form.sql : generatedSql.value))

/** 「写入已有表」时，目标表里不存在的输出列名 */
const missingTargetColumns = computed<string[]>(() => {
  if (form.targetMode !== 'existing' || !targetColumns.value.length) return []
  const targets = new Set(targetColumns.value.map((c) => c.engName))
  return form.fields
    .filter((f) => f.enabled)
    .map((f) => f.targetName?.trim())
    .filter((name): name is string => !!name && !targets.has(name))
})

/** 目标表列名对齐结果，用于提示与提交拦截 */
const targetWarnings = computed(() => {
  if (!missingTargetColumns.value.length) return []
  return [
    `目标表「${form.targetTable}」里没有这些列：${missingTargetColumns.value.join('、')}`,
  ]
})

const missingColumnSet = computed(() => new Set(missingTargetColumns.value))

/**
 * 「写入已有表」时目标表的必填列（NOT NULL 且无默认值）是否都被输出列覆盖。
 * 例如把 customer_id 改名成 customer_id111，目标表的 customer_id 就没人填，
 * INSERT 会报 `Field 'customer_id' doesn't have a default value`。
 */
const uncoveredRequiredColumns = computed<string[]>(() => {
  if (form.targetMode !== 'existing') return []
  return findUncoveredRequiredColumns(form.fields, targetColumns.value)
})

/** 应该"重命名目标表列"的项（源列存在、新列名不存在） */
const renameCandidates = computed(() => {
  if (form.targetMode !== 'existing') return []
  return findRenameCandidates(form.fields, targetColumns.value)
})

/** 源列可能为 NULL、但目标列必填的列（不处理会报 Column 'x' cannot be null） */
const nullRiskColumns = computed<string[]>(() => {
  if (form.targetMode !== 'existing') return []
  return findNullRiskColumns(form.fields, sourceColumns.value, targetColumns.value)
})

/** 一键给风险列加「空值替换」（数字给 0，其余给 -） */
function applyNullDefaults() {
  const risky = new Set(nullRiskColumns.value)
  form.fields = form.fields.map((field) => {
    if (!field.enabled || field.kind === 'const' || !risky.has(field.targetName?.trim())) return field
    return {
      ...field,
      kind: 'coalesce' as FieldRule['kind'],
      nullDefault: defaultNullReplacement(field.sourceType),
    }
  })
  message.success(`已为 ${risky.size} 个列配置空值替换`)
}

const renaming = ref(false)

/** 把目标表的列改成新的输出列名（ALTER TABLE ... CHANGE COLUMN） */
async function renameTargetTableColumns() {
  const dsId = form.datasourceId
  if (!dsId || !form.targetTable || !renameCandidates.value.length) return
  const ds = datasources.value.find((d) => d.id === dsId)
  const cfg = (() => {
    try {
      return ds?.datasourceConfig ? JSON.parse(ds.datasourceConfig) : {}
    } catch {
      return {}
    }
  })()

  renaming.value = true
  try {
    const res = await renameTargetColumns({
      datasourceType: String(ds?.datasourceType || ''),
      datasourceConfig: ds?.datasourceConfig,
      ip: ds?.ip,
      port: ds?.port,
      dbname: cfg.dbname,
      tableName: form.targetTable,
      renames: renameCandidates.value,
    })
    const renamed = Number(res.data ?? 0)
    await onTargetTableChange()
    const detail = renameCandidates.value.map((r) => `${r.oldName} → ${r.newName}`).join('、')
    message.success(`已重命名 ${renamed} 列${detail ? `（${detail}）` : ''}`)
  } catch (error) {
    const status = (error as { response?: { status?: number } })?.response?.status
    if (status === 404) {
      message.warning('当前后端还没有 /da/dataSource/renameColumn 接口，重新打包后端后再用；也可以点「改为新建表」')
    } else {
      message.error(describeActionError(error))
    }
  } finally {
    renaming.value = false
  }
}

/** 目标表缺列时，一键切回「新建表」 */
function switchToNewTable() {
  form.targetMode = 'new'
  form.targetTable = form.sourceTable ? inferTargetTable(form.sourceTable) : ''
  targetColumns.value = []
  message.info(`已改为新建表：${form.targetTable || '（请填表名）'}`)
}

const addingColumns = ref(false)

/** 给目标表自动补上缺失的列（后端 ALTER TABLE ADD COLUMN，已存在的列会跳过） */
async function autoAddMissingColumns() {
  const dsId = form.datasourceId
  if (!dsId || !form.targetTable || !missingTargetColumns.value.length) return
  const ds = datasources.value.find((d) => d.id === dsId)
  const cfg = (() => {
    try {
      return ds?.datasourceConfig ? JSON.parse(ds.datasourceConfig) : {}
    } catch {
      return {}
    }
  })()

  const missing = form.fields.filter((f) => f.enabled && missingColumnSet.value.has(f.targetName?.trim()))
  const columnsList = missing.map((field) => {
    const source = sourceColumns.value.find((c) => c.engName === field.sourceName)
    const isPlain = field.kind === 'plain' || field.kind === 'rename'
    return {
      colName: field.targetName.trim(),
      // 原样输出的列沿用源列类型（DM 风格要归一化成目标库类型，否则 CLOB/NUMBER 会建表失败），
      // 派生/常量列统一用 varchar(255)
      dataType: isPlain && source?.columnType
        ? normalizeDbType(String(source.columnType), String(ds?.datasourceType || ''))
        : 'varchar',
      dataLength: isPlain && source?.columnLength ? String(source.columnLength) : '255',
      dataScale: isPlain && source?.columnScale != null ? String(source.columnScale) : '0',
      nullable: true,
      colKey: false,
      colComment: '数据加工新增列',
    }
  })

  addingColumns.value = true
  try {
    const res = await alterTargetTable({
      datasourceType: String(ds?.datasourceType || ''),
      datasourceConfig: ds?.datasourceConfig,
      ip: ds?.ip,
      port: ds?.port,
      dbname: cfg.dbname,
      tableName: form.targetTable,
      columnsList,
    })
    const added = Number(res.data ?? 0)
    await onTargetTableChange()
    if (missingTargetColumns.value.length) {
      message.warning(`仍缺列：${missingTargetColumns.value.join('、')}，请检查目标表权限`)
    } else {
      message.success(`目标表已补充 ${added} 列，可以创建任务了`)
    }
  } catch (error) {
    const status = (error as { response?: { status?: number } })?.response?.status
    if (status === 404) {
      message.warning('当前后端还没有 /da/dataSource/alterTable 接口，重新打包后端后再用；也可以点「改为新建表」')
    } else {
      message.error(describeActionError(error))
    }
  } finally {
    addingColumns.value = false
  }
}

// ---------- 数据加载 ----------
async function loadDatasources() {
  try {
    const res = await listDppDataSource({ pageNum: 1, pageSize: 200, projectCode: project.currentCode || undefined })
    datasources.value = res.data?.rows || []
  } catch {
    datasources.value = []
  }
}

async function ensureProcessCategory() {
  try {
    let cats = (await dataDevCatApi.list()).data || []
    let found = cats.find((c) => c.name === PROCESS_CAT_NAME)
    if (!found) {
      await dataDevCatApi.add({
        name: PROCESS_CAT_NAME,
        code: `PROC${Date.now().toString().slice(-5)}`,
        projectId: project.currentId ?? undefined,
        projectCode: project.currentCode || undefined,
        parentId: 0,
        sortOrder: cats.length + 1,
        validFlag: true,
      })
      cats = (await dataDevCatApi.list()).data || []
      found = cats.find((c) => c.name === PROCESS_CAT_NAME)
    }
    processCatCode.value = found?.code || ''
  } catch {
    processCatCode.value = ''
  }
}

async function onDatasourceChange(id: number | null) {
  tables.value = []
  form.sourceTable = null
  sourceColumns.value = []
  form.fields = []
  // 换库后原来的目标表可能不存在，必须清掉，否则会生成指向不存在表的 SQL
  form.targetTable = ''
  targetColumns.value = []
  if (!id) return
  try {
    const res = await listDbTables(id)
    tables.value = res.data || []
  } catch {
    tables.value = []
  }
}

/** 源表变化：读出字段并生成默认的输出字段清单（全部原样输出） */
async function onSourceTableChange(table: string) {
  const dsId = form.datasourceId
  if (!dsId || !table) return
  const ds = datasources.value.find((d) => d.id === dsId)
  loadingColumns.value = true
  try {
    const res = await listDbColumns({ id: dsId, type: ds?.datasourceType, tableName: table })
    sourceColumns.value = res.data || []
  } catch {
    sourceColumns.value = []
  } finally {
    loadingColumns.value = false
  }
  form.fields = sourceColumns.value.map((c) => ({
    key: c.engName,
    enabled: true,
    sourceName: c.engName,
    sourceType: String(c.columnType || ''),
    targetName: c.engName,
    kind: 'plain',
  }))
  if (!editingId.value) {
    form.targetTable = inferTargetTable(table)
    if (!form.name) form.name = `${form.targetTable} 加工`
  }
}

/** 切换目标表：新建 / 已有 */
async function onTargetTableChange() {
  targetColumns.value = []
  if (form.targetMode !== 'existing' || !form.datasourceId || !form.targetTable) return
  const ds = datasources.value.find((d) => d.id === form.datasourceId)
  try {
    const res = await listDbColumns({
      id: form.datasourceId,
      type: ds?.datasourceType,
      tableName: form.targetTable,
    })
    targetColumns.value = res.data || []
  } catch {
    targetColumns.value = []
  }
}

function onPersonChargeChange(value: string | null) {
  const user = users.value.find((u) => String(u.userId) === String(value))
  if (user?.phonenumber) form.contactNumber = user.phonenumber
}

// ---------- 字段配置表 ----------
const fieldColumns = computed<DataTableColumns<FieldRule>>(() => [
  {
    title: '输出',
    key: 'enabled',
    width: 56,
    render: (row) =>
      h(NCheckbox, {
        checked: row.enabled,
        'onUpdate:checked': (v: boolean) => (row.enabled = v),
      }),
  },
  {
    title: '源字段',
    key: 'sourceName',
    width: 180,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium' }, row.sourceName || '（新增列）'),
        h('span', { class: 'qd-mono text-[11px]', style: 'color: var(--qd-text-tertiary)' },
          row.sourceType || (row.kind === 'const' ? '常量' : '')),
      ]),
  },
  {
    title: '目标列名',
    key: 'targetName',
    width: 190,
    render: (row) => {
      const missing = missingColumnSet.value.has(row.targetName?.trim())
      return h('div', { class: 'flex flex-col gap-1' }, [
        h(NInput, {
          value: row.targetName,
          size: 'small',
          status: missing ? 'error' : undefined,
          'onUpdate:value': (v: string) => (row.targetName = v),
        }),
        missing
          ? h(
              'span',
              { class: 'qd-caption', style: 'color: var(--qd-danger)' },
              '目标表无此列',
            )
          : null,
      ])
    },
  },
  {
    title: '加工方式',
    key: 'kind',
    width: 130,
    render: (row) =>
      h(NSelect, {
        value: row.kind,
        size: 'small',
        options: row.kind === 'const' ? kindOptions : kindOptions.filter((o) => o.value !== 'const'),
        'onUpdate:value': (v: string) => (row.kind = v as FieldRule['kind']),
      }),
  },
  {
    title: '加工配置',
    key: 'config',
    minWidth: 300,
    render: (row) => renderConfig(row),
  },
  {
    title: '',
    key: '__del',
    width: 48,
    render: (row) =>
      row.kind === 'const'
        ? h(
            NButton,
            {
              size: 'tiny',
              quaternary: true,
              type: 'error',
              onClick: () => {
                form.fields = form.fields.filter((f) => f.key !== row.key)
              },
            },
            { default: () => h(PhTrash, { size: 14 }) },
          )
        : null,
  },
])

/** 每种加工方式的配置控件 */
function renderConfig(row: FieldRule) {
  if (row.kind === 'clean') {
    return h('div', { class: 'flex items-center gap-2' }, [
      h(
        'span',
        { class: 'qd-mono text-[11px]', style: 'max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' },
        row.expr || '未配置配方',
      ),
      h(
        NButton,
        { size: 'tiny', secondary: true, onClick: () => openCleanRecipe(row) },
        { default: () => (row.expr ? '修改配方' : '配置配方') },
      ),
    ])
  }
  if (row.kind === 'concat') {
    row.concatColumns = row.concatColumns?.length ? row.concatColumns : []
    return h('div', { class: 'flex items-center gap-1' }, [
      h(NSelect, {
        value: row.concatColumns,
        multiple: true,
        size: 'small',
        options: sourceColumns.value.map((c) => ({ label: c.engName, value: c.engName })),
        placeholder: '要拼接的列',
        style: 'min-width:160px',
        'onUpdate:value': (v: string[]) => (row.concatColumns = v),
      }),
      h(NInput, {
        value: row.separator ?? '-',
        size: 'small',
        placeholder: '分隔符',
        style: 'width:80px',
        'onUpdate:value': (v: string) => (row.separator = v),
      }),
    ])
  }
  if (row.kind === 'map') {
    row.mapRules = row.mapRules?.length ? row.mapRules : [{ from: '', to: '' }]
    return h('div', { class: 'flex flex-col gap-1' }, [
      ...row.mapRules.map((rule, index) =>
        h('div', { class: 'flex items-center gap-1' }, [
          h(NInput, {
            value: rule.from,
            size: 'tiny',
            placeholder: '原值',
            style: 'width:110px',
            'onUpdate:value': (v: string) => (rule.from = v),
          }),
          h('span', { class: 'qd-caption' }, '→'),
          h(NInput, {
            value: rule.to,
            size: 'tiny',
            placeholder: '新值',
            style: 'width:110px',
            'onUpdate:value': (v: string) => (rule.to = v),
          }),
          h(
            NButton,
            {
              size: 'tiny',
              quaternary: true,
              onClick: () => {
                row.mapRules = (row.mapRules || []).filter((_, i) => i !== index)
              },
            },
            { default: () => '×' },
          ),
        ]),
      ),
      h(
        NButton,
        { size: 'tiny', quaternary: true, onClick: () => row.mapRules?.push({ from: '', to: '' }) },
        { default: () => '+ 映射' },
      ),
    ])
  }
  if (row.kind === 'coalesce') {
    return h(NInput, {
      value: row.nullDefault ?? '',
      size: 'small',
      placeholder: '为空时替换成',
      'onUpdate:value': (v: string) => (row.nullDefault = v),
    })
  }
  if (row.kind === 'const') {
    return h(NInput, {
      value: row.constValue ?? '',
      size: 'small',
      placeholder: '常量值',
      'onUpdate:value': (v: string) => (row.constValue = v),
    })
  }
  if (row.kind === 'rename') {
    return h('span', { class: 'qd-caption' }, '改列名：只改目标列名，数据原样输出')
  }
  return h('span', { class: 'qd-caption' }, '原样输出')
}

function addConstant() {
  const index = form.fields.filter((f) => f.kind === 'const').length + 1
  form.fields = [
    ...form.fields,
    {
      key: `__const_${Date.now()}`,
      enabled: true,
      sourceName: '',
      targetName: `const_${index}`,
      kind: 'const',
      constValue: '',
    },
  ]
}

// ---------- 打开 / 提交 ----------
watch(
  () => props.show,
  async (show) => {
    if (!show) return
    reset()
    // 行级规则来自规则库（scope=row），每次打开抽屉拉一次，规则库新增后自动出现。
    // 必须 await：下面 loadForEdit 回填行级规则时要用它的 name/schema
    await Promise.all([
      loadRowRules(),
      loadDatasources(),
      ensureProcessCategory(),
      // 无 system:user:list 权限时也要能用（降级为当前登录人）
      listUser({ pageNum: 1, pageSize: 200, status: '0' })
        .then((res) => {
          users.value = res.rows || []
          if (!users.value.length && auth.userId) {
            users.value = [{ userId: Number(auth.userId), nickName: auth.nickName || '当前用户' }]
          }
        })
        .catch(() => {
          users.value = auth.userId
            ? [{ userId: Number(auth.userId), nickName: auth.nickName || '当前用户' }]
            : []
        }),
    ])
    if (props.taskId) await loadForEdit(props.taskId)
    else {
      form.personCharge = auth.userId ? String(auth.userId) : ''
      if (form.personCharge) onPersonChargeChange(form.personCharge)
    }
  },
)

function reset() {
  editingId.value = null
  loadedCode.value = ''
  tables.value = []
  sourceColumns.value = []
  targetColumns.value = []
  // 行级规则也要清：否则同一会话里切换任务会串用上一个任务的规则
  rowRules.value = []
  rowRuleCode.value = null
  Object.assign(form, {
    name: '',
    datasourceId: null,
    sourceTable: null,
    targetMode: 'new',
    targetTable: '',
    fields: [],
    distinct: false,
    advanced: false,
    sql: '',
    crontab: '0 0 2 * * ?',
    personCharge: '',
    contactNumber: '',
    description: '',
  })
}

/** 编辑：优先用 draft_json 里的可视化配置完整回填；老任务没有该配置时才落到「手写 SQL」模式 */
async function loadForEdit(taskId: number) {
  loading.value = true
  try {
    const graph = (await getTaskGraph(taskId)).data
    const node = (graph?.taskDefinitionList || [])[0]
    const params = (node?.taskParams || {}) as Record<string, unknown>
    const ds = (params.datasources || {}) as Record<string, unknown>
    const dsId = Number(params.datasourceId ?? ds.datasourceId ?? 0) || null
    editingId.value = taskId
    loadedCode.value = String(graph?.code || '')
    loadedDraft.value = String(graph?.draftJson || '')

    const saved = readProcessConfig(graph?.draftJson)
    Object.assign(form, {
      name: graph?.name || '',
      datasourceId: dsId,
      crontab: graph?.crontab || '0 0 2 * * ?',
      personCharge: graph?.personCharge ? String(graph.personCharge) : '',
      contactNumber: graph?.contactNumber || '',
      description: graph?.description || '',
      // 老任务没有 processConfig → 只能按"手写 SQL"打开；
      // 新任务按保存时记录的 advanced 标记恢复，避免手写 SQL 被可视化配置覆盖
      advanced: saved ? !!saved.advanced : true,
      sql: String(saved?.sql || params.sql || ''),
    })

    if (dsId) {
      tables.value = (await listDbTables(dsId).then((r) => r.data || []).catch(() => [])) as Array<{
        tableName: string
        tableComment?: string
      }>
    }

    if (saved) {
      // 完整还原可视化配置：源表、目标模式/表名、字段与加工方式、去重开关
      Object.assign(form, {
        sourceTable: saved.sourceTable || null,
        targetMode: saved.targetMode === 'existing' ? 'existing' : 'new',
        targetTable: saved.targetTable || '',
        distinct: !!saved.distinct,
        fields: (saved.fields || []).map((f) => ({ ...f })),
      })
      // 源字段列表（拼接/映射的下拉选项要用）
      if (dsId && saved.sourceTable) {
        const dsType = datasources.value.find((d) => d.id === dsId)?.datasourceType
        sourceColumns.value =
          (await listDbColumns({ id: dsId, type: dsType, tableName: saved.sourceTable })
            .then((r) => r.data || [])
            .catch(() => [])) || []
      }
      // 目标表列（必填列/缺列校验要用）
      if (form.targetMode === 'existing' && form.targetTable) {
        await onTargetTableChange()
      }
      // 行级规则：按保存时的"规则码 + 参数"还原，再重新编译表达式（不沿用旧快照）
      rowRules.value = hydrateRowRules(saved, rowRuleMeta.value)
      if (rowRules.value.length) await compileRowRules()
    } else {
      // 老任务没有存可视化配置：尽量从 SQL 里把源表/目标表认出来，至少不让用户从空白开始
      const sqlText = String(params.sql || '')
      const fromMatch = sqlText.match(/FROM\s+`?([\w.]+)`?/i)
      const targetMatch = sqlText.match(/(?:DROP\s+TABLE\s+IF\s+EXISTS|CREATE\s+TABLE|INSERT\s+INTO)\s+`?([\w.]+)`?/i)
      Object.assign(form, {
        sourceTable: fromMatch ? fromMatch[1].replace(/`/g, '') : null,
        targetMode: /CREATE\s+TABLE/i.test(sqlText) ? 'new' : 'existing',
        targetTable: targetMatch ? targetMatch[1].replace(/`/g, '') : '',
      })
    }
  } catch (error) {
    message.error(describeActionError(error))
    emit('update:show', false)
  } finally {
    loading.value = false
  }
}

const enabledFields = computed(() => form.fields.filter((f) => f.enabled && f.targetName.trim()))

/**
 * 类型冲突校验（执行前）：
 * 源列是文本、目标列是时间/数值，而字段没配任何加工（原样输出）时，
 * 只要源数据里有一条脏值，整条 INSERT 就会失败。
 * 这里提前拦住并说清楚，避免"执行到一半才炸"。
 */
const typeConflictFields = computed(() => {
  if (form.advanced || form.targetMode !== 'existing') return [] as string[]
  if (!sourceColumns.value.length || !targetColumns.value.length) return []
  const typeOf = (c: Record<string, unknown>) =>
    String(c.columnType || c.type || c.dataType || '').toLowerCase()
  const targetMap = new Map(targetColumns.value.map((c) => [String(c.engName), typeOf(c as never)]))
  const sourceMap = new Map(sourceColumns.value.map((c) => [String(c.engName), typeOf(c as never)]))
  const conflicts: string[] = []
  for (const field of enabledFields.value) {
    // 有转换逻辑（清洗/映射/拼接/空值替换/常量）就不算冲突
    if (field.kind && !['plain', 'rename'].includes(field.kind)) continue
    const targetType = targetMap.get(String(field.targetName).trim()) || ''
    const sourceType = sourceMap.get(String(field.sourceName || '').trim()) || ''
    const sourceIsText = /char|text|clob|string/.test(sourceType)
    const targetIsStrict = /date|time|timestamp|int|decimal|numeric|float|double|number/.test(targetType)
    if (sourceIsText && targetIsStrict) {
      conflicts.push(`${field.targetName}（源 ${sourceType} → 目标 ${targetType}）`)
    }
  }
  return conflicts
})

async function submit() {
  // 规则模板可能被改过：保存前按 cleanSteps 重新编译，历史任务自动跟随最新规则
  await recompileCleanFields()
  // 行级规则同理：参数改过要重新编译，否则存的是上一次的表达式
  await compileRowRules()

  if (!form.name.trim()) {
    message.warning('请填写任务名称')
    return
  }
  if (!form.datasourceId) {
    message.warning('请选择数据源')
    return
  }
  if (!form.sourceTable && !form.advanced) {
    message.warning('请选择源表')
    return
  }
  if (!form.advanced && !enabledFields.value.length) {
    message.warning('至少保留一个输出字段')
    return
  }
  // 行级规则没编译出来（必填参数缺失）就不要保存：否则它会静默不生效
  // 手写 SQL 模式下这些规则不参与生成，不做拦截
  const brokenRowRules = form.advanced ? [] : rowRules.value.filter((r) => !r.expr.trim())
  if (brokenRowRules.length) {
    const detail = brokenRowRules
      .map((r) => `${r.name}（缺 ${missingRowParams(r).join('、') || '参数'}）`)
      .join('；')
    message.error(`行级规则参数不完整，无法生成 SQL：${detail}。请补齐必填参数，或先移除这些规则。`, {
      duration: 9000,
    })
    return
  }
  if (typeConflictFields.value.length) {
    message.error(
      `这些字段是"原样输出"但目标列类型更严格，脏数据会导致整条写入失败：` +
        `${typeConflictFields.value.join('、')}。请给它们配置加工/清洗，或取消勾选不写入。`,
      { duration: 8000 },
    )
    return
  }

  // 先补齐源/目标列信息再验证一次：之前列表页直接执行会绕过校验，
  // 因为打开编辑器时目标列可能还没加载（targetColumns 为空 → 校验被跳过）。
  if (!form.advanced && form.targetMode === 'existing') {
    if (!targetColumns.value.length) {
      await onTargetTableChange()
    }
    if (!sourceColumns.value.length && form.sourceTable) {
      await onSourceTableChange(form.sourceTable)
    }
    if (typeConflictFields.value.length) {
      message.error(
        `保存前校验未通过：${typeConflictFields.value.join('、')} 是"原样输出"，` +
          `但目标列类型比源数据严格，脏数据会让整条写入失败。请配置加工/清洗，或取消勾选。`,
        { duration: 8000 },
      )
      return
    }
  }
  if (!form.advanced && !form.targetTable.trim()) {
    message.warning(form.targetMode === 'new' ? '请填写新表名' : '请选择目标表')
    return
  }
  // 源表 = 目标表：已有表模式会先 DELETE 再回读空表，新建表模式会直接 DROP 掉源表
  if (!form.advanced && isSameTable(form.sourceTable, form.targetTable)) {
    message.error(
      `源表和目标表不能是同一张表（${form.targetTable}）：执行时会先清空/删除目标表，` +
        `再回读同一张表，数据和表都会丢。请换一个目标表名。`,
      { duration: 9000 },
    )
    return
  }
  // 「取一条」类规则只支持一条，多个会被 SQL 生成器静默忽略（手写 SQL 模式不受此限）
  const windowRules = form.advanced ? [] : rowRules.value.filter((r) => r.kind === 'window')
  if (windowRules.length > 1) {
    message.error(
      `「取一条」类规则只能配置一条，当前有 ${windowRules.length} 条（${windowRules.map((r) => r.name).join('、')}），` +
        `请只保留一条，否则多余的规则不会生效。`,
      { duration: 9000 },
    )
    return
  }
  if (!form.crontab.trim()) {
    message.warning('请填写调度 cron')
    return
  }
  if (!processCatCode.value) {
    message.warning('加工任务类目初始化中，请稍后重试')
    return
  }
  // 下面四条都是"按可视化字段配置推断目标表能不能写"的校验：
  // 手写 SQL 模式下字段配置只是历史快照，不能再拿它拦住保存（后端也已跳过同类校验）
  if (form.advanced) {
    if (!form.sql.trim()) {
      message.warning('手写 SQL 模式下请填写 SQL')
      return
    }
  }
  if (!form.advanced) {
    if (targetWarnings.value.length) {
      message.warning(`${targetWarnings.value[0]}。可以点「改为新建表」，或先在目标表里加上这些列。`, {
        duration: 8000,
      })
      return
    }
    if (uncoveredRequiredColumns.value.length) {
      message.warning(
        renameCandidates.value.length
          ? `请先点「重命名目标表列」：${renameCandidates.value.map((r) => `${r.oldName} → ${r.newName}`).join('、')}。否则原列仍是必填、却没人填，插入会失败。`
          : `目标表的必填列「${uncoveredRequiredColumns.value.join('、')}」没有对应的输出列，插入会失败：请把它们保留为输出列，或改为新建表。`,
        { duration: 9000 },
      )
      return
    }
    if (renameCandidates.value.length) {
      message.warning(
        `请先点「重命名目标表列」：${renameCandidates.value.map((r) => `${r.oldName} → ${r.newName}`).join('、')}。`,
        { duration: 8000 },
      )
      return
    }
    if (nullRiskColumns.value.length) {
      message.warning(
        `源列可能为空、目标列必填：${nullRiskColumns.value.join('、')}。请点「为这些列配置空值替换」，或改用「新建表」（新表列允许为空）。`,
        { duration: 9000 },
      )
      return
    }
  }

  const ds = datasources.value.find((d) => d.id === form.datasourceId)
  const cfg = (() => {
    try {
      return ds?.datasourceConfig ? JSON.parse(ds.datasourceConfig) : {}
    } catch {
      return {}
    }
  })()

  saving.value = true
  let taskId: number | null = editingId.value
  let taskCode: string | undefined
  try {
    if (!taskId) {
      const draft = await createEtlTaskFront({
        name: form.name.trim(),
        type: '3',
        catCode: processCatCode.value,
        projectId: project.currentId ?? undefined,
        projectCode: project.currentCode ? Number(project.currentCode) : undefined,
        personCharge: form.personCharge || undefined,
        contactNumber: form.contactNumber || undefined,
        description: form.description || undefined,
        executionType: 'PARALLEL',
        crontab: form.crontab.trim(),
        scheduler: 'QUARTZ',
        actuator: 'JDBC',
        draftJson: buildDraftJson(),
      })
      taskId = draft.data?.id ?? null
      taskCode = draft.data?.code
      if (!taskId) throw new Error('创建草稿失败：未返回任务 id')
    }

    const { nodes, relations, locations } = buildDevTaskNode({
      name: form.name.trim(),
      sql: effectiveSql.value,
      datasource: {
        datasourceId: form.datasourceId,
        datasourceType: ds?.datasourceType,
        datasourceConfig: ds?.datasourceConfig,
        ip: ds?.ip,
        port: Number(ds?.port) || undefined,
        dbname: cfg.dbname,
      },
      projectId: project.currentId ?? undefined,
      projectCode: project.currentCode || undefined,
    })

    const payload = {
      id: String(taskId),
      code: taskCode || loadedCode.value || undefined,
      version: 1,
      // 把可视化配置一起存进 draft_json，下次「编辑」能完整回填，用户不用重填一遍
      draftJson: buildDraftJson(),
      projectId: project.currentId ?? undefined,
      projectCode: project.currentCode ? Number(project.currentCode) : undefined,
      name: form.name.trim(),
      type: '3' as const,
      catCode: processCatCode.value,
      personCharge: form.personCharge || undefined,
      contactNumber: form.contactNumber || undefined,
      description: form.description || undefined,
      executionType: 'PARALLEL',
      crontab: form.crontab.trim(),
      scheduler: 'QUARTZ' as const,
      actuator: 'JDBC',
      releaseState: editingId.value ? undefined : '0',
      locations,
      taskRelationJson: JSON.stringify(relations),
      taskDefinitionList: JSON.stringify(nodes),
    }

    if (editingId.value) {
      await updateDevTask(payload)
      await updateEtlTaskCrontab({
        id: taskId,
        crontab: form.crontab.trim(),
        projectCode: project.currentCode || undefined,
      })
      message.success('已保存加工配置')
    } else {
      await submitSyncTask(payload)
      message.success(`已创建加工任务「${form.name}」，点「执行」即可产出数据`)
    }
    emit('saved')
    emit('update:show', false)
  } catch (error) {
    if (!editingId.value && taskId) {
      try {
        await deleteEtlTask(taskId)
      } catch {
        /* 忽略回滚失败 */
      }
    }
    message.error(`保存加工任务失败：${describeActionError(error)}`)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <NDrawer :show="show" :width="960" placement="right" @update:show="(v: boolean) => emit('update:show', v)">
    <NDrawerContent :title="editingId ? '编辑加工任务' : '新建加工任务'" closable>
      <div :class="loading ? 'opacity-60' : ''" class="flex flex-col gap-4">
        <!-- 任务与调度 -->
        <NForm label-placement="top">
          <div class="grid grid-cols-3 gap-x-4">
            <NFormItem label="任务名称" class="col-span-1">
              <NInput v-model:value="form.name" placeholder="如：dwd_app_customers 加工" />
            </NFormItem>
            <NFormItem label="数据源">
              <NSelect
                v-model:value="form.datasourceId"
                :options="dsOptions"
                filterable
                placeholder="加工在哪个库执行"
                @update:value="onDatasourceChange"
              />
            </NFormItem>
            <NFormItem label="源表">
              <NSelect
                v-model:value="form.sourceTable"
                :options="tableOptions"
                filterable
                clearable
                :disabled="!form.datasourceId"
                :loading="loadingColumns"
                placeholder="选 ods_/dwd_ 层的表"
                @update:value="onSourceTableChange"
              />
            </NFormItem>
          </div>
        </NForm>

        <!-- 目标表 -->
        <NCard size="small" title="目标表">
          <div class="flex flex-wrap items-end gap-3">
            <div class="flex flex-col gap-1">
              <span class="qd-caption">写入方式</span>
              <NRadioGroup v-model:value="form.targetMode" size="small" @update:value="onTargetTableChange">
                <NRadioButton value="new">新建表</NRadioButton>
                <NRadioButton value="existing">写入已有表</NRadioButton>
              </NRadioGroup>
            </div>
            <div class="flex min-w-[280px] flex-1 flex-col gap-1">
              <span class="qd-caption">{{ form.targetMode === 'new' ? '新表名' : '选择目标表' }}</span>
              <NInput
                v-if="form.targetMode === 'new'"
                v-model:value="form.targetTable"
                class="qd-mono"
                placeholder="如 dwd_app_customers（执行时自动建表）"
              />
              <NSelect
                v-else
                v-model:value="form.targetTable"
                :options="tableOptions"
                filterable
                clearable
                :disabled="!form.datasourceId"
                placeholder="选择同库的目标表"
                @update:value="onTargetTableChange"
              />
            </div>
            <div class="flex flex-col gap-1">
              <span class="qd-caption">整行去重</span>
              <NSwitch v-model:value="form.distinct" />
            </div>
          </div>
          <NAlert v-if="form.targetMode === 'new'" type="info" :bordered="false" class="mt-3">
            新建表：执行时按输出字段自动建表（先删后建），目标列名由下面的配置决定。
          </NAlert>
          <NAlert v-else type="warning" :bordered="false" class="mt-3">
            <div class="flex flex-wrap items-center gap-2">
              <span>
                写入已有表：执行前会清空目标表，再按列名写入；输出列名必须与目标表一致，
                且目标表的<b>必填列</b>（NOT NULL 且无默认值）必须都在输出里，否则插入会失败。
              </span>
              <span v-if="renameCandidates.length" :style="{ color: 'var(--qd-danger)' }">
                列的改名还没落到目标表：{{ renameCandidates.map((r) => `${r.oldName} → ${r.newName}`).join('、') }}
                —— 点「重命名目标表列」，否则原列还在且必填，插入会失败
              </span>
              <NButton
                v-if="renameCandidates.length"
                size="tiny"
                type="primary"
                :loading="renaming"
                @click="renameTargetTableColumns"
              >
                重命名目标表列（{{ renameCandidates.map((r) => `${r.oldName}→${r.newName}`).join('、') }}）
              </NButton>
              <NButton
                v-if="missingTargetColumns.length"
                size="tiny"
                type="primary"
                :loading="addingColumns"
                @click="autoAddMissingColumns"
              >
                自动补齐缺失列
              </NButton>
              <NButton v-if="missingTargetColumns.length" size="tiny" secondary @click="switchToNewTable">
                改为新建表
              </NButton>
              <NButton size="tiny" secondary @click="alignTargetColumnTypes">
                按源表对齐列类型
              </NButton>
            </div>
            <div v-if="missingTargetColumns.length" class="mt-1" :style="{ color: 'var(--qd-danger)' }">
              {{ targetWarnings[0] }}
            </div>
            <div v-if="uncoveredRequiredColumns.length" class="mt-1" :style="{ color: 'var(--qd-danger)' }">
              目标表必填列没有输出：{{ uncoveredRequiredColumns.join('、') }}（改了列名就会漏掉原列，插入会失败）
            </div>
            <div v-if="nullRiskColumns.length" class="mt-1" :style="{ color: 'var(--qd-danger)' }">
              源列可能为空、目标列必填：{{ nullRiskColumns.join('、') }}（源表有脏数据时会报 cannot be null）
              <NButton size="tiny" type="primary" secondary class="ml-2" @click="applyNullDefaults">
                为这些列配置空值替换
              </NButton>
            </div>
          </NAlert>
        </NCard>

        <!-- 行级清洗：过滤 / 去重（规则来自规则库 scope=row） -->
        <NCard size="small">
          <template #header>
            <div class="flex items-center gap-2">
              <span class="text-[13px] font-semibold">行级清洗（过滤 / 去重）</span>
              <span class="qd-caption">按整行处理：关键字段为空过滤、按主键去重、按优先级保留</span>
            </div>
          </template>
          <div class="flex flex-wrap items-end gap-2">
            <div class="flex flex-col gap-1">
              <span class="qd-caption">添加行级规则</span>
              <NSelect
                v-model:value="rowRuleCode"
                :options="rowRuleOptions"
                filterable
                clearable
                placeholder="选择行级规则"
                class="w-[260px]"
              />
            </div>
            <NButton size="small" secondary @click="addRowRule">添加</NButton>
            <NButton v-if="rowRules.length" size="small" quaternary @click="compileRowRules">重新编译</NButton>
          </div>

          <div v-if="!rowRules.length" class="qd-caption mt-2">还没有行级规则</div>
          <div v-else class="mt-2 flex flex-col gap-2">
            <div
              v-for="(rule, index) in rowRules"
              :key="`${rule.code}-${index}`"
              class="rounded-md border px-3 py-2"
              :style="{ borderColor: 'var(--qd-border)' }"
            >
              <div class="mb-1 flex items-center justify-between">
                <div class="flex items-center gap-2">
                  <span class="font-medium">{{ rule.name }}</span>
                  <span class="qd-mono text-[11px]" :style="{ color: 'var(--qd-text-tertiary)' }">{{ rule.code }}</span>
                  <NTag size="small" :bordered="false">{{ rule.kind === 'window' ? '取一条' : '过滤' }}</NTag>
                </div>
                <NButton text type="error" size="tiny" @click="removeRowRule(index)">移除</NButton>
              </div>
              <div v-if="rule.schema.length" class="grid grid-cols-3 gap-2">
                <div v-for="p in rule.schema" :key="p.key" class="flex flex-col gap-1">
                  <span class="qd-caption">{{ p.label || p.key }}</span>
                  <NInput v-model:value="rule.params[p.key]" size="small" @blur="compileRowRules" />
                </div>
              </div>
              <div class="qd-mono mt-1 text-[11px]" :style="{ color: 'var(--qd-text-tertiary)' }">
                {{ rule.expr || (missingRowParams(rule).length ? '（参数不完整，无法编译）' : '（编译中…）') }}
              </div>
            </div>
          </div>
        </NCard>
        <NCard size="small">
          <template #header>
            <div class="flex items-center gap-2">
              <span>字段与加工</span>
              <NTag size="tiny" :bordered="false">{{ enabledFields.length }} / {{ form.fields.length }}</NTag>
            </div>
          </template>
          <template #header-extra>
            <NSpace>
              <NButton size="tiny" secondary :disabled="!form.sourceTable" @click="addConstant">
                <template #icon><PhPlus :size="14" /></template>
                添加常量列
              </NButton>
            </NSpace>
          </template>
          <NDataTable
            :columns="fieldColumns"
            :data="form.fields"
            size="small"
            :max-height="300"
            :row-key="(row: FieldRule) => row.key"
          >
            <template #empty>
              <div class="qd-caption py-6 text-center">先选源表，字段会自动列出来</div>
            </template>
          </NDataTable>
        </NCard>

        <!-- 调度与负责人 -->
        <NForm label-placement="top">
          <div class="grid grid-cols-3 gap-x-4">
            <NFormItem label="调度 cron">
              <ScheduleEditor v-model:cron="form.crontab" />
            </NFormItem>
            <NFormItem label="负责人">
              <NSelect
                v-model:value="form.personCharge"
                :options="userOptions"
                filterable
                placeholder="选择负责人"
                @update:value="onPersonChargeChange"
              />
            </NFormItem>
            <NFormItem label="联系方式">
              <NInput v-model:value="form.contactNumber" placeholder="选择负责人后自动填入" />
            </NFormItem>
          </div>
        </NForm>

        <!-- 高级：生成/修改 SQL -->
        <NCollapse>
          <NCollapseItem title="高级：查看生成的 SQL（懂 SQL 可改成手写模式）" name="sql">
            <div class="mb-2 flex items-center gap-2">
              <NSwitch v-model:value="form.advanced" size="small" />
              <span class="qd-caption">手写 SQL 模式（关闭则由上面的配置自动生成）</span>
            </div>
            <NInput
              :value="effectiveSql"
              type="textarea"
              :rows="10"
              class="qd-mono"
              :readonly="!form.advanced"
              :placeholder="form.advanced ? '在这里写 SQL' : '（由上方配置自动生成）'"
              @update:value="(v: string) => { if (form.advanced) form.sql = v }"
            />
          </NCollapseItem>
        </NCollapse>
      </div>

      <template #footer>
        <NSpace justify="end">
          <NButton @click="emit('update:show', false)">取消</NButton>
          <NButton type="primary" :loading="saving" @click="submit">
            <template #icon><PhCheck :size="15" /></template>
            {{ editingId ? '保存修改' : '创建任务' }}
          </NButton>
        </NSpace>
      </template>
    </NDrawerContent>

    <!-- 清洗配方：规则库驱动，编译出 SQL 表达式回填到字段 -->
    <CleanRecipeModal
      v-model:show="cleanShow"
      :default-column="cleanRow?.sourceName || ''"
      @insert="applyCleanExpr"
    />
  </NDrawer>
</template>
