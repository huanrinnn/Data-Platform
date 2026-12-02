<script setup lang="ts">
import { computed, h, onMounted, reactive, ref, watch } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NInput,
  NModal,
  NSelect,
  NSpace,
  NSpin,
  NTabPane,
  NTabs,
  NTag,
  useMessage,
  type DataTableColumns,
} from 'naive-ui'
import {
  PhArrowsClockwise,
  PhEye,
  PhMagnifyingGlass,
  PhPencilSimple,
  PhPlay,
  PhPlus,
  PhPower,
  PhTrash,
} from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import CatManagerDrawer from '@/components/cat/CatManagerDrawer.vue'
import { qualityCatApi } from '@/api/att/cat'
import StatusTag from '@/components/StatusTag.vue'
import EmptyState from '@/components/EmptyState.vue'
import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'
import { useProjectStore } from '@/stores/project'
import { useDialog } from 'naive-ui'
import QualityTaskDrawer from './QualityTaskDrawer.vue'
import { describeCron } from '@/views/dpp/task/components/cron-natural'
import { formatRelativeTime } from '@/utils/format'
import { listProblemsByLog, pageErrorData, updateErrorData, type QualityErrorDataRow, type QualityProblemRow } from '@/api/dpp/qualityProblem'
import {
  deleteQualityTask,
  getQualityTask,
  listAllQualityTasks,
  listQualityLogPage,
  startQualityTask,
  updateQualityTaskStatus,
  type DppQualityLog,
  type DppQualityTask,
} from '@/api/dpp/quality'

/**
 * 数据质量（任务 + 执行日志）
 *
 * 布局：任务列表占满整行，日志收进「详情」抽屉的页签里（原来是左右分栏，右边一列又窄又空）。
 * 数据：后端把「项目级」和「资产级（按资产编排）」分成两套，这里合并后本地分页。
 */
const message = useMessage()
const project = useProjectStore()

type QualityRow = DppQualityTask & { __source?: 'project' | 'asset' }

const filters = reactive({ taskName: '', source: null as string | null, status: null as string | null })

const sourceOptions = [
  { label: '项目级', value: 'project' },
  { label: '资产级', value: 'asset' },
]
const statusOptions = [
  { label: '已上线', value: '1' },
  { label: '草稿', value: '0' },
]

const allTasks = ref<QualityRow[]>([])
const loading = ref(false)
const errorText = ref('')

const pageNum = ref(1)
const pageSize = ref(20)

const filteredRows = computed(() => {
  const keyword = filters.taskName.trim().toLowerCase()
  return allTasks.value.filter((row) => {
    if (keyword && !String(row.taskName || '').toLowerCase().includes(keyword)) return false
    if (filters.source && (row.__source === 'asset' ? 'asset' : 'project') !== filters.source) return false
    if (filters.status && String(row.status ?? '') !== filters.status) return false
    return true
  })
})

const rows = computed(() => {
  const start = (pageNum.value - 1) * pageSize.value
  return filteredRows.value.slice(start, start + pageSize.value)
})

const pagination = computed(() => ({
  page: pageNum.value,
  pageSize: pageSize.value,
  itemCount: filteredRows.value.length,
  showSizePicker: true,
  pageSizes: [10, 20, 50],
  onChange: (page: number) => {
    pageNum.value = page
  },
  onUpdatePageSize: (size: number) => {
    pageSize.value = size
    pageNum.value = 1
  },
}))

async function fetch() {
  if (!project.currentId) {
    allTasks.value = []
    return
  }
  loading.value = true
  errorText.value = ''
  try {
    const merged = await listAllQualityTasks({
      projectId: project.currentId,
      projectCode: project.currentCode || undefined,
    })
    allTasks.value = merged as QualityRow[]
  } catch (error) {
    allTasks.value = []
    errorText.value = (error as Error)?.message || '读取质量任务失败'
  } finally {
    loading.value = false
  }
}

function search() {
  pageNum.value = 1
  // 合并后是本地数据，搜索只需重置页码
}

function reset() {
  filters.taskName = ''
  filters.source = null
  filters.status = null
  pageNum.value = 1
}

