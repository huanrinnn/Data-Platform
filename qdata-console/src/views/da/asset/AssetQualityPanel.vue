<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue'
import {
  NButton,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NSpin,
  useMessage,
  type DataTableColumns,
} from 'naive-ui'
import { PhArrowsClockwise, PhPlayCircle } from '@phosphor-icons/vue'
import StatusTag from '@/components/StatusTag.vue'
import QualityTaskDetailDrawer from '@/views/da/quality/QualityTaskDetailDrawer.vue'
import {
  getQualityTask,
  listAllQualityTasks,
  startQualityTask,
  type DppQualityLog,
  type QualityTaskWithSource,
} from '@/api/dpp/quality'
import {
  listProblemsByLog,
  pageErrorData,
  updateErrorData,
  type QualityErrorDataRow,
  type QualityProblemRow,
} from '@/api/dpp/qualityProblem'
import { describeCron } from '@/views/dpp/task/components/cron-natural'
import { formatRelativeTime } from '@/utils/format'
import { useProjectStore } from '@/stores/project'

/**
 * 资产详情里的「数据质量」面板。
 *
 * - 任务列表：只展示与该资产表名匹配的质检任务（项目级 + 资产级），调度与最近执行用自然语言
 * - 点「详情」：直接复用「数据质量」页的详情抽屉（概览 + 校验规则 + 执行记录）
 * - 抽屉里点「异常数据」：继续用质量页那套流程处理问题数据
 */
const props = defineProps<{ tableName?: string; datasourceId?: number | null }>()

const message = useMessage()
const project = useProjectStore()

const loading = ref(false)
const error = ref('')
const tasks = ref<QualityTaskWithSource[]>([])
const starting = ref<number | null>(null)

/** 共用的质量任务详情抽屉 */
const detail = reactive({ show: false, taskId: null as number | null, tab: 'overview' as 'overview' | 'logs' })

/** 异常数据（按规则汇总） */
const problems = reactive({
  show: false,
  loading: false,
  logId: null as number | null,
  logName: '',
  rows: [] as QualityProblemRow[],
  error: '',
})

/** 问题明细（可标记处理） */
const problemDetail = reactive({
  show: false,
  loading: false,
  saving: false,
  rule: null as QualityProblemRow | null,
  rows: [] as QualityErrorDataRow[],
  error: '',
})

async function load() {
  if (!props.tableName) {
    tasks.value = []
    return
  }
  loading.value = true
  error.value = ''
  try {
    const all = await listAllQualityTasks({
    pageNum: 1,
    pageSize: 200,
    projectId: project.currentId ?? undefined,
    projectCode: project.currentCode || undefined,
  })
    const matched: QualityTaskWithSource[] = []
    for (const task of all) {
      if (task.id == null) continue
      const res = await getQualityTask(task.id).catch(() => null)
      const data = (res?.data || {}) as Record<string, unknown>
      const objs = (data.dppQualityTaskObjSaveReqVO || data.dppQualityTaskObjRespVOS || data.objList || []) as Array<
        Record<string, unknown>
      >
      const hit = objs.some((obj) => String(obj.tableName || obj.name || '') === props.tableName)
      if (hit) matched.push(task)
    }
    tasks.value = matched
  } catch (err) {
    error.value = (err as Error)?.message || '读取质量任务失败'
    tasks.value = []
  } finally {
    loading.value = false
  }
}

async function runTask(task: QualityTaskWithSource) {
  if (!task.id) return
  starting.value = task.id
  try {
    await startQualityTask(task.id)
    message.success('已触发执行，稍后可在详情里查看执行记录')
  } catch (err) {
    message.error((err as Error)?.message || '触发失败')
  } finally {
    starting.value = null
  }
}

function openDetail(task: QualityTaskWithSource) {
  detail.taskId = task.id ?? null
  detail.tab = 'overview'
  detail.show = true
}

