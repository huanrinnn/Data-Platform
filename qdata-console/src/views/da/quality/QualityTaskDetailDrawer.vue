<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'
import { NButton, NDataTable, NDrawer, NDrawerContent, NSpin, NTabs, NTabPane, type DataTableColumns } from 'naive-ui'
import StatusTag from '@/components/StatusTag.vue'
import { getQualityTask, listQualityLogPage, type DppQualityLog, type DppQualityTask } from '@/api/dpp/quality'
import { describeCron } from '@/views/dpp/task/components/cron-natural'
import { formatRelativeTime } from '@/utils/format'

/**
 * 质量任务详情抽屉（与「数据质量」页的详情抽屉同一套内容）。
 *
 * 资产详情里点质检任务直接复用它，避免两个页面各写一套。
 * 内容：概览（分类 / 数据源 / 对象规则数 / 调度 / 负责人 / 最近执行）+ 校验规则列表 + 执行记录。
 */
const props = withDefaults(
  defineProps<{
    show: boolean
    taskId?: number | null
    /** 打开时停在哪个页签 */
    tab?: 'overview' | 'logs'
  }>(),
  { taskId: null, tab: 'overview' },
)

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void
  /** 点执行记录里的「异常数据」时抛给外层处理 */
  (e: 'problems', log: DppQualityLog): void
}>()

const visible = computed({
  get: () => props.show,
  set: (value: boolean) => emit('update:show', value),
})

const activeTab = ref<'overview' | 'logs'>('overview')
const task = ref<DppQualityTask | null>(null)
const rules = ref<Array<Record<string, unknown>>>([])
const logs = ref<DppQualityLog[]>([])
const loading = ref(false)
const logsLoading = ref(false)
const error = ref('')

/** 执行记录列：时间与结果都用自然语言 */
const logColumns = computed<DataTableColumns<DppQualityLog>>(() => [
  {
    title: '执行时间',
    key: 'startTime',
    width: 150,
    render: (row) => formatRelativeTime(row.startTime || row.createTime),
  },
  {
    title: '结果',
    key: 'problemData',
    width: 90,
    render: (row) => {
      const problems = Number(row.problemData ?? 0)
      return h(StatusTag, {
        label: problems <= 0 ? '通过' : '有问题',
        tone: problems <= 0 ? 'success' : 'error',
      })
    },
  },
  {
    title: '异常数据',
    key: 'problemData2',
    width: 120,
    render: (row) => {
      const raw = Number(row.problemData ?? 0)
      return h(
        NButton,
        { size: 'tiny', quaternary: true, type: raw > 0 ? 'error' : 'default', onClick: () => emit('problems', row) },
        { default: () => (raw < 0 ? '未评估 ›' : `${Math.max(0, raw)} 条 ›`) },
      )
    },
  },
  { title: '耗时', key: 'duration', width: 100, render: (row) => durationText(row) },
])

function durationText(row: DppQualityLog): string {
  const start = row.startTime ? new Date(String(row.startTime)).getTime() : NaN
  const end = row.endTime ? new Date(String(row.endTime)).getTime() : NaN
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '—'
  const seconds = Math.round((end - start) / 1000)
  if (seconds < 60) return `${seconds} 秒`
  return `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`
}

async function load(taskId: number) {
  loading.value = true
  error.value = ''
  task.value = null
  rules.value = []
  logs.value = []
  try {
    const [taskRes, logRes] = await Promise.all([
      getQualityTask(taskId).catch(() => null),
      listQualityLogPage({ qualityId: taskId, pageNum: 1, pageSize: 50 }).catch(() => null),
    ])
    const data = (taskRes?.data || {}) as Record<string, unknown>
    // 回读时字段名是 ...RespVOS，写入时才是 ...SaveReqVO，两个都要兼容
    const rulesRaw = (data.dppQualityTaskEvaluateSaveReqVO || data.dppQualityTaskEvaluateRespVOS || []) as Array<
      Record<string, unknown>
    >
    rules.value = rulesRaw
    task.value = data as unknown as DppQualityTask
    logs.value = [...(logRes?.data?.rows || [])].sort((a, b) =>
      String(b.startTime || '').localeCompare(String(a.startTime || '')),
    )
  } catch (err) {
    error.value = (err as Error)?.message || '读取质量任务失败'
  } finally {
    loading.value = false
    logsLoading.value = false
  }
}