const rowKey = (row: QualityRow) => row.id as number

// ---------- 列表列 ----------
const columns = computed<DataTableColumns<QualityRow>>(() => [
  {
    title: '任务名称',
    key: 'taskName',
    minWidth: 220,
    fixed: 'left',
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium', style: 'color: var(--qd-text-primary)' }, row.taskName || '—'),
        h('span', { class: 'qd-caption' }, [row.catName, row.datasourceName].filter(Boolean).join(' · ') || '—'),
      ]),
  },
  {
    title: '对象 / 规则',
    key: 'taskObjNum',
    width: 120,
    render: (row) => h('span', { class: 'qd-num text-[12px]' }, `${row.taskObjNum ?? 0} / ${row.taskEvaluateNum ?? 0}`),
  },
  {
    title: '调度',
    key: 'cycle',
    width: 140,
    render: (row) => (row.cycle ? describeCron(String(row.cycle)) : '仅手动'),
  },
  {
    title: '最近执行',
    key: 'lastExecuteTime',
    width: 175,
    render: (row) =>
      row.lastExecuteTime
        ? h('span', { class: 'text-[12px] whitespace-nowrap' }, formatRelativeTime(row.lastExecuteTime))
        : '未执行',
  },
  {
    title: '负责人',
    key: 'contact',
    width: 100,
    render: (row) => row.contact || row.contactNumber || '未指定',
  },
  {
    title: '来源',
    key: '__source',
    width: 88,
    render: (row) =>
      h(StatusTag, {
        label: row.__source === 'asset' ? '资产级' : '项目级',
        tone: row.__source === 'asset' ? 'info' : 'default',
      }),
  },
  {
    title: '状态',
    key: 'status',
    width: 90,
    render: (row) =>
      h(StatusTag, {
        label: row.status === '1' ? '已上线' : row.status === '0' ? '草稿' : '未上线',
        tone: row.status === '1' ? 'success' : 'default',
      }),
  },
  {
    title: '操作',
    key: '__actions',
    width: 330,
    fixed: 'right',
    render: (row) =>
      h('div', { class: 'flex items-center gap-1' }, [
        h(NButton, { size: 'tiny', quaternary: true, onClick: () => openDetail(row) }, { default: () => '详情', icon: () => h(PhEye, { size: 14 }) }),
        h(NButton, { size: 'tiny', quaternary: true, onClick: () => openEdit(row) }, { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) }),
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => toggleRelease(row) },
          { default: () => (row.status === '1' ? '下线' : '上线'), icon: () => h(PhPower, { size: 14 }) },
        ),
        h(
          NButton,
          {
            size: 'tiny',
            quaternary: true,
            loading: isRunning(row.id),
            disabled: row.status !== '1' || isRunning(row.id),
            onClick: () => runOnce(row),
          },
          { default: () => (isRunning(row.id) ? '执行中' : '执行'), icon: () => h(PhPlay, { size: 14 }) },
        ),
        h(
          NButton,
          { size: 'tiny', quaternary: true, type: 'error', onClick: () => onDelete(row) },
          { default: () => '删除', icon: () => h(PhTrash, { size: 14 }) },
        ),
      ]),
  },
])

// ---------- 详情 ----------
const detail = reactive({
  show: false,
  task: null as QualityRow | null,
  tab: 'overview' as 'overview' | 'logs',
  logs: [] as DppQualityLog[],
  rules: [] as Array<Record<string, unknown>>,
  logsLoading: false,
  logsError: '',
})