/** 从详情抽屉的「异常数据」进入 */
async function openProblems(log: DppQualityLog) {
  if (!log.id) return
  problems.show = true
  problems.logId = Number(log.id)
  problems.logName = String(log.name || '')
  problems.rows = []
  problems.error = ''
  problems.loading = true
  try {
    const res = await listProblemsByLog(log.id)
    problems.rows = res.data?.rows || []
  } catch (err) {
    problems.error = (err as Error)?.message || '读取问题数据失败'
  } finally {
    problems.loading = false
  }
}

async function openProblemDetail(rule: QualityProblemRow) {
  problemDetail.show = true
  problemDetail.rule = rule
  problemDetail.rows = []
  problemDetail.error = ''
  problemDetail.loading = true
  try {
    const res = await pageErrorData({ reportId: Number(rule.id ?? 0), pageNum: 1, pageSize: 50 })
    problemDetail.rows = res.data?.content || []
  } catch (err) {
    problemDetail.error = (err as Error)?.message || '读取问题明细失败'
  } finally {
    problemDetail.loading = false
  }
}

async function handleRow(row: QualityErrorDataRow) {
  if (!problemDetail.rule?.id) return
  problemDetail.saving = true
  try {
    await updateErrorData({
      reportId: String(problemDetail.rule.id),
      dataIssueId: String(row.id ?? ''),
      updateType: '1',
      remark: '已处理',
    })
    message.success('已标记处理')
    if (problemDetail.rule) await openProblemDetail(problemDetail.rule)
    if (problems.logId) await openProblems({ id: problems.logId } as DppQualityLog)
  } catch (err) {
    message.error((err as Error)?.message || '处理失败')
  } finally {
    problemDetail.saving = false
  }
}

const taskColumns = computed<DataTableColumns<QualityTaskWithSource>>(() => [
  {
    title: '质量任务',
    key: 'taskName',
    minWidth: 180,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium' }, row.taskName || '—'),
        h(
          'span',
          { class: 'qd-caption' },
          `${row.__source === 'asset' ? '资产级' : '项目级'} · 规则 ${row.taskEvaluateNum ?? 0} 条`,
        ),
      ]),
  },
  {
    title: '状态',
    key: 'status',
    width: 90,
    render: (row) =>
      h(StatusTag, {
        label: String(row.status) === '1' ? '启用中' : '已停用',
        tone: String(row.status) === '1' ? 'success' : 'default',
      }),
  },
  {
    title: '调度',
    key: 'cycle',
    width: 150,
    render: (row) => (row.cycle ? describeCron(String(row.cycle)) : '仅手动执行'),
  },
  {
    title: '最近执行',
    key: 'lastExecuteTime',
    width: 130,
    render: (row) => formatRelativeTime(row.lastExecuteTime),
  },
  {
    title: '操作',
    key: '__actions',
    width: 170,
    fixed: 'right',
    render: (row) =>
      h('div', { class: 'flex items-center gap-1' }, [
        h(NButton, { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openDetail(row) }, { default: () => '详情' }),
        h(
          NButton,
          { size: 'tiny', quaternary: true, loading: starting.value === row.id, onClick: () => runTask(row) },
          { default: () => '执行一次', icon: () => h(PhPlayCircle, { size: 14 }) },
        ),
      ]),
  },
])

const problemColumns = computed<DataTableColumns<QualityProblemRow>>(() => [
  { title: '表', key: 'tableName', width: 150, render: (row) => row.tableName || '—' },
  { title: '字段', key: 'columnName', width: 130, render: (row) => row.columnName || '—' },
  { title: '规则', key: 'ruleName', minWidth: 160, render: (row) => row.ruleName || row.ruleCode || '—' },
  {
    title: '异常条数',
    key: 'problemTotal',
    width: 110,
    render: (row) => {
      const count = Number(row.problemTotal ?? 0)
      return h(
        NButton,
        { size: 'tiny', quaternary: true, type: count > 0 ? 'error' : 'default', onClick: () => openProblemDetail(row) },
        { default: () => `${count} 条 ›` },
      )
    },
  },
  { title: '检测时间', key: 'checkDate', width: 160, render: (row) => formatRelativeTime(row.checkDate) },
])