watch(
  () => [props.show, props.taskId] as const,
  ([show, taskId]) => {
    if (!show || !taskId) return
    activeTab.value = props.tab
    void load(Number(taskId))
  },
  { immediate: true },
)
</script>

<template>
  <NDrawer v-model:show="visible" :width="880" placement="right">
    <NDrawerContent :title="task?.taskName || '质量任务详情'" closable>
      <div v-if="error" class="qd-caption py-6 text-center">{{ error }}</div>
      <NSpin v-else :show="loading">
        <div v-if="task" class="flex flex-col gap-3">
          <NTabs v-model:value="activeTab" type="line" size="small">
            <NTabPane name="overview" tab="概览">
              <div class="grid grid-cols-3 gap-x-4 gap-y-2 text-[12px]">
                <div>
                  <div class="qd-caption">分类</div>
                  <div>{{ task.catName || '—' }}</div>
                </div>
                <div>
                  <div class="qd-caption">数据源</div>
                  <div>{{ task.datasourceName || '—' }}</div>
                </div>
                <div>
                  <div class="qd-caption">对象 / 规则</div>
                  <div class="qd-num">{{ task.taskObjNum ?? 0 }} / {{ task.taskEvaluateNum ?? rules.length }}</div>
                </div>
                <div>
                  <div class="qd-caption">调度</div>
                  <div>{{ task.cycle ? describeCron(String(task.cycle)) : '仅手动执行' }}</div>
                </div>
                <div>
                  <div class="qd-caption">负责人</div>
                  <div>{{ task.contact || task.contactNumber || '未指定' }}</div>
                </div>
                <div>
                  <div class="qd-caption">最近执行</div>
                  <div>{{ formatRelativeTime(task.lastExecuteTime) }}</div>
                </div>
              </div>

              <div class="mt-3">
                <div class="mb-1 text-[13px] font-semibold">校验规则（{{ rules.length }}）</div>
                <div v-if="!rules.length" class="qd-caption">该任务还没有规则</div>
                <NDataTable
                  v-else
                  size="small"
                  :max-height="280"
                  :data="rules"
                  :columns="[
                    { title: '字段', key: 'evaColumn', width: 160, render: (r) => r.evaColumn || '—' },
                    { title: '规则', key: 'ruleName', minWidth: 160, render: (r) => r.ruleName || r.ruleCode || '—' },
                    {
                      title: '规则码',
                      key: 'ruleCode',
                      width: 200,
                      render: (r) => h('span', { class: 'qd-mono text-[11px]' }, String(r.ruleCode || '')),
                    },
                    { title: '告警级别', key: 'warningLevel', width: 100, render: (r) => String(r.warningLevel ?? '—') },
                  ]"
                />
              </div>
            </NTabPane>

            <NTabPane name="logs" :tab="`执行记录（${logs.length}）`">
              <NSpin :show="logsLoading">
                <div v-if="!logs.length" class="qd-caption py-10 text-center">该任务还没有执行记录</div>
                <NDataTable
                  v-else
                  :columns="logColumns"
                  :data="logs"
                  size="small"
                  :max-height="'calc(100vh - 320px)'"
                  :scroll-x="760"
                  :row-key="(row: DppQualityLog) => String(row.id)"
                />
              </NSpin>
            </NTabPane>
          </NTabs>
        </div>
      </NSpin>
    </NDrawerContent>
  </NDrawer>
</template>