/** 执行记录列 */
const logColumns = computed<DataTableColumns<DppQualityLog>>(() => [
  { title: '执行时间', key: 'startTime', width: 170, render: (row) => row.startTime || row.createTime || '—' },
  {
    title: '结果',
    key: 'problemData',
    width: 100,
    render: (row) => {
      const problems = Number(row.problemData ?? 0)
      return h(StatusTag, {
        label: problems <= 0 ? '通过' : '有问题',
        tone: problems <= 0 ? 'success' : 'error',
      })
    },
  },
  {
    title: '问题数据',
    key: 'problemData2',
    width: 110,
    render: (row) => {
      const raw = Number(row.problemData ?? 0)
      const label = raw < 0 ? '未评估 ›' : `${Math.max(0, raw)} 条 ›`
      return h(
        NButton,
        { size: 'tiny', quaternary: true, type: raw > 0 ? 'error' : 'default', onClick: () => openProblems(row) },
        { default: () => label },
      )
    },
  },
  { title: '结束时间', key: 'endTime', width: 170, render: (row) => row.endTime || '—' },
])

async function openDetail(row: QualityRow, tab: 'overview' | 'logs' = 'overview') {
  detail.task = row
  detail.tab = tab
  detail.show = true
  detail.logs = []
  detail.logsError = ''
  if (!row.id) return
  detail.logsLoading = true
  try {
    const res = await listQualityLogPage({ qualityId: row.id, pageNum: 1, pageSize: 50 })
    // 最新的执行记录放最上面，方便处理
    detail.logs = [...(res.data?.rows || [])].sort((a, b) => String(b.startTime || '').localeCompare(String(a.startTime || '')))
    // 概览里展示规则清单
    const taskRes = await getQualityTask(row.id).catch(() => null)
    // 回读时字段名是 ...RespVOS，写入时才是 ...SaveReqVO，两个都要兼容（否则规则数恒为 0）
    const taskData = (taskRes?.data || {}) as Record<string, unknown>
    const rulesRaw = (taskData.dppQualityTaskEvaluateSaveReqVO || taskData.dppQualityTaskEvaluateRespVOS || []) as Array<Record<string, unknown>>
    detail.rules = rulesRaw
  } catch (error) {
    detail.logsError = (error as Error)?.message || '读取执行日志失败'
  } finally {
    detail.logsLoading = false
  }
}

// ---------- 类目管理（入口在页面右上角，和「新建质量任务」并排） ----------
const catDrawer = reactive({ show: false })
const catPerms = { add: 'att:qualityCat:add', edit: 'att:qualityCat:edit', remove: 'att:qualityCat:remove' }

// ---------- 新建 / 编辑 / 删除 ----------
const drawer = reactive({ show: false, taskId: null as number | null })
const dialog = useDialog()

function openCreate() {
  drawer.taskId = null
  drawer.show = true
}

function openEdit(row: QualityRow) {
  drawer.taskId = row.id ?? null
  drawer.show = true
}

async function toggleRelease(row: QualityRow) {
  if (!row.id) return
  const online = row.status === '1'
  try {
    await updateQualityTaskStatus({ id: row.id, status: online ? '0' : '1' })
    message.success(online ? '已下线' : '已上线')
    void fetch()
  } catch (error) {
    message.error((error as Error)?.message || (online ? '下线失败' : '上线失败'))
  }
}

/** 正在执行中的任务 id（用于按钮 loading，避免连点触发执行器的"上一次还在运行"） */
const runningIds = ref<number[]>([])
const isRunning = (id?: number) => id != null && runningIds.value.includes(id)

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * 轮询"最近执行时间"判断是否完成。
 *
 * 注意：不能用 `/dpp/qualityTask/{id}` —— 详情接口不返回 lastExecuteTime（该字段是列表查询时
 * 从最新执行记录里拼出来的）。所以这里查列表再定位到本任务。
 */