/** 问题明细表头：数据字段取并集 + 处理列 */
const detailColumns = computed<DataTableColumns<Record<string, unknown>>>(() => {
  const keys = new Set<string>()
  for (const row of problemDetail.rows) {
    try {
      const data = JSON.parse(String(row.dataJsonStr || '{}')) as Record<string, unknown>
      Object.keys(data).forEach((k) => keys.add(k))
    } catch {
      // 忽略无法解析的行
    }
  }
  const cols: DataTableColumns<Record<string, unknown>> = [...keys].map((key) => ({
    title: key,
    key,
    minWidth: 130,
    render: (row) => String(((row.__data as Record<string, unknown>) || {})[key] ?? '—'),
  }))
  cols.push({
    title: '处理',
    key: '__handle',
    width: 100,
    fixed: 'right',
    render: (row) =>
      h(
        NButton,
        { size: 'tiny', quaternary: true, type: 'primary', loading: problemDetail.saving, onClick: () => handleRow(row as unknown as QualityErrorDataRow) },
        { default: () => '已处理' },
      ),
  })
  return cols
})

const detailRows = computed(() =>
  problemDetail.rows.map((row) => {
    let data: Record<string, unknown> = {}
    try {
      data = JSON.parse(String(row.dataJsonStr || '{}')) as Record<string, unknown>
    } catch {
      data = {}
    }
    return { ...row, __data: data }
  }),
)

onMounted(load)
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="flex items-center justify-between">
      <div class="text-[13px]">
        该表的质检任务
        <span class="qd-caption">（共 {{ tasks.length }} 个：项目级 + 资产级）</span>
      </div>
      <NButton size="tiny" quaternary :loading="loading" @click="load">
        <template #icon><PhArrowsClockwise :size="14" /></template>
        刷新
      </NButton>
    </div>

    <div
      v-if="error"
      class="rounded-md px-3 py-2 text-[12px]"
      :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
    >
      {{ error }}
    </div>

    <div v-if="!loading && !tasks.length" class="qd-caption py-6 text-center">
      这张表还没有质检任务。可到「数据质量」页新建任务，把检测对象选成 {{ tableName || '本表' }}。
    </div>

    <NDataTable
      v-else
      :columns="taskColumns"
      :data="tasks"
      :loading="loading"
      size="small"
      :row-key="(row: QualityTaskWithSource) => row.id as number"
      :max-height="320"
      :scroll-x="820"
    />

    <!-- 复用「数据质量」页的详情抽屉 -->
    <QualityTaskDetailDrawer
      v-model:show="detail.show"
      :task-id="detail.taskId"
      :tab="detail.tab"
      @problems="openProblems"
    />

    <!-- 异常数据（按规则汇总） -->
    <NDrawer v-model:show="problems.show" :width="820" placement="right">
      <NDrawerContent :title="`异常数据 · ${problems.logName}`" closable>
        <div class="flex flex-col gap-2">
          <div class="qd-caption">点「异常条数」进入问题明细，可逐条标记处理。</div>
          <NSpin :show="problems.loading">
            <div v-if="problems.error" class="qd-caption py-6 text-center">{{ problems.error }}</div>
            <div v-else-if="!problems.rows.length" class="qd-caption py-6 text-center">这次执行没有发现问题数据。</div>
            <NDataTable
              v-else
              :columns="problemColumns"
              :data="problems.rows"
              size="small"
              :row-key="(row: QualityProblemRow) => String(row.id)"
              :max-height="480"
              :scroll-x="760"
            />
          </NSpin>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 问题明细（可处理） -->
    <NDrawer v-model:show="problemDetail.show" :width="880" placement="right">
      <NDrawerContent :title="`问题明细 · ${problemDetail.rule?.ruleName || ''}`" closable>
        <NSpin :show="problemDetail.loading">
          <div v-if="problemDetail.error" class="qd-caption py-6 text-center">{{ problemDetail.error }}</div>
          <div v-else-if="!detailRows.length" class="qd-caption py-6 text-center">该规则没有明细数据。</div>
          <NDataTable
            v-else
            :columns="detailColumns"
            :data="detailRows"
            size="small"
            :row-key="(row: Record<string, unknown>) => String(row.id)"
            :max-height="480"
            :scroll-x="900"
          />
        </NSpin>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
