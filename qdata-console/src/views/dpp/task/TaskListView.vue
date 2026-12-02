<script setup lang="ts">
import { describeCron } from './components/cron-natural'
import ScheduleEditor from './components/ScheduleEditor.vue'
import { computed, h, onMounted, reactive, ref, watch } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NForm,
  NFormItem,
  NInput,
  NModal,
  NPopconfirm,
  NSelect,
  NSpace,
  NSpin,
  NTag,
  useDialog,
  useMessage,
  type DataTableColumns,
  type FormInst,
  type SelectOption,
} from 'naive-ui'
import {
  PhMagnifyingGlass,
  PhArrowsClockwise,
  PhPlay,
  PhPencilSimple,
  PhTrash,
  PhCopySimple,
  PhCalendarBlank,
  PhEye,
  PhPlus,
  PhMagicWand,
} from '@phosphor-icons/vue'
import { useRouter } from 'vue-router'
import PageHeader from '@/components/PageHeader.vue'
import StatusTag from '@/components/StatusTag.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useTable } from '@/composables/useTable'
import { useAuthStore } from '@/stores/auth'
import { useProjectStore } from '@/stores/project'
import { taskCatApi, dataDevCatApi, type CatNode } from '@/api/att/cat'
import CatManagerDrawer from '@/components/cat/CatManagerDrawer.vue'
import {
  TASK_RELEASE_STATUS,
  copyEtlTask,
  createEtlTaskFront,
  deleteEtlTask,
  executionStatusLabel,
  executionStatusTone,
  getEtlTask,
  listEtlTaskPage,
  releaseEtlTask,
  releaseStatusLabel,
  releaseStatusTone,
  triggerEtlTask,
  updateEtlTaskCrontab,
  type DppEtlTask,
} from '@/api/dpp/task'
import { describeActionError } from '../shared/action-error'
import SyncTaskWizard from './components/SyncTaskWizard.vue'
import DevTaskDrawer from './components/DevTaskDrawer.vue'
import { getTaskGraph, type TaskGraphData } from '@/api/dpp/sync'
import { listTaskInstance, type DppEtlTaskInstance } from '@/api/dpp/instance'
import { listDppDataSource, type DataSourceItem } from '@/api/da/datasource'
import { formatDateTime } from '@/utils/format'

const props = defineProps<{
  /** '1' 数据集成 / '3' 数据开发（后端枚举：1 离线 2 实时 3 数据开发 4 作业） */
  type: '1' | '3'
  title: string
  description: string
  /** 权限码前缀，如 dpp:integratioTask */
  permPrefix: string
  /**
   * 固定类目过滤：数据加工(A02) 与 数据开发(A01) 共用 type=3，
   * 靠类目把两者分开，否则两个页面会互相看到对方的任务。
   */
  catCode?: string
}>()

const message = useMessage()
const auth = useAuthStore()
const project = useProjectStore()
const router = useRouter()

const catApi = computed(() => (props.type === '1' ? taskCatApi : dataDevCatApi))

const filters = reactive({
  name: '',
  catCode: null as string | null,
  status: null as string | null,
})

const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<DppEtlTask>(
  (q) =>
    listEtlTaskPage({
      ...(q as Parameters<typeof listEtlTaskPage>[0]),
      type: props.type,
      catCode: props.catCode || (q as { catCode?: string }).catCode,
      projectId: project.currentId ?? undefined,
      projectCode: project.currentCode || undefined,
    }) as unknown as Promise<{ rows?: DppEtlTask[]; total?: number }>,
  filters,
)

const rowKey = (row: DppEtlTask) => row.id as number

// ---------- 筛选项 ----------
const statusOptions: SelectOption[] = Object.entries(TASK_RELEASE_STATUS).map(([value, meta]) => ({
  label: meta.label,
  value,
}))

/**
 * 当前部署调度器统一用 Quartz（不部署 DolphinScheduler），所以不再提供调度器筛选，
 * 列里也直接显示后端返回的值，避免出现 DS 相关干扰。
 */
const DEPLOY_SCHEDULER = 'QUARTZ'

/** 任务是否走 DolphinScheduler（本部署恒为 false） */
function usesDs(row: DppEtlTask): boolean {
  return String(row.scheduler || '').toUpperCase() === 'DS'
}

const catOptions = ref<SelectOption[]>([])