async function waitForExecution(id: number, beforeMaxId: number, maxWaitMs = 40000) {
  const started = Date.now()
  while (Date.now() - started < maxWaitMs) {
    await sleep(2000)
    try {
      // 日志接口按 id 升序返回，最新记录在末尾，因此以"最大 id 变大"为完成信号
      const res = await listQualityLogPage({ qualityId: id, pageNum: 1, pageSize: 50 })
      const rows = res.data?.rows || []
      const maxId = rows.reduce((max, r) => Math.max(max, Number(r.id ?? 0)), 0)
      if (maxId > beforeMaxId) {
        const latest = rows.find((r) => Number(r.id) === maxId)
        return latest || {}
      }
    } catch {
      /* 忽略单次失败，继续等 */
    }
  }
  return null
}
async function runOnce(row: QualityRow) {
  if (!row.id) return
  // 正向语义：必须先上线（status='1'）才能执行
  if (row.status !== '1') {
    message.warning('任务未上线，请先「上线」再执行')
    return
  }
  if (isRunning(row.id)) {
    message.warning('该任务正在执行，请稍候')
    return
  }

  runningIds.value = [...runningIds.value, row.id]
  try {
    // 记录执行前的最大日志 id，用来判断这次执行是否已落库
    const beforeMaxId = await listQualityLogPage({ qualityId: row.id, pageNum: 1, pageSize: 50 })
      .then((res) => (res.data?.rows || []).reduce((max, r) => Math.max(max, Number(r.id ?? 0)), 0))
      .catch(() => 0)

    // 后端会同步调用质量执行器（8083），执行器忙时请求可能长时间不返回；
    // 这里加超时，保证按钮不会永远停在"执行中"
    await Promise.race([
      startQualityTask(row.id),
      sleep(20000).then(() => {
        throw new Error('执行请求超时（超过 20 秒未返回），请稍后刷新查看执行记录')
      }),
    ])

    const done = await waitForExecution(row.id, beforeMaxId)
    if (done) {
      const problems = Number(done.problemData ?? 0)
      if (problems === 0) message.success('执行完成：通过')
      else message.warning(`执行完成：发现 ${problems} 条问题数据`)
      // 执行完成后把详情里最新的执行记录刷出来
      if (detail.show && detail.task?.id === row.id) void openDetail(row, 'logs')
    } else {
      message.info('已提交执行，结果尚未回写；点「详情 → 执行记录」可查看')
    }
    void fetch()
  } catch (error) {
    message.error((error as Error)?.message || '触发执行失败')
  } finally {
    runningIds.value = runningIds.value.filter((id) => id !== row.id)
  }
}

function onDelete(row: QualityRow) {
  dialog.warning({
    title: '删除质量任务',
    content: `确认删除「${row.taskName}」？该任务的对象与规则会一并删除。`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      if (!row.id) return
      try {
        await deleteQualityTask(row.id)
        message.success('已删除')
        void fetch()
      } catch (error) {
        message.error((error as Error)?.message || '删除失败')
      }
    },
  })
}

// ---------- 问题数据（点执行记录里的问题条数进入） ----------
const problems = reactive({
  show: false,
  loading: false,
  logId: null as number | null,
  logName: '',
  rows: [] as QualityProblemRow[],
  error: '',
})

async function openProblems(log: DppQualityLog) {
  if (!log.id) return
  problems.show = true
  problems.loading = true
  problems.error = ''
  problems.logId = Number(log.id)
  problems.logName = log.name || ''
  problems.rows = []
  try {
    const res = await listProblemsByLog(log.id)
    problems.rows = res.data?.rows || []
  } catch (error) {
    problems.error = (error as Error)?.message || '读取问题数据失败'
  } finally {
    problems.loading = false
  }
}

// ---------- 问题明细（点某条规则的"问题数"进入，可处理） ----------
const problemDetail = reactive({
  show: false,
  loading: false,
  saving: false,
  rule: null as QualityProblemRow | null,
  rows: [] as QualityErrorDataRow[],
  error: '',
})

async function openProblemDetail(rule: QualityProblemRow) {
  problemDetail.show = true
  problemDetail.rule = rule
  problemDetail.rows = []
  problemDetail.error = ''
  problemDetail.loading = true
  try {
    const res = await pageErrorData({ reportId: Number(rule.id ?? 0), pageNum: 1, pageSize: 50 })
    problemDetail.rows = res.data?.content || []
  } catch (error) {
    problemDetail.error = (error as Error)?.message || '读取问题明细失败'
  } finally {
    problemDetail.loading = false
  }
}

