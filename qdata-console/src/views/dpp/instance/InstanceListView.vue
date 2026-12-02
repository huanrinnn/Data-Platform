<script setup lang="ts">
import { computed, h, onMounted, reactive, ref, watch } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NInput,
  NSelect,
  NSpace,
  NSpin,
  NTabPane,
  NTabs,
  NTag,
  useMessage,
  type DataTableColumns,
  type SelectOption,
} from 'naive-ui'
import { PhMagnifyingGlass, PhArrowsClockwise, PhEye, PhFileText } from '@phosphor-icons/vue'
import { useRoute } from 'vue-router'
import PageHeader from '@/components/PageHeader.vue'
import StatusTag from '@/components/StatusTag.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useTable } from '@/composables/useTable'
import { useProjectStore } from '@/stores/project'
import {
  EXECUTION_STATUS,
  executionStatusLabel,
  executionStatusTone,
} from '@/api/dpp/task'
import {
  getNodeInstance,
  getTaskInstance,
  getTaskInstanceLog,
  listTaskInstance,
  type DppEtlNodeInstance,
  type DppEtlTaskInstance,
  type DppEtlTaskInstanceQuery,
} from '@/api/dpp/instance'
import { getTaskGraph } from '@/api/dpp/sync'
import { parseDirtyRecords, parseLogSummary } from './dirty-records'
import { formatDateTime } from '@/utils/format'

/**
 * 任务实例（集成与开发共用）。
 *
 * 实测结论：后端 `taskType` 过滤条件在 mapper 里并不存在（1/2/3/4 四种取值都返回同样的
 * 16 条，不带该参数是 40 条），因此旧壳"集成实例 / 开发实例"两个页面拿到的是同一份数据。
 * 新壳合并为一页「任务实例」，用状态与名称筛选，避免两个入口给出相同结果。
 */
const message = useMessage()
const project = useProjectStore()
const route = useRoute()

const filters = reactive({
  name: (route.query.taskName as string) || '',
  status: null as string | null,
})

const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<DppEtlTaskInstance>(
  (q) =>
    listTaskInstance({
      ...(q as DppEtlTaskInstanceQuery),
      projectCode: project.currentCode || undefined,
    }) as unknown as Promise<{ rows?: DppEtlTaskInstance[]; total?: number }>,
  filters,
)

const rowKey = (row: DppEtlTaskInstance) => row.id as number

const statusOptions: SelectOption[] = Object.entries(EXECUTION_STATUS).map(([value, meta]) => ({
  label: meta.label,
  value,
}))

