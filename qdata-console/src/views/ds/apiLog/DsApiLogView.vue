<script setup lang="ts">
import { computed, h, onMounted, reactive } from 'vue'
import { NButton, NCard, NDataTable, NDrawer, NDrawerContent, NInput, NSelect, NSpace, NSpin, useMessage, type DataTableColumns } from 'naive-ui'
import { PhArrowsClockwise, PhEye, PhMagnifyingGlass } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import StatusTag from '@/components/StatusTag.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useTable } from '@/composables/useTable'
import { useRouter } from 'vue-router'
import { formatDateTime } from '@/utils/format'
import { getDsApiLog, listDsApiLogs, type DsApiLogItem } from '@/api/ds/log'

/**
 * 数据服务 · 调用日志
 *
 * 只做运维排查需要的字段：谁、从哪、调了哪个 API、耗时、成功失败、错误信息。
 * 请求参数和返回详情放抽屉里，避免表格过宽。
 */
const message = useMessage()
const router = useRouter()
const filters = reactive({ apiName: '', status: null as string | null })
const statusOptions = [
  { label: '成功', value: '1' },
  { label: '失败', value: '0' },
]

const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<DsApiLogItem>(
  (query) =>
    listDsApiLogs({
      ...(query as Record<string, unknown>),
      apiName: filters.apiName || undefined,
      status: filters.status || undefined,
    }) as unknown as Promise<{ rows?: DsApiLogItem[]; total?: number }>,
  filters,
)

const detail = reactive({ show: false, loading: false, row: null as DsApiLogItem | null })
const pretty = (text?: string) => {
  if (!text) return '—'
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

async function openDetail(row: DsApiLogItem) {
  detail.show = true
  detail.row = row
  detail.loading = true
  try {
    const res = await getDsApiLog(row.id as number)
    detail.row = res.data || row
  } catch (error) {
    message.error((error as Error)?.message || '读取日志详情失败')
  } finally {
    detail.loading = false
  }
}

const columns = computed<DataTableColumns<DsApiLogItem>>(() => [
  {
    title: 'API',
    key: 'apiName',
    minWidth: 220,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium' }, row.apiName || '—'),
        h('span', { class: 'qd-mono text-[11px]' }, row.callerUrl || ''),
      ]),
  },
  {
    title: '结果',
    key: 'status',
    width: 90,
    render: (row) =>
      h(StatusTag, { label: row.status === 1 ? '成功' : '失败', tone: row.status === 1 ? 'success' : 'error' }),
  },
  {
    title: '调用方',
    key: 'callerBy',
    width: 150,
    render: (row) => row.callerBy || row.callerId || '—',
  },
  { title: 'IP', key: 'callerIp', width: 130, render: (row) => row.callerIp || '—' },
  {
    title: '耗时',
    key: 'callerTime',
    width: 100,
    render: (row) => h('span', { class: 'qd-num' }, row.callerTime != null ? `${row.callerTime} ms` : '—'),
  },
  {
    title: '数据量',
    key: 'callerSize',
    width: 90,
    render: (row) => h('span', { class: 'qd-num' }, String(row.callerSize ?? '—')),
  },
  {
    title: '调用时间',
    key: 'callerStartDate',
    width: 168,
    render: (row) => formatDateTime(row.callerStartDate || row.createTime),
  },
  {
    title: '操作',
    key: '__actions',
    width: 80,
    fixed: 'right',
    render: (row) => h(NButton, { size: 'tiny', quaternary: true, type: 'primary', onClick: () => void openDetail(row) }, { default: () => '详情' }),
  },
])

onMounted(fetch)
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="调用日志"
      description="API 的每次调用都会留痕：调用方、IP、耗时、成功失败与错误信息，便于定位问题和评估使用情况。"
      :count="pagination.itemCount"
    >
      <template #actions>
        <NButton quaternary @click="router.push('/ds/api')">返回服务目录</NButton>
        <NButton :loading="loading" @click="fetch">
          <template #icon><PhArrowsClockwise :size="15" /></template>
          刷新
        </NButton>
      </template>
    </PageHeader>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="log-api">API 名称</label>
          <NInput id="log-api" v-model:value="filters.apiName" placeholder="按 API 名称搜索" clearable class="w-[220px]" @keydown.enter="search">
            <template #prefix><PhMagnifyingGlass :size="14" /></template>
          </NInput>
        </div>
        <div class="flex flex-col gap-1">
          <span class="qd-caption">结果</span>
          <NSelect v-model:value="filters.status" :options="statusOptions" placeholder="全部" clearable class="w-[130px]" />
        </div>
        <NSpace>
          <NButton type="primary" secondary @click="search">查询</NButton>
          <NButton @click="reset">重置</NButton>
        </NSpace>
      </div>
    </NCard>

    <div v-if="errorText" class="rounded-md px-3 py-2 text-[13px]" :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }">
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
        :row-key="(row: DsApiLogItem) => row.id as number"
        :scroll-x="1120"
        :max-height="'calc(100vh - 340px)'"
        size="small"
      >
        <template #empty>
          <EmptyState title="还没有调用记录" description="API 发布后，外部应用通过网关调用时这里会出现日志。" />
        </template>
      </NDataTable>
    </NCard>

    <NDrawer v-model:show="detail.show" :width="720" placement="right">
      <NDrawerContent :title="detail.row?.apiName || '调用详情'" closable>
        <NSpin :show="detail.loading">
          <div v-if="detail.row" class="flex flex-col gap-4 text-[13px]">
            <div class="grid grid-cols-3 gap-x-4 gap-y-3 text-[12px]">
              <div>
                <div class="qd-caption">结果</div>
                <StatusTag :label="detail.row.status === 1 ? '成功' : '失败'" :tone="detail.row.status === 1 ? 'success' : 'error'" />
              </div>
              <div>
                <div class="qd-caption">调用方</div>
                <div>{{ detail.row.callerBy || detail.row.callerId || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">IP</div>
                <div class="qd-mono">{{ detail.row.callerIp || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">调用时间</div>
                <div class="qd-num">{{ formatDateTime(detail.row.callerStartDate || detail.row.createTime) }}</div>
              </div>
              <div>
                <div class="qd-caption">耗时</div>
                <div class="qd-num">{{ detail.row.callerTime != null ? `${detail.row.callerTime} ms` : '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">数据量</div>
                <div class="qd-num">{{ detail.row.callerSize ?? '—' }}</div>
              </div>
            </div>

            <div>
              <div class="qd-caption mb-1">调用地址</div>
              <div class="qd-mono break-all rounded-md px-3 py-2 text-[12px]" :style="{ background: 'var(--qd-bg-sunken)' }">
                {{ detail.row.callerUrl || '—' }}
              </div>
            </div>

            <div>
              <div class="qd-caption mb-1">请求参数</div>
              <pre class="qd-mono max-h-[220px] overflow-auto rounded-md p-3 text-[12px]" :style="{ background: 'var(--qd-bg-sunken)' }">{{ pretty(detail.row.callerParams) }}</pre>
            </div>

            <div>
              <div class="qd-caption mb-1">结果 / 错误信息</div>
              <div class="rounded-md px-3 py-2 text-[12px]" :style="{ background: detail.row.status === 1 ? 'var(--qd-bg-sunken)' : 'var(--qd-danger-bg)', color: detail.row.status === 1 ? 'var(--qd-text-secondary)' : 'var(--qd-danger)' }">
                {{ detail.row.msg || (detail.row.status === 1 ? '调用成功' : '调用失败') }}
              </div>
            </div>
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