/** 类目管理抽屉：类目入口就在任务列表里，不再跑到「基础配置 → 类目管理」 */
const catDrawer = reactive({ show: false })
const catPerms = computed(() =>
  props.type === '1'
    ? { add: 'att:taskCat:add', edit: 'att:taskCat:edit', remove: 'att:taskCat:remove' }
    : { add: 'att:dataDevCat:add', edit: 'att:dataDevCat:edit', remove: 'att:dataDevCat:remove' },
)
const catTitle = '任务类目'

async function loadCats() {
  try {
    const res = await catApi.value.list()
    const flat: CatNode[] = res.data || []
    catOptions.value = flat.map((item) => ({ label: item.name || String(item.id), value: item.code || '' }))
  } catch {
    catOptions.value = []
  }
}

// ---------- 新建 / 编辑 ----------
/** 同步向导（集成任务）：读表 → 字段映射 → 写入 + 自动建表 */
const wizardVisible = ref(false)
/** 开发任务抽屉（单 SQL 节点） */
const devDrawerVisible = ref(false)

// ---------- 行操作 ----------
const busyId = ref<number | null>(null)

async function onTrigger(row: DppEtlTask) {
  if (!row.id) return
  busyId.value = row.id
  try {
    await triggerEtlTask(row.id)
    message.success(`已触发「${row.name}」，可在运维管理 → 实例中查看执行情况`)
    fetch()
  } catch (error) {
    message.error(describeActionError(error))
  } finally {
    busyId.value = null
  }
}

async function onToggleRelease(row: DppEtlTask) {
  if (!row.id) return
  const next = row.status === '1' ? '0' : '1'
  busyId.value = row.id
  try {
    await releaseEtlTask({
      id: row.id,
      code: row.code,
      releaseState: next,
      projectCode: project.currentCode || undefined,
    })
    message.success(next === '1' ? '已提交上线' : '已提交下线')
    fetch()
  } catch (error) {
    // 上下线要调 DolphinScheduler；DS 不可用时给出可排查的提示
    message.error(describeActionError(error))
  } finally {
    busyId.value = null
  }
}

async function onCopy(row: DppEtlTask) {
  if (!row.id) return
  busyId.value = row.id
  try {
    await copyEtlTask({ id: row.id, name: `${row.name || '任务'}-副本` })
    message.success('已复制任务')
    fetch()
  } catch (error) {
    // 复制会先调 DS 的 batchCopy，同样是调度器强依赖
    message.error(describeActionError(error))
  } finally {
    busyId.value = null
  }
}

async function onDelete(row: DppEtlTask) {
  if (!row.id) return
  try {
    await deleteEtlTask(row.id)
    message.success('已删除')
    fetch()
  } catch (error) {
    message.error(describeActionError(error))
  }
}

/** 跳转到实例页并按任务名过滤 */
function goInstances(row: DppEtlTask) {
  // 两个实例页已合并为一个「任务实例」页，统一跳这里（developTask 实例页已从菜单移除，路由也不再注册）
  router.push({ path: '/dpp/instance/integratioTask', query: { taskName: row.name || '' } })
}

// ---------- 详情 ----------
/** 数据源缓存：详情里把 datasourceId 还原成名字 */
const datasources = ref<DataSourceItem[]>([])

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

interface TaskNodeDetail {
  name: string
  /** 读取 / 写入（集成任务）；SQL（开发任务） */
  role: '读取' | '写入' | 'SQL' | '其它'
  datasourceName: string
  datasourceInfo: string
  tableName: string
  fieldCount: number
  extra: string
}

const detail = reactive({
  show: false,
  loading: false,
  task: null as DppEtlTask | null,
  graph: null as TaskGraphData | null,
  nodes: [] as TaskNodeDetail[],
  fields: [] as Array<{ source: string; sourceType: string; target: string; targetType: string }>,
  instances: [] as DppEtlTaskInstance[],
  /** 数据开发任务的 SQL（集成任务为空） */
  sql: '',
  /** SQL 语句条数（按分号粗略统计） */
  sqlStatements: 0,
})
const cronEditing = ref('')

function dsLabel(datasourceId: unknown): { name: string; info: string } {
  const id = Number(datasourceId)
  const ds = datasources.value.find((item) => item.id === id)
  if (!ds) return { name: `数据源 ${id || '未知'}`, info: '' }
  return { name: ds.datasourceName || '', info: `${ds.ip || ''}:${ds.port || ''}` }
}

