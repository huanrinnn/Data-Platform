<script setup lang="ts">
import { computed, h, onMounted, reactive, ref, watch } from 'vue'
import { NButton, NCard, NDataTable, NDrawer, NDrawerContent, NSelect, NSpace, NSpin, NTag, NText, useMessage, type DataTableColumns } from 'naive-ui'
import { PhArrowsClockwise, PhListDashes } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useTable } from '@/composables/useTable'
import { listMcInstance, listMcInstanceLog, listMcTask, type McInstanceItem, type McInstanceLogItem, type McTaskItem } from '@/api/mc/task'
import { formatDateTime } from '@/utils/format'
import { useProjectStore } from '@/stores/project'

/**
 * 采集实例（数据治理）
 *
 * 每次采集跑完产生一条实例：采了多少、成功/失败多少、增删改多少、耗时多久。
 * 点「日志」可看这次采集的明细输出。
 */
const message = useMessage()
const project = useProjectStore()

const filters = reactive({ taskId: null as number | null, status: null as string | null })
const tasks = ref<McTaskItem[]>([])
const statusOptions = [
  { label: '成功', value: '9' },
  { label: '失败', value: '2' },
  { label: '运行中', value: '1' },
]

const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<McInstanceItem>(
  (query) =>
    listMcInstance({
      ...(query as Parameters<typeof listMcInstance>[0]),
      projectId: project.currentId ?? undefined,
      projectCode: project.currentCode || undefined,
    }) as never,
  filters,
)
watch(
  () => project.currentId,
  () => {
    void loadTasks()
    fetch()
  },
)

const logDrawer = reactive({ show: false, loading: false, title: '' })
const logs = ref<McInstanceLogItem[]>([])

async function openLogs(row: McInstanceItem) {
  logDrawer.show = true
  logDrawer.loading = true
  logDrawer.title = `采集实例 #${row.id} 日志`
  logs.value = []
  try {
    const res = await listMcInstanceLog({ pageNum: 1, pageSize: 200, taskId: row.taskId })
    logs.value = res.data?.rows || []
  } catch {
    message.warning('日志加载失败')
  } finally {
    logDrawer.loading = false
  }
}

/** 后端实例状态：9 成功 / 2 失败 / 1 运行中 */
const statusTag = (status?: string) => {
  if (status === '9') return { text: '成功', type: 'success' as const }
  if (status === '2') return { text: '失败', type: 'error' as const }
  if (status === '1') return { text: '运行中', type: 'warning' as const }
  return { text: '未知', type: 'default' as const }
}

const columns = computed<DataTableColumns<McInstanceItem>>(() => [
  { title: '实例 ID', key: 'id', width: 100, render: (row) => h('span', { class: 'qd-num' }, `#${row.id}`) },
  {
    title: '采集任务',
    key: 'taskId',
    width: 180,
    render: (row) => tasks.value.find((t) => t.id === row.taskId)?.name || `#${row.taskId ?? '—'}`,
  },
  { title: '来源系统', key: 'sourceSystemName', width: 150, render: (row) => row.sourceSystemName || '—' },
  {
    title: '状态',
    key: 'status',
    width: 100,
    render: (row) => {
      const info = statusTag(row.status)
      return h(NTag, { size: 'small', bordered: false, type: info.type }, { default: () => info.text })
    },
  },
  {
    title: '表数（总/成功/失败）',
    key: 'totalCount',
    width: 170,
    render: (row) =>
      h('span', { class: 'qd-num' }, `${row.totalCount ?? 0} / ${row.successCount ?? 0} / ${row.failCount ?? 0}`),
  },
  {
    title: '增 / 改 / 删',
    key: 'addCount',
    width: 140,
    render: (row) => h('span', { class: 'qd-num' }, `${row.addCount ?? 0} / ${row.updateCount ?? 0} / ${row.delCount ?? 0}`),
  },
  {
    title: '开始时间',
    key: 'startTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.startTime)),
  },
  {
    title: '耗时',
    key: 'duration',
    width: 100,
    render: (row) => h('span', { class: 'qd-num' }, row.duration != null ? `${row.duration}s` : '—'),
  },
  {
    title: '操作',
    key: '__actions',
    width: 110,
    fixed: 'right',
    render: (row) =>
      h(
        NButton,
        { size: 'tiny', quaternary: true, onClick: () => openLogs(row) },
        { default: () => '日志', icon: () => h(PhListDashes, { size: 14 }) },
      ),
  },
])

async function loadTasks() {
  await listMcTask({
    pageNum: 1,
    pageSize: 100,
    projectId: project.currentId ?? undefined,
    projectCode: project.currentCode || undefined,
  })
    .then((res) => (tasks.value = res.data?.rows || []))
    .catch(() => undefined)
}

onMounted(async () => {
  await loadTasks()
  if (project.currentId) await fetch()
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="采集实例"
      description="每次采集产生一条实例记录：采集了多少表、成功失败、增删改和耗时。失败时点「日志」看原因。"
      :count="pagination.itemCount"
    >
      <template #actions>
        <NButton secondary :loading="loading" @click="fetch">
          <template #icon><PhArrowsClockwise :size="16" /></template>
          刷新
        </NButton>
      </template>
    </PageHeader>

    <div
      v-if="errorText"
      class="rounded-md px-3 py-2 text-[13px]"
      :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
    >
      {{ errorText }}
      <NButton text type="primary" size="tiny" class="ml-2" @click="fetch">重试</NButton>
    </div>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <span class="qd-caption">采集任务</span>
          <NSelect
            v-model:value="filters.taskId"
            :options="tasks.map((t) => ({ label: t.name || String(t.id), value: t.id }))"
            clearable
            class="w-[200px]"
          />
        </div>
        <div class="flex flex-col gap-1">
          <span class="qd-caption">状态</span>
          <NSelect v-model:value="filters.status" :options="statusOptions" placeholder="全部" clearable class="w-[150px]" />
        </div>
        <NSpace>
          <NButton type="primary" secondary @click="search">查询</NButton>
          <NButton @click="reset">重置</NButton>
        </NSpace>
      </div>
    </NCard>

    <NCard size="small">
      <NDataTable
        :columns="columns"
        :data="rows"
        :loading="loading"
        :pagination="pagination"
        :row-key="(row: McInstanceItem) => row.id"
        :scroll-x="1260"
        size="small"
      >
        <template #empty>
          <EmptyState title="还没有采集实例" description="去「采集任务」点一次「立即采集」，这里就会出现记录。" />
        </template>
      </NDataTable>
    </NCard>

    <NDrawer v-model:show="logDrawer.show" :width="640" placement="right">
      <NDrawerContent :title="logDrawer.title" closable>
        <NSpin :show="logDrawer.loading">
          <div v-if="logs.length" class="flex flex-col gap-2">
            <div
              v-for="log in logs"
              :key="log.id"
              class="rounded-md p-2 text-[12px]"
              :style="{ background: 'var(--qd-bg-subtle, #f7f8fa)' }"
            >
              <div class="qd-caption mb-1">{{ formatDateTime(log.createTime) }}</div>
              <pre class="whitespace-pre-wrap break-all font-mono">{{ log.logContent }}</pre>
            </div>
          </div>
          <EmptyState v-else title="没有日志" description="这次采集没有输出日志，或日志已被清理。" />
        </NSpin>
      </NDrawerContent>
    </NDrawer>

    <NText depth="3" class="block text-[12px]">
      提示：实例只保留采集结果统计；表结构变化（新增/变更字段）在「元数据台账」里看。
    </NText>
  </div>
</template>