/** 耗时：均有开始/结束时才算，单位秒 */
function duration(row: DppEtlTaskInstance): string {
  if (!row.startTime || !row.endTime) return '—'
  const start = new Date(row.startTime.replace(/-/g, '/')).getTime()
  const end = new Date(row.endTime.replace(/-/g, '/')).getTime()
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return '—'
  const seconds = Math.round((end - start) / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  return `${minutes}m ${seconds % 60}s`
}

// ---------- 详情 / 日志 ----------
const detail = reactive({
  show: false,
  loading: false,
  logLoading: false,
  tab: 'log' as 'log' | 'nodes',
  instance: null as DppEtlTaskInstance | null,
  log: '',
  nodes: [] as DppEtlNodeInstance[],
  /** 从 DataX 日志里解析出的脏数据明细 */
  dirty: [] as Array<{ exception: string; fields: string }>,
  /** 日志里的执行摘要（读出/失败/耗时） */
  summary: {} as { readTotal?: number; failedTotal?: number; duration?: string },
})

/** 源字段顺序（用于把脏数据里的 index 还原成列名） */
const sourceColumns = ref<string[]>([])

async function openDetail(row: DppEtlTaskInstance) {
  detail.show = true
  detail.tab = 'log'
  detail.loading = true
  detail.instance = null
  detail.log = ''
  detail.nodes = []
  detail.dirty = []
  detail.summary = {}
  sourceColumns.value = []
  try {
    const res = await getTaskInstance(row.id as number)
    detail.instance = res.data || row
  } finally {
    detail.loading = false
  }
  // 取任务编排里的源字段顺序，用于把脏数据 index 还原成列名
  if (row.taskId) {
    try {
      const graph = await getTaskGraph(row.taskId)
      const reader = (graph.data?.taskDefinitionList || []).find(
        (node) => String(node.componentType) === '1',
      )
      const fields = ((reader?.taskParams as Record<string, unknown>)?.tableFields || []) as Array<
        Record<string, unknown>
      >
      sourceColumns.value = fields.map((f) => String(f.columnName || ''))
    } catch {
      sourceColumns.value = []
    }
  }
  loadLog(row.id as number)
}

async function loadLog(id: number) {
  detail.logLoading = true
  try {
    const res = await getTaskInstanceLog(id)
    detail.log = res.data?.log || ''
    detail.dirty = parseDirtyRecords(detail.log, sourceColumns.value)
    detail.summary = parseLogSummary(detail.log)
    const brief = res.data?.nodeInstanceList || []
    // 日志接口的节点列表只带回 id/name/nodeCode/status，逐条补齐全量信息
    detail.nodes = await enrichNodes(brief)
  } catch {
    detail.log = ''
    detail.dirty = []
    detail.nodes = []
  } finally {
    detail.logLoading = false
  }
}

/** 逐条拉节点实例详情（节点很少，通常 2~5 个） */
async function enrichNodes(brief: DppEtlNodeInstance[]): Promise<DppEtlNodeInstance[]> {
  if (!brief.length) return brief
  return Promise.all(
    brief.map(async (node) => {
      if (!node.id) return node
      try {
        const res = await getNodeInstance(node.id)
        // 日志接口给的 name 更可靠，其余字段以详情为准
        return { ...node, ...(res.data || {}), name: res.data?.name || node.name }
      } catch {
        return node
      }
    }),
  )
}

/**
 * 节点组件类型 → 中文角色。
 * 单条详情接口不返回 componentType，所以再用节点名兜底推断读写方向。
 */
function nodeRole(node: DppEtlNodeInstance): string {
  const type = String(node.componentType ?? '')
  if (type === '1') return '读取'
  if (type === '91') return '写入'
  const name = String(node.name || '')
  if (/输入|读取|reader/i.test(name)) return '读取'
  if (/输出|写入|writer/i.test(name)) return '写入'
  return node.nodeType || '节点'
}

/** 节点耗时 */
function nodeDuration(node: DppEtlNodeInstance): string {
  if (!node.startTime || !node.endTime) return '—'
  const start = new Date(String(node.startTime).replace(/-/g, '/')).getTime()
  const end = new Date(String(node.endTime).replace(/-/g, '/')).getTime()
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return '—'
  const seconds = Math.round((end - start) / 1000)
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

const columns = computed<DataTableColumns<DppEtlTaskInstance>>(() => [
  {
    title: '实例名称',
    key: 'name',
    minWidth: 190,
    fixed: 'left',
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium', style: 'color: var(--qd-text-primary)' }, row.name || '—'),
        row.taskCode
          ? h('span', { class: 'qd-mono text-[11px]', style: 'color: var(--qd-text-tertiary)' }, row.taskCode)
          : null,
      ]),
  },
  {
    title: '版本',
    key: 'taskVersion',
    width: 80,
    render: (row) => h('span', { class: 'qd-num' }, `v${row.taskVersion ?? 1}`),
  },
  {
    title: '状态',
    key: 'status',
    width: 110,
    render: (row) =>
      h(StatusTag, { label: executionStatusLabel(row.status), tone: executionStatusTone(row.status) }),
  },
  {
    title: '开始时间',
    key: 'startTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.startTime)),
  },
  {
    title: '结束时间',
    key: 'endTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.endTime)),
  },
  {
    title: '耗时',
    key: 'duration',
    width: 100,
    render: (row) => h('span', { class: 'qd-num' }, duration(row)),
  },
  {
    title: '运行次数',
    key: 'runTimes',
    width: 100,
    render: (row) => h('span', { class: 'qd-num' }, String(row.runTimes ?? 1)),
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
    width: 170,
    fixed: 'right',
    render: (row) =>
      h('div', { class: 'flex items-center gap-1' }, [
        h(
          NButton,
          { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openDetail(row) },
          { default: () => '详情', icon: () => h(PhEye, { size: 14 }) },
        ),
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => openDetail(row) },
          { default: () => '日志', icon: () => h(PhFileText, { size: 14 }) },
        ),
      ]),
  },
])