async function openDetail(row: DppEtlTask) {
  detail.show = true
  detail.loading = true
  detail.task = null
  detail.graph = null
  detail.nodes = []
  detail.fields = []
  detail.instances = []
  detail.sql = ''
  detail.sqlStatements = 0
  try {
    const [basic, graph, instanceRes] = await Promise.all([
      getEtlTask(row.id as number).catch(() => null),
      getTaskGraph(row.id as number).catch(() => null),
      listTaskInstance({ pageNum: 1, pageSize: 5, taskId: row.id }).catch(() => null),
    ])
    detail.task = (basic?.data as DppEtlTask) || row
    detail.graph = graph?.data || null
    detail.instances = instanceRes?.data?.rows || []
    cronEditing.value =
      detail.graph?.crontab || detail.graph?.cronExpression || detail.task?.cronExpression || ''

    // 节点明细
    const rawNodes = detail.graph?.taskDefinitionList || []
    detail.nodes = rawNodes.map((node) => {
      const params = (node.taskParams || {}) as Record<string, unknown>
      const isReader = String(node.componentType) === '1'
      const isSqlNode = String(node.taskType || params.taskType || '').toUpperCase() === 'SQL'
      // SQL 节点（数据开发任务）用的是 params.datasources 快照
      const sqlDs = (params.datasources || {}) as Record<string, unknown>
      const ds = isSqlNode
        ? {
            name: String(sqlDs.dbname || `数据源 ${params.datasourceId ?? ''}`),
            info: `${sqlDs.ip || ''}${sqlDs.port ? ':' + sqlDs.port : ''}`,
          }
        : dsLabel(
            isReader
              ? (params.readerDatasource as Record<string, unknown>)?.datasourceId ??
                  (params.readerDatasource as Record<string, unknown>)?.datasource_id
              : (params.writerDatasource as Record<string, unknown>)?.datasourceId ??
                  (params.writerDatasource as Record<string, unknown>)?.target_asset_id,
          )
      const fields = (params.tableFields || []) as unknown[]
      const writeMode = Number(params.writeModeType)
      const sqlText = String(params.sql || '')
      return {
        name: node.name || (isReader ? '表输入组件' : '表输出组件'),
        role: isSqlNode ? 'SQL' : isReader ? '读取' : String(node.componentType) === '91' ? '写入' : '其它',
        datasourceName: ds.name,
        datasourceInfo: ds.info,
        tableName: isSqlNode
          ? `${sqlText.split(';').map((part) => part.trim()).filter(Boolean).length} 条语句`
          : String((isReader ? params.table_name : params.target_table_name) || '—'),
        fieldCount: isSqlNode ? 0 : fields.length || ((params.columns as unknown[]) || []).length,
        extra: isSqlNode
          ? `执行器：${node.taskType || 'SQL'}`
          : isReader
            ? `读取方式：${String(params.readModeType) === '1' ? '全量' : '增量/自定义'}`
            : `写入模式：${writeMode === 1 ? '全量覆盖' : writeMode === 3 ? '增量更新' : '追加'}`,
      }
    })

    // 数据开发任务：把 SQL 取出来单独展示
    const sqlNode = rawNodes.find(
      (n) => String((n.taskParams as Record<string, unknown>)?.sql || '').trim() !== '',
    )
    const sqlText = String((sqlNode?.taskParams as Record<string, unknown>)?.sql || '')
    detail.sql = sqlText
    detail.sqlStatements = sqlText
      ? sqlText
          .split(';')
          .map((part) => part.trim())
          .filter(Boolean).length
      : 0

    // 字段映射（读节点字段顺序 与 写节点 target_columns 对齐）
    const reader = rawNodes.find((n) => String(n.componentType) === '1')
    const writer = rawNodes.find((n) => String(n.componentType) === '91')
    const readerFields = ((reader?.taskParams as Record<string, unknown>)?.tableFields || []) as Array<
      Record<string, unknown>
    >
    const writerParams = (writer?.taskParams || {}) as Record<string, unknown>
    const targets = (writerParams.target_columns || writerParams.columns || []) as string[]
    detail.fields = readerFields.map((f, index) => ({
      source: String(f.columnName || ''),
      sourceType: String(f.columnType || ''),
      target: targets[index] || String(f.columnName || ''),
      targetType: String(f.columnType || ''),
    }))
  } finally {
    detail.loading = false
  }
}