/** 处理一条问题数据（旧壳注释：改值/改状态都走同一个接口） */
async function handleProblemRow(row: QualityErrorDataRow) {
  problemDetail.saving = true
  try {
    if (!problemDetail.rule?.id) return
    await updateErrorData({
      reportId: String(problemDetail.rule.id),
      dataIssueId: String(row.id ?? ''),
      updateType: '1',
      remark: '已处理',
    })
    message.success('已标记处理')
    if (problemDetail.rule) await openProblemDetail(problemDetail.rule)
    if (problems.logId) await openProblems({ id: problems.logId } as DppQualityLog)
  } catch (error) {
    message.error((error as Error)?.message || '处理失败')
  } finally {
    problemDetail.saving = false
  }
}

/** 明细行里的 dataJsonStr 解析成对象，供表格按字段展示 */
const problemDetailRows = computed(() => {
  const ruleColumn = String(problemDetail.rule?.columnName || '')
  return problemDetail.rows.map((row) => {
    let data: Record<string, unknown> = {}
    try {
      data = JSON.parse(String(row.dataJsonStr || '{}')) as Record<string, unknown>
    } catch {
      data = {}
    }
    return { ...row, __data: data, __badColumn: ruleColumn }
  })
})

/** 明细表头：取所有行字段的并集 */
const problemDetailColumns = computed(() => {
  const keys = new Set<string>()
  for (const row of problemDetailRows.value) {
    for (const key of Object.keys(row.__data as Record<string, unknown>)) keys.add(key)
  }
  const badColumn = String(problemDetail.rule?.columnName || '')
  const cols = [...keys].map((key) => ({
    title: key,
    key,
    minWidth: 130,
    render: (row: Record<string, unknown>) => {
      const data = row.__data as Record<string, unknown>
      const value = data[key]
      const isBad = key === badColumn
      return h(
        'span',
        {
          class: 'qd-mono text-[12px]',
          style: isBad ? { color: 'var(--qd-danger)', fontWeight: 600 } : undefined,
        },
        value === null || value === undefined ? '(空)' : String(value),
      )
    },
  }))
  return [
    ...cols,
    {
      title: '操作',
      key: '__ops',
      width: 110,
      fixed: 'right' as const,
      render: (row: Record<string, unknown>) =>
        h(
          NButton,
          { size: 'tiny', quaternary: true, disabled: problemDetail.saving, onClick: () => openProblemEdit(row as never) },
          { default: () => '处理' },
        ),
    },
  ]
})

/** 处理问题数据：可只标记，也可修正值并写回（repair=1） */
const problemEdit = reactive({
  show: false,
  saving: false,
  row: null as QualityErrorDataRow | null,
  field: '',
  oldValue: '',
  newValue: '',
  /** 定位条件："k=v,k2=v2"，修复时作为 keyWordData 提交 */
  locator: '',
  remark: '',
})

function openProblemEdit(row: QualityErrorDataRow) {
  const rule = problemDetail.rule
  const fieldName = String(rule?.columnName || '')
  let data: Record<string, unknown> = {}
  try {
    data = JSON.parse(String(row.dataJsonStr || '{}')) as Record<string, unknown>
  } catch {
    data = {}
  }
  problemEdit.row = row
  problemEdit.field = fieldName
  problemEdit.oldValue = fieldName && data[fieldName] != null ? String(data[fieldName]) : ''
  problemEdit.newValue = problemEdit.oldValue
  problemEdit.remark = ''
  problemEdit.show = true
}

/**
 * 反查数据源 id。
 * dpp_evaluate_log 表里没有 datasource_id，规则行拿不到；但资产表(da_asset)有，
 * 用 tableName 匹配资产即可。执行器缺 datasourceId 会直接 return false。
 */
async function resolveDatasourceId(tableName: string): Promise<number | undefined> {
  if (!tableName) return undefined
  try {
    const res = await request.get<AjaxResult<{ rows?: Array<Record<string, unknown>> }>>('/da/asset/list', {
      pageNum: 1,
      pageSize: 200,
    })
    const rows = (res.data?.rows || []) as Array<Record<string, unknown>>
    const hit = rows.find((a) => String(a.tableName || '') === tableName)
    const id = Number(hit?.datasourceId ?? 0)
    return id || undefined
  } catch {
    return undefined
  }
}