watch(
  () => project.currentId,
  () => fetch(),
)

onMounted(() => {
  // 支持从任务列表带 taskName 跳进来
  if (filters.name) search()
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="任务实例"
      description="每一次任务执行（含手动触发与调度触发）都会产生一条实例。可查看执行日志与各节点耗时。"
      :count="pagination.itemCount"
    >
      <template #actions>
        <NButton secondary :loading="loading" @click="fetch">
          <template #icon><PhArrowsClockwise :size="16" /></template>
          刷新
        </NButton>
      </template>
    </PageHeader>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="i-name">实例名称</label>
          <NInput id="i-name" v-model:value="filters.name" placeholder="实例 / 任务名称" clearable class="w-[210px]" @keydown.enter="search" />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="i-status">执行状态</label>
          <NSelect id="i-status" v-model:value="filters.status" :options="statusOptions" placeholder="全部" clearable class="w-[150px]" />
        </div>
        <NSpace>
          <NButton type="primary" secondary @click="search">
            <template #icon><PhMagnifyingGlass :size="16" /></template>
            查询
          </NButton>
          <NButton @click="reset">重置</NButton>
        </NSpace>
        <span class="qd-caption ml-auto">实例按项目隔离，切换顶栏项目可查看其他项目的执行记录</span>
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
        remote
        :columns="columns"
        :data="rows"
        :loading="loading"
        :pagination="pagination"
        :row-key="rowKey"
        :scroll-x="1360"
        :max-height="'calc(100vh - 320px)'"
        size="small"
      >
        <template #empty>
          <EmptyState title="还没有执行记录" description="在任务列表点「立即执行」，或等调度触发后即可看到实例。" />
        </template>
      </NDataTable>
    </NCard>

    <NDrawer v-model:show="detail.show" :width="720" placement="right">
      <NDrawerContent :title="detail.instance?.name || '实例详情'" closable>
        <NSpin :show="detail.loading">
          <div class="flex flex-col gap-4">
            <div class="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
              <div>
                <div class="qd-caption">任务编码</div>
                <div class="qd-mono">{{ detail.instance?.taskCode || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">执行状态</div>
                <StatusTag
                  :label="executionStatusLabel(detail.instance?.status)"
                  :tone="executionStatusTone(detail.instance?.status)"
                />
              </div>
              <div>
                <div class="qd-caption">开始时间</div>
                <div class="qd-num text-[12px]">{{ formatDateTime(detail.instance?.startTime) }}</div>
              </div>
              <div>
                <div class="qd-caption">结束时间</div>
                <div class="qd-num text-[12px]">{{ formatDateTime(detail.instance?.endTime) }}</div>
              </div>
              <div>
                <div class="qd-caption">运行次数 / 最大重试</div>
                <div class="qd-num">
                  {{ detail.instance?.runTimes ?? 1 }} / {{ detail.instance?.maxTryTimes ?? 0 }}
                </div>
              </div>
              <div>
                <div class="qd-caption">负责人</div>
                <div>{{ detail.instance?.personChargeName || '—' }}</div>
              </div>
            </div>

            <div class="qd-divider" />

            <!-- 执行摘要：把日志末尾的统计数字提到显眼处 -->
            <div
              v-if="detail.summary.readTotal !== undefined || detail.summary.duration"
              class="flex flex-wrap items-center gap-4 rounded-md px-3 py-2 text-[12px]"
              :style="{ background: 'var(--qd-bg-sunken)', color: 'var(--qd-text-secondary)' }"
            >
              <span>
                读出记录 <span class="qd-num font-medium">{{ detail.summary.readTotal ?? '—' }}</span> 条
              </span>
              <span>
                写入失败
                <span
                  class="qd-num font-medium"
                  :style="{ color: detail.summary.failedTotal ? 'var(--qd-danger)' : 'var(--qd-success)' }"
                >
                  {{ detail.summary.failedTotal ?? 0 }}
                </span>
                条
              </span>
              <span>
                耗时 <span class="qd-num">{{ detail.summary.duration || '—' }}</span>
              </span>
            </div>

            <!-- 脏数据明细：DataX 记录级失败，任务可能仍显示成功 -->
            <section v-if="detail.dirty.length" class="flex flex-col gap-2">
              <div class="flex items-center gap-2">
                <span class="text-[13px] font-semibold" :style="{ color: 'var(--qd-danger)' }">
                  失败明细（{{ detail.dirty.length }} 条）
                </span>
                <span class="qd-caption">DataX 记录级错误，任务整体可能仍为成功</span>
              </div>
              <div
                v-for="(item, index) in detail.dirty"
                :key="index"
                class="rounded-md border px-3 py-2 text-[12px]"
                :style="{ borderColor: 'var(--qd-danger-bg)', background: 'var(--qd-danger-bg)' }"
              >
                <div class="font-medium" :style="{ color: 'var(--qd-danger)' }">{{ item.exception }}</div>
                <div v-if="item.fields" class="qd-mono mt-1 break-all" :style="{ color: 'var(--qd-text-secondary)' }">
                  {{ item.fields }}
                </div>
              </div>
              <p class="qd-caption">
                常见原因：源数据存在空值而目标列是 NOT NULL，或类型/长度不匹配。可清洗源数据，或调整目标表结构。
              </p>
            </section>

            <div v-if="detail.dirty.length" class="qd-divider" />

            <NTabs v-model:value="detail.tab" type="line" animated>
              <NTabPane name="log" tab="执行日志">
                <NSpin :show="detail.logLoading">
                  <pre
                    v-if="detail.log"
                    class="qd-mono max-h-[420px] overflow-auto whitespace-pre-wrap rounded-md p-3 text-[12px] leading-relaxed"
                    :style="{ background: 'var(--qd-bg-sunken)', color: 'var(--qd-text-secondary)' }"
                    >{{ detail.log }}</pre
                  >
                  <EmptyState
                    v-else
                    compact
                    title="没有日志内容"
                    description="实例尚未运行、日志已清理，或调度器未回传日志。"
                  />
                </NSpin>
              </NTabPane>

              <NTabPane name="nodes" :tab="`节点（${detail.nodes.length}）`">
                <div v-if="!detail.nodes.length">
                  <EmptyState compact title="没有节点执行明细" description="该实例可能尚未进入节点执行阶段。" />
                </div>
                <div v-else class="flex flex-col gap-2">
                  <div
                    v-for="node in detail.nodes"
                    :key="String(node.id)"
                    class="rounded-md border px-3 py-2 text-[13px]"
                    :style="{ borderColor: 'var(--qd-border)' }"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex min-w-0 items-center gap-2">
                        <NTag size="tiny" :bordered="false" :type="nodeRole(node) === '读取' ? 'info' : 'success'">
                          {{ nodeRole(node) }}
                        </NTag>
                        <span class="truncate font-medium">{{ node.name || `节点 ${node.id}` }}</span>
                      </div>
                      <StatusTag :label="executionStatusLabel(node.status)" :tone="executionStatusTone(node.status)" />
                    </div>
                    <div class="mt-1 grid grid-cols-2 gap-x-3 text-[12px]" :style="{ color: 'var(--qd-text-secondary)' }">
                      <div>
                        开始：<span class="qd-num">{{ formatDateTime(node.startTime) }}</span>
                      </div>
                      <div>
                        结束：<span class="qd-num">{{ formatDateTime(node.endTime) }}</span>
                      </div>
                      <div>
                        耗时：<span class="qd-num">{{ nodeDuration(node) }}</span>
                      </div>
                      <div>
                        执行器：<span class="qd-mono">{{ node.nodeType || '—' }}</span>
                        <span v-if="node.retryTimes" class="ml-2">重试 {{ node.retryTimes }} 次</span>
                      </div>
                    </div>
                  </div>
                </div>
              </NTabPane>
            </NTabs>
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