/** 复制 SQL（开发任务详情用） */
async function copySql() {
  if (!detail.sql) return
  try {
    await navigator.clipboard.writeText(detail.sql)
    message.success('SQL 已复制')
  } catch {
    message.warning('复制失败，请手动选中复制')
  }
}

async function saveCron() {  const task = detail.task
  if (!task?.id) return
  if (!cronEditing.value.trim()) {
    message.warning('cron 表达式不能为空')
    return
  }
  try {
    await updateEtlTaskCrontab({
      id: task.id,
      crontab: cronEditing.value.trim(),
      projectCode: project.currentCode || undefined,
    })
    message.success('调度表达式已更新')
    fetch()
  } catch (error) {
    message.error(describeActionError(error))
  }
}

// ---------- 快速改调度（只动 cron，不打开完整编辑） ----------
const scheduleQuick = reactive({ show: false, task: null as DppEtlTask | null, cron: '', saving: false })

function openScheduleQuick(row: DppEtlTask) {
  scheduleQuick.task = row
  scheduleQuick.cron =
    row.cronExpression || detail.graph?.crontab || '0 0 2 * * ?'
  scheduleQuick.show = true
}

async function saveScheduleQuick() {
  const task = scheduleQuick.task
  if (!task?.id) return
  if (!scheduleQuick.cron.trim()) {
    message.warning('请选择执行频率')
    return
  }
  scheduleQuick.saving = true
  try {
    await updateEtlTaskCrontab({
      id: task.id,
      crontab: scheduleQuick.cron.trim(),
      projectCode: project.currentCode || undefined,
    })
    message.success('调度已更新')
    scheduleQuick.show = false
    fetch()
  } catch (error) {
    message.error(describeActionError(error))
  } finally {
    scheduleQuick.saving = false
  }
}