async function submitProblemEdit(repair: boolean) {
  const rule = problemDetail.rule
  const row = problemEdit.row
  if (!rule?.id || !row) return

  // 定位条件："k=v,k2=v2" → { k: v, k2: v2 }
  const keyWordData: Record<string, unknown> = {}
  for (const piece of problemEdit.locator.split(',')) {
    const [k, ...rest] = piece.split('=')
    const key = (k || '').trim()
    if (key) keyWordData[key] = rest.join('=').trim()
  }

  let data: Record<string, unknown> = {}
  try {
    data = JSON.parse(String(row.dataJsonStr || '{}')) as Record<string, unknown>
  } catch {
    data = {}
  }

  problemEdit.saving = true
  try {
    // 与旧壳一致：修复数据 updateType='1'（需 tableName/datasourceId/oldData/updatedData/keyWordData）
    //              加备注   updateType='2'（只需 id/reportId/remark）
    // 执行器源码口径：
    //   keyWordData  = 要 SET 的字段（不是定位条件）
    //   oldData      = { id, dataJsonStr, jsonData }，其中 jsonData 是 WHERE 用的整行 Map
    //   updatedData  = 更新后的整行（写回 mongo）
    const payload = repair
      ? {
          reportId: String(rule.id),
          updateType: '1',
          tableName: String(rule.tableName || ''),
          datasourceId: await resolveDatasourceId(String(rule.tableName || '')),
          keyWordData: { [problemEdit.field]: problemEdit.newValue },
          oldData: {
            id: String(row.id ?? ''),
            dataJsonStr: String(row.dataJsonStr || ''),
            jsonData: { ...data },
          },
          updatedData: { ...data, [problemEdit.field]: problemEdit.newValue },
        }
      : {
          id: String(row.id ?? ''),
          reportId: String(rule.id),
          updateType: '2',
          remark: problemEdit.remark || '已处理',
        }
    const res = await updateErrorData(payload as never)
    // 后端把业务结果放在 data 里：false 表示没写成功（之前误报成功就是这个原因）
    if (res.data === false) {
      message.error('服务端未写入成功，请检查定位条件是否匹配到数据行')
      return
    }
    message.success(repair ? '已修复并标记' : '已记录处理备注')
    problemEdit.show = false
    await openProblemDetail(rule)
    if (problems.logId) await openProblems({ id: problems.logId } as DppQualityLog)
  } catch (error) {
    message.error((error as Error)?.message || '处理失败')
  } finally {
    problemEdit.saving = false
  }
}

// 首屏加载（之前重建时漏掉，导致要手动点刷新才出数据）
onMounted(() => {
  void fetch()
})