const columns = computed<DataTableColumns<DppEtlTask>>(() => [
  {
    title: '任务名称',
    key: 'name',
    minWidth: 200,
    fixed: 'left',
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h(
          'span',
          { class: 'font-medium', style: 'color: var(--qd-text-primary)' },
          row.name || '—',
        ),
        row.code
          ? h('span', { class: 'qd-mono text-[11px]', style: 'color: var(--qd-text-tertiary)' }, row.code)
          : null,
      ]),
  },
  {
    title: '类目',
    key: 'catName',
    width: 150,
    render: (row) => row.catName || row.catCode || '—',
  },
  ...(props.type === '3'
    ? [
        {
          title: '连接类型',
          key: 'datasourceType',
          width: 110,
          // 数据开发任务的连接类型来自 DRAFT_JSON.typaCode，后端返回的是带引号的 JSON 片段
          render: (row: DppEtlTask) =>
            h(
              NTag,
              { size: 'small', bordered: false },
              { default: () => (row.datasourceType || '—').replace(/^"|"$/g, '') },
            ),
        } as DataTableColumns<DppEtlTask>[number],
      ]
    : []),
  {
    title: '调度',
    key: 'scheduler',
    width: 140,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'text-[13px]' }, DEPLOY_SCHEDULER === 'QUARTZ' ? 'Quartz' : row.scheduler || '—'),
        row.cronExpression
          ? h('span', { class: 'qd-mono text-[11px]', style: 'color: var(--qd-text-tertiary)' }, row.cronExpression)
          : null,
      ]),
  },
  {
    title: '执行器',
    key: 'actuator',
    width: 110,
    render: (row) => h(NTag, { size: 'small', bordered: false }, { default: () => row.actuator || '—' }),
  },
  {
    title: '任务状态',
    key: 'status',
    width: 110,
    render: (row) =>
      h(StatusTag, { label: releaseStatusLabel(row.status), tone: releaseStatusTone(row.status) }),
  },
  {
    title: '最近执行',
    key: 'lastExecuteTime',
    width: 190,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h(
          'span',
          { class: 'qd-num text-[12px]', style: 'color: var(--qd-text-secondary)' },
          formatDateTime(row.lastExecuteTime),
        ),
        row.lastExecuteStatus !== undefined && row.lastExecuteStatus !== null
          ? h(StatusTag, {
              label: executionStatusLabel(row.lastExecuteStatus),
              tone: executionStatusTone(row.lastExecuteStatus),
            })
          : null,
      ]),
  },
  {
    title: '负责人',
    key: 'personChargeName',
    width: 120,
    render: (row) => row.personChargeName || '—',
  },
  {
    title: '操作',
    key: '__actions',
    width: 320,
    fixed: 'right',
    render: (row) => {
      const buttons = []
      if (auth.hasPermi(`${props.permPrefix}:query`)) {
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => openDetail(row) },
            { default: () => '详情', icon: () => h(PhEye, { size: 14 }) },
          ),
        )
      }
      if (auth.hasPermi(`${props.permPrefix}:edit`)) {
        // 编辑：集成任务 → 同步向导；开发任务 → SQL 抽屉（openEditTask 内部按 type 分流）
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => openEditTask(row) },
            { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) },
          ),
        )
        buttons.push(
          h(
            NButton,
            {
              size: 'tiny',
              quaternary: true,
              type: 'primary',
              loading: busyId.value === row.id,
              onClick: () => onTrigger(row),
            },
            { default: () => '立即执行', icon: () => h(PhPlay, { size: 14 }) },
          ),
        )
        // 上下线：后端已改为 Quartz 本地实现（create/online/offline 定时任务，不碰 DS），所以直接可用
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => onToggleRelease(row) },
            { default: () => (row.status === '1' ? '下线' : '上线') },
          ),
        )
        // 快速改调度：只改 cron，不用走完整编辑（用户改调度最频繁）
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => openScheduleQuick(row) },
            { default: () => '调度' },
          ),
        )
        // 复制仍走 DS 的 batchCopy，Quartz 部署下不可用
        buttons.push(
          h('span', { title: usesDs(row) ? '' : '当前部署为 Quartz 本地调度，后端复制接口依赖 DolphinScheduler；可改用「新建同步任务」重建一个' }, [
            h(
              NButton,
              {
                size: 'tiny',
                quaternary: true,
                disabled: !usesDs(row),
                onClick: () => onCopy(row),
              },
              { default: () => '复制', icon: () => h(PhCopySimple, { size: 14 }) },
            ),
          ]),
        )
      }
      buttons.push(
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => goInstances(row) },
          { default: () => '实例' },
        ),
      )
      if (auth.hasPermi(`${props.permPrefix}:remove`)) {
        buttons.push(
          h(
            NPopconfirm,
            { onPositiveClick: () => onDelete(row), positiveText: '删除', negativeText: '取消' },
            {
              trigger: () =>
                h(
                  NButton,
                  { size: 'tiny', quaternary: true, type: 'error' },
                  { default: () => '删除', icon: () => h(PhTrash, { size: 14 }) },
                ),
              default: () => `确认删除任务「${row.name}」？已上线的任务需先下线。`,
            },
          ),
        )
      }
      return h('div', { class: 'flex flex-wrap items-center gap-1' }, buttons)
    },
  },
])

watch(
  () => project.currentId,
  () => fetch(),
)

onMounted(async () => {
  await Promise.all([loadCats(), loadDatasources()])
})

// ---------- 编辑已有任务 ----------
/** 正在编辑的任务 id（null = 新建） */
const editingTaskId = ref<number | null>(null)
const dialog = useDialog()

function openCreateWizard() {
  editingTaskId.value = null
  wizardVisible.value = true
}

/** 打开开发任务抽屉：传 row 为编辑，不传为新建 */
function openDevTask(row?: DppEtlTask) {
  editingTaskId.value = row?.id ?? null
  devDrawerVisible.value = true
}

/**
 * 编辑任务配置（集成任务走同步向导，开发任务走 SQL 抽屉）。
 * 后端限制：已上线任务不允许修改，所以先提示下线。
 */
function openEditTask(row: DppEtlTask) {
  if (!row.id) return
  const start = () => {
    if (props.type === '1') {
      editingTaskId.value = row.id as number
      wizardVisible.value = true
    } else {
      openDevTask(row)
    }
  }
  if (row.status !== '1') {
    start()
    return
  }
  dialog.warning({
    title: '任务已上线',
    content: '已上线的任务不允许修改，需要先下线。是否现在下线并编辑？',
    positiveText: '下线并编辑',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await releaseEtlTask({
          id: row.id as number,
          code: row.code,
          releaseState: '0',
          projectCode: project.currentCode || undefined,
        })
        message.success('已下线，正在打开编辑')
        fetch()
        start()
      } catch (error) {
        message.error(describeActionError(error))
      }
    },
  })
}
</script>

<template>
  <div class="qd-page">
    <PageHeader :title="title" :description="description" :count="pagination.itemCount">
      <template #actions>
        <NButton secondary :loading="loading" @click="fetch">
          <template #icon><PhArrowsClockwise :size="16" /></template>
          刷新
        </NButton>
        <NButton @click="catDrawer.show = true">管理任务类目</NButton>
        <NButton v-if="type === '1'" v-permi="`${permPrefix}:add`" type="primary" @click="openCreateWizard">
          <template #icon><PhMagicWand :size="16" /></template>
          新建同步任务
        </NButton>
        <NButton v-else v-permi="`${permPrefix}:add`" type="primary" @click="openDevTask()">
          <template #icon><PhPlus :size="16" /></template>
          新建开发任务
        </NButton>
      </template>
    </PageHeader>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="t-name">任务名称</label>
          <NInput id="t-name" v-model:value="filters.name" placeholder="任务名称 / 编码" clearable class="w-[190px]" @keydown.enter="search" />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="t-cat">类目</label>
          <NSelect id="t-cat" v-model:value="filters.catCode" :options="catOptions" placeholder="全部" clearable class="w-[200px]" />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="t-status">任务状态</label>
          <NSelect id="t-status" v-model:value="filters.status" :options="statusOptions" placeholder="全部" clearable class="w-[130px]" />
        </div>
        <NSpace>
          <NButton type="primary" secondary @click="search">
            <template #icon><PhMagnifyingGlass :size="16" /></template>
            查询
          </NButton>
          <NButton @click="reset">重置</NButton>
        </NSpace>
      </div>
    </NCard>

    <CatManagerDrawer
      v-model:show="catDrawer.show"
      :api="catApi"
      :perms="catPerms"
      :title="catTitle"
      task-label="任务"
      :scope="() => ({ projectId: project.currentId ?? undefined, projectCode: project.currentCode || undefined })"
      @changed="loadCats"
    />

    <div
      v-if="errorText"
      class="rounded-md px-3 py-2 text-[13px]"
      :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
    >
      {{ errorText }}
      <NButton text type="primary" size="tiny" class="ml-2" @click="fetch">重试</NButton>
    </div>

    <!-- 集成任务：同步向导（读表 → 字段映射 → 写入） -->
    <SyncTaskWizard
      v-model:show="wizardVisible"
      :task-id="editingTaskId"
      @created="fetch"
      @saved="fetch"
    />

    <!-- 开发任务：单 SQL 节点抽屉 -->
    <DevTaskDrawer
      v-model:show="devDrawerVisible"
      :task-id="editingTaskId"
      @created="fetch"
      @saved="fetch"
    />

    <NCard size="small">
      <NDataTable
        remote
        :columns="columns"
        :data="rows"
        :loading="loading"
        :pagination="pagination"
        :row-key="rowKey"
        :scroll-x="1400"
        :max-height="'calc(100vh - 320px)'"
        size="small"
      >
        <template #empty>
          <EmptyState
            :title="`当前项目还没有${title}`"
            :description="`新建任务需要先有${type === '1' ? '数据集成' : '数据开发'}类目与可用数据源。`"
          >
            <NButton size="small" secondary @click="project.load(true)">刷新项目上下文</NButton>
          </EmptyState>
        </template>
      </NDataTable>
    </NCard>

    <!-- 详情 -->
    <NDrawer v-model:show="detail.show" :width="720" placement="right">
      <NDrawerContent :title="detail.task?.name || '任务详情'" closable>
        <NSpin :show="detail.loading">
          <div v-if="detail.task" class="flex flex-col gap-5">
            <!-- 基本信息 -->
            <section class="flex flex-col gap-3">
              <div class="text-[13px] font-semibold">基本信息</div>
              <div class="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
                <div>
                  <div class="qd-caption">任务编码</div>
                  <div class="qd-mono">{{ detail.task.code || '—' }}</div>
                </div>
                <div>
                  <div class="qd-caption">版本 / 项目</div>
                  <div class="flex items-center gap-2">
                    <span class="qd-num">v{{ detail.task.version ?? 1 }}</span>
                    <span class="qd-mono text-[12px]" :style="{ color: 'var(--qd-text-tertiary)' }">
                      {{ detail.task.projectCode || '—' }}
                    </span>
                  </div>
                </div>
                <div>
                  <div class="qd-caption">类目</div>
                  <div>{{ detail.task.catName || detail.task.catCode || '—' }}</div>
                </div>
                <div>
                  <div class="qd-caption">负责人 / 联系方式</div>
                  <div>
                    {{ detail.task.personChargeName || detail.task.personCharge || '—' }}
                    <span class="qd-num text-[12px]" :style="{ color: 'var(--qd-text-tertiary)' }">
                      {{ detail.task.contactNumber ? ' · ' + detail.task.contactNumber : '' }}
                    </span>
                  </div>
                </div>
                <div>
                  <div class="qd-caption">调度器 / 执行器</div>
                  <div>{{ detail.task.scheduler || '—' }} / {{ detail.task.actuator || '—' }}</div>
                </div>
                <div>
                  <div class="qd-caption">执行方式 / 超时</div>
                  <div>{{ detail.task.executionType || '—' }} / {{ detail.task.timeout ?? 0 }}s</div>
                </div>
                <div>
                  <div class="qd-caption">任务状态</div>
                  <StatusTag :label="releaseStatusLabel(detail.task.status)" :tone="releaseStatusTone(detail.task.status)" />
                </div>
                <div>
                  <div class="qd-caption">最近执行</div>
                  <div class="flex items-center gap-2">
                    <span class="qd-num text-[12px]">{{ formatDateTime(detail.task.lastExecuteTime) }}</span>
                    <StatusTag
                      v-if="detail.task.lastExecuteStatus !== undefined"
                      :label="executionStatusLabel(detail.task.lastExecuteStatus)"
                      :tone="executionStatusTone(detail.task.lastExecuteStatus)"
                    />
                  </div>
                </div>
                <div>
                  <div class="qd-caption">创建人 / 时间</div>
                  <div class="text-[12px]">
                    {{ detail.task.createBy || '—' }} · {{ formatDateTime(detail.task.createTime) }}
                  </div>
                </div>
                <div>
                  <div class="qd-caption">最后更新</div>
                  <div class="qd-num text-[12px]">{{ formatDateTime(detail.task.updateTime) }}</div>
                </div>
                <div class="col-span-2">
                  <div class="qd-caption">描述</div>
                  <div>{{ detail.task.description || '—' }}</div>
                </div>
              </div>
            </section>

            <div class="qd-divider" />

            <!-- 节点 -->
            <section class="flex flex-col gap-2">
              <div class="flex items-center justify-between">
                <span class="text-[13px] font-semibold">节点（{{ detail.nodes.length }}）</span>
                <span class="qd-caption">读 → 写 单链路</span>
              </div>
              <div v-if="!detail.nodes.length" class="qd-caption">未读到节点信息</div>
              <div
                v-for="(node, index) in detail.nodes"
                :key="index"
                class="rounded-md border px-3 py-2 text-[13px]"
                :style="{ borderColor: 'var(--qd-border)' }"
              >
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <NTag size="tiny" :bordered="false" :type="node.role === '读取' ? 'info' : 'success'">
                      {{ node.role }}
                    </NTag>
                    <span class="font-medium">{{ node.tableName }}</span>
                  </div>
                  <span class="qd-num text-[12px]" :style="{ color: 'var(--qd-text-tertiary)' }">
                    {{ node.fieldCount }} 列
                  </span>
                </div>
                <div class="mt-1 text-[12px]" :style="{ color: 'var(--qd-text-secondary)' }">
                  数据源：{{ node.datasourceName }}
                  <span class="qd-mono" :style="{ color: 'var(--qd-text-tertiary)' }"> {{ node.datasourceInfo }}</span>
                  · {{ node.extra }}
                </div>
              </div>
            </section>

            <div class="qd-divider" />

            <!-- 数据开发任务：SQL 语句 -->
            <section v-if="detail.sql" class="flex flex-col gap-2">
              <div class="flex items-center justify-between">
                <span class="text-[13px] font-semibold">
                  SQL 语句（{{ detail.sqlStatements }} 条）
                </span>
                <NSpace>
                  <NButton size="tiny" quaternary @click="copySql">复制 SQL</NButton>
                </NSpace>
              </div>
              <pre
                class="qd-mono max-h-[320px] overflow-auto whitespace-pre-wrap rounded-md p-3 text-[12px] leading-relaxed"
                :style="{ background: 'var(--qd-bg-sunken)', color: 'var(--qd-text-secondary)' }"
                >{{ detail.sql }}</pre
              >
            </section>

            <!-- 字段映射（仅集成任务） -->
            <section v-if="!detail.sql" class="flex flex-col gap-2">
              <div class="flex items-center justify-between">
                <span class="text-[13px] font-semibold">字段映射（{{ detail.fields.length }}）</span>
                <span class="qd-caption">源字段 → 目标列</span>
              </div>
              <div v-if="!detail.fields.length" class="qd-caption">未读到字段映射</div>
              <div v-else class="max-h-[220px] overflow-auto rounded-md border" :style="{ borderColor: 'var(--qd-border)' }">
                <table class="w-full text-[12px]">
                  <thead :style="{ background: 'var(--qd-bg-sunken)' }">
                    <tr>
                      <th class="px-3 py-1.5 text-left font-medium">源字段</th>
                      <th class="px-3 py-1.5 text-left font-medium">类型</th>
                      <th class="px-3 py-1.5 text-left font-medium">目标列</th>
                      <th class="px-3 py-1.5 text-left font-medium">匹配</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(f, i) in detail.fields" :key="i" class="border-t" :style="{ borderColor: 'var(--qd-border)' }">
                      <td class="qd-mono px-3 py-1.5">{{ f.source }}</td>
                      <td class="px-3 py-1.5" :style="{ color: 'var(--qd-text-tertiary)' }">{{ f.sourceType }}</td>
                      <td class="qd-mono px-3 py-1.5">{{ f.target }}</td>
                      <td class="px-3 py-1.5" :style="{ color: f.target === f.source ? 'var(--qd-success)' : 'var(--qd-warning)' }">
                        {{ f.target === f.source ? '同名' : '改名' }}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <div class="qd-divider" />

            <!-- 最近执行 -->
            <section class="flex flex-col gap-2">
              <div class="text-[13px] font-semibold">最近执行（{{ detail.instances.length }}）</div>
              <div v-if="!detail.instances.length" class="qd-caption">还没有执行记录</div>
              <div
                v-for="inst in detail.instances"
                :key="String(inst.id)"
                class="flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-[12px]"
                :style="{ borderColor: 'var(--qd-border)' }"
              >
                <span class="qd-num" style="color: var(--qd-text-secondary)">{{ formatDateTime(inst.startTime) }}</span>
                <StatusTag :label="executionStatusLabel(inst.status)" :tone="executionStatusTone(inst.status)" />
                <span class="qd-num" :style="{ color: 'var(--qd-text-tertiary)' }">
                  {{ formatDateTime(inst.endTime) }}
                </span>
              </div>
            </section>

            <div class="qd-divider" />

            <!-- 调度 -->
            <section class="flex flex-col gap-2">
              <div class="text-[13px] font-semibold">调度</div>
              <ScheduleEditor v-model:cron="cronEditing" />
              <div class="flex items-center gap-2">
                <NButton type="primary" secondary :disabled="!auth.hasPermi(`${permPrefix}:edit`)" @click="saveCron">
                  保存调度
                </NButton>
                <span class="qd-caption">Quartz 本地调度，保存后立即生效（cron 形态可在「高级」里查看/手写）</span>
              </div>
            </section>
          </div>
          <div v-else class="py-8 text-center text-[13px]" :style="{ color: 'var(--qd-text-tertiary)' }">
            加载中…
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>

    <!-- 快速改调度：不打开完整编辑，只调执行周期 -->
    <NModal
      v-model:show="scheduleQuick.show"
      preset="card"
      style="width: 560px"
      :title="`改调度 · ${scheduleQuick.task?.name || ''}`"
      :bordered="false"
    >
      <div class="flex flex-col gap-3">
        <ScheduleEditor v-model:cron="scheduleQuick.cron" />
        <span class="qd-caption">保存后对已上线任务立即生效（Quartz 本地调度，不依赖 DS）</span>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="scheduleQuick.show = false">取消</NButton>
          <NButton type="primary" :loading="scheduleQuick.saving" @click="saveScheduleQuick">保存</NButton>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>