// 质量任务按项目隔离：切换顶栏项目后刷新
watch(
  () => project.currentId,
  () => fetch(),
)
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="数据质量"
      description="按资产表编排的校验任务，点详情看规则概览与每次执行的得分。"
      :count="filteredRows.length"
    >
      <template #actions>
        <NSpace :size="8">
          <NButton :loading="loading" @click="fetch">
            <template #icon><PhArrowsClockwise :size="15" /></template>
            刷新
          </NButton>
          <NButton @click="catDrawer.show = true">管理质量类目</NButton>
          <NButton type="primary" @click="openCreate">
            <template #icon><PhPlus :size="15" /></template>
            新建质量任务
          </NButton>
        </NSpace>
      </template>
    </PageHeader>

    <CatManagerDrawer
      v-model:show="catDrawer.show"
      :api="qualityCatApi"
      :perms="catPerms"
      title="数据质量类目"
      task-label="质量任务"
    />

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="q-name">任务名称</label>
          <NInput
            id="q-name"
            v-model:value="filters.taskName"
            placeholder="任务名称"
            clearable
            class="w-[190px]"
            @keydown.enter="search"
          />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="q-source">来源</label>
          <NSelect id="q-source" v-model:value="filters.source" :options="sourceOptions" placeholder="全部" clearable class="w-[130px]" />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="q-status">任务状态</label>
          <NSelect id="q-status" v-model:value="filters.status" :options="statusOptions" placeholder="全部" clearable class="w-[130px]" />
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

    <div
      v-if="errorText"
      class="rounded-md px-3 py-2 text-[13px]"
      :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
    >
      {{ errorText }}
      <NButton text type="primary" size="tiny" class="ml-2" @click="fetch">重试</NButton>
    </div>

    <NCard size="small">
      <NDataTable
        :columns="columns"
        :data="rows"
        :loading="loading"
        :pagination="pagination"
        :row-key="rowKey"
        :scroll-x="1280"
        :max-height="'calc(100vh - 350px)'"
        size="small"
      >
        <template #empty>
          <EmptyState
            title="还没有质量任务"
            description="质量任务按资产表编排（选表 → 勾字段 → 配规则），当前项目下还没有配置。"
          />
        </template>
      </NDataTable>
    </NCard>

    <!-- 任务详情 -->
    <NDrawer v-model:show="detail.show" :width="880" placement="right">
      <NDrawerContent :title="detail.task?.taskName || '质量任务详情'" closable>
        <div v-if="detail.task" class="flex flex-col gap-3">
          <NTabs v-model:value="detail.tab" type="line" size="small">
            <NTabPane name="overview" tab="概览">
              <div class="grid grid-cols-3 gap-x-4 gap-y-2 text-[12px]">
                <div>
                  <div class="qd-caption">分类</div>
                  <div>{{ detail.task.catName || '—' }}</div>
                </div>
                <div>
                  <div class="qd-caption">数据源</div>
                  <div>{{ detail.task.datasourceName || '—' }}</div>
                </div>
                <div>
                  <div class="qd-caption">对象 / 规则</div>
                  <div class="qd-num">{{ detail.task.taskObjNum ?? 0 }} / {{ detail.task.taskEvaluateNum ?? 0 }}</div>
                </div>
                <div>
                  <div class="qd-caption">调度</div>
                  <div>{{ detail.task.cycle ? describeCron(String(detail.task.cycle)) : '仅手动' }}</div>
                </div>
                <div>
                  <div class="qd-caption">负责人</div>
                  <div>{{ detail.task.contact || detail.task.contactNumber || '未指定' }}</div>
                </div>
                <div>
                  <div class="qd-caption">最近执行</div>
                  <div>{{ formatRelativeTime(detail.task.lastExecuteTime) }}</div>
                </div>
              </div>

              <div class="mt-3">
                <div class="mb-1 text-[13px] font-semibold">校验规则（{{ detail.rules.length }}）</div>
                <div v-if="!detail.rules.length" class="qd-caption">该任务还没有规则</div>
                <NDataTable
                  v-else
                  size="small"
                  :max-height="240"
                  :data="detail.rules"
                  :columns="[
                    { title: '字段', key: 'evaColumn', width: 160, render: (r) => r.evaColumn || '—' },
                    { title: '规则', key: 'ruleName', minWidth: 160, render: (r) => r.ruleName || r.ruleCode || '—' },
                    { title: '规则码', key: 'ruleCode', width: 200, render: (r) => h('span', { class: 'qd-mono text-[11px]' }, String(r.ruleCode || '')) },
                    { title: '告警级别', key: 'warningLevel', width: 100, render: (r) => String(r.warningLevel ?? '—') },
                  ]"
                />
              </div>
            </NTabPane>

            <NTabPane name="logs" :tab="`执行记录（${detail.logs.length}）`">
              <NSpin :show="detail.logsLoading">
                <div v-if="detail.logsError" class="qd-caption py-8 text-center">{{ detail.logsError }}</div>
                <div v-else-if="!detail.logs.length" class="qd-caption py-10 text-center">该任务还没有执行记录</div>
                <NDataTable
                  v-else
                  :columns="logColumns"
                  :data="detail.logs"
                  size="small"
                  :max-height="'calc(100vh - 320px)'"
                  :scroll-x="820"
                />
              </NSpin>
            </NTabPane>
          </NTabs>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 问题数据：哪条规则、多少条问题 -->
    <NDrawer v-model:show="problems.show" :width="760" placement="right">
      <NDrawerContent :title="`问题数据 · ${problems.logName}`" closable>
        <NSpin :show="problems.loading">
          <div v-if="problems.error" class="qd-caption py-8 text-center">{{ problems.error }}</div>
          <div v-else-if="!problems.rows.length" class="qd-caption py-10 text-center">这次执行没有产生问题数据</div>
          <NDataTable
            v-else
            size="small"
            :max-height="'calc(100vh - 260px)'"
            :scroll-x="700"
            :columns="[
              { title: '规则', key: 'ruleName', minWidth: 160, render: (r) => r.ruleName || r.ruleCode || '—' },
              { title: '字段', key: 'columnName', width: 150, render: (r) => r.columnName || '—' },
              { title: '校验总数', key: 'total', width: 110, render: (r) => (r.total != null ? String(r.total) : '—') },
              { title: '问题数', key: 'problemTotal', width: 110, render: (r) => { const n = Number(r.problemTotal ?? 0); if (n <= 0) return h('span', { class: 'qd-num' }, '0'); return h(NButton, { size: 'tiny', quaternary: true, type: 'error', onClick: () => openProblemDetail(r) }, { default: () => n + ' 条 ›' }); } },
              { title: '校验时间', key: 'checkDate', width: 170, render: (r) => r.checkDate || '—' },
            ]"
            :data="problems.rows"
          />
        </NSpin>
      </NDrawerContent>
    </NDrawer>

    <!-- 问题明细：具体哪几行违反规则，可逐条处理（reportId = 规则行 id） -->
    <NDrawer v-model:show="problemDetail.show" :width="880" placement="right">
      <NDrawerContent :title="`问题明细 · ${problemDetail.rule?.ruleName || ''}`" closable>
        <NSpin :show="problemDetail.loading">
          <div v-if="problemDetail.error" class="qd-caption py-8 text-center">{{ problemDetail.error }}</div>
          <div v-else-if="!problemDetail.rows.length" class="qd-caption py-10 text-center">
            该规则没有明细数据（或已全部处理）
          </div>
          <div v-else class="flex flex-col gap-2">
            <div class="qd-caption">
              红色列为违反规则的字段；共 {{ problemDetail.rows.length }} 条问题数据
            </div>
            <NDataTable
              size="small"
              :max-height="'calc(100vh - 300px)'"
              :data="problemDetailRows"
              :columns="problemDetailColumns"
            />
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>

    <!-- 处理问题数据：可只标记，也可修正值并写回 -->
    <NModal v-model:show="problemEdit.show" preset="card" style="width: 520px" title="处理问题数据" :bordered="false">
      <div class="flex flex-col gap-3 text-[13px]">
        <div>
          <div class="qd-caption">规则</div>
          <div>{{ problemDetail.rule?.ruleName || '—' }}</div>
        </div>
        <div>
          <div class="qd-caption">字段</div>
          <div class="qd-mono">{{ problemEdit.field || '—' }}</div>
        </div>
        <div>
          <div class="qd-caption mb-1">当前值</div>
          <NInput :value="problemEdit.oldValue || '(空)'" disabled />
        </div>
        <div>
          <div class="qd-caption mb-1">修正值</div>
          <NInput v-model:value="problemEdit.newValue" placeholder="填写正确的值" />
        </div>
        <div>
          <div class="qd-caption mb-1">备注</div>
          <NInput v-model:value="problemEdit.remark" placeholder="可选，例如：手工补全" />
        </div>
        <div class="qd-caption">
          修复并标记会把修正值写回数据源；仅标记只改处理状态、不动数据。
        </div>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="problemEdit.show = false">取消</NButton>
          <NButton :loading="problemEdit.saving" @click="submitProblemEdit(false)">仅标记已处理</NButton>
          <NButton type="primary" :loading="problemEdit.saving" @click="submitProblemEdit(true)">修复并标记</NButton>
        </NSpace>
      </template>
    </NModal>

    <QualityTaskDrawer v-model:show="drawer.show" :task-id="drawer.taskId" @saved="fetch" />
  </div>
</template>
