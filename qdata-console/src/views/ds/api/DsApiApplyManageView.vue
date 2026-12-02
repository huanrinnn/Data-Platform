<script setup lang="ts">
import { computed, h, onMounted, reactive } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NDatePicker,
  NDrawer,
  NDrawerContent,
  NInput,
  NSelect,
  NSpace,
  NTag,
  useMessage,
  type DataTableColumns,
} from 'naive-ui'
import { PhArrowsClockwise } from '@phosphor-icons/vue'
import { useRouter } from 'vue-router'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useTable } from '@/composables/useTable'
import { formatDateTime } from '@/utils/format'
import { approveDsApiApply, listDsApiApplies, type DsApiApplyItem } from '@/api/ds/apply'

/**
 * 数据服务 · 开通审批（管理员）
 *
 * 普通用户在服务目录提交申请，这里通过/拒绝；
 * 通过时自动授权申请人名下的应用（后端 grantApiToUserApps）。
 */
const message = useMessage()
const router = useRouter()

const filters = reactive({ status: null as string | null, applyBy: '' })
const statusOptions = [
  { label: '待审批', value: '0' },
  { label: '已通过', value: '2' },
  { label: '已拒绝', value: '3' },
  { label: '已撤回', value: '4' },
]

const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<DsApiApplyItem>(
  (query) =>
    listDsApiApplies({
      ...(query as Record<string, unknown>),
      status: filters.status || undefined,
      applyBy: filters.applyBy || undefined,
    }) as unknown as Promise<{ rows?: DsApiApplyItem[]; total?: number }>,
  filters,
)

const statusText = (status?: string) =>
  status === '0' ? '待审批' : status === '2' ? '已通过' : status === '3' ? '已拒绝' : status === '4' ? '已撤回' : '—'
const statusTone = (status?: string) =>
  status === '0' ? 'warning' : status === '2' ? 'success' : status === '3' ? 'error' : 'default'

const review = reactive({
  show: false,
  saving: false,
  approved: true,
  row: null as DsApiApplyItem | null,
  reason: '',
  start: '',
  end: '',
})

function openReview(row: DsApiApplyItem, approved: boolean) {
  review.row = row
  review.approved = approved
  review.reason = ''
  review.start = row.validStartTime?.slice(0, 10) || ''
  review.end = row.validEndTime?.slice(0, 10) || ''
  review.show = true
}

async function submitReview() {
  if (!review.row?.id) return
  if (!review.approved && !review.reason.trim()) return message.warning('拒绝时请填写原因')
  review.saving = true
  try {
    const res = await approveDsApiApply(review.row.id, {
      approved: review.approved,
      approvalReason: review.reason || undefined,
      validStartTime: review.start || undefined,
      validEndTime: review.end || undefined,
    })
    const authorized = res.data?.authorizedApps ?? 0
    message.success(
      review.approved
        ? `已通过${authorized ? `，自动授权了 ${authorized} 个应用` : '（申请人暂无应用，需手工授权）'}`
        : '已拒绝',
    )
    review.show = false
    fetch()
  } catch (error) {
    message.error((error as Error)?.message || '审批失败')
  } finally {
    review.saving = false
  }
}

const columns = computed<DataTableColumns<DsApiApplyItem>>(() => [
  {
    title: '服务',
    key: 'apiName',
    minWidth: 220,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium' }, row.apiName || `#${row.apiId}`),
        h('span', { class: 'qd-mono text-[11px]' }, row.apiUrl || ''),
      ]),
  },
  { title: '申请人', key: 'applyBy', width: 120, render: (row) => row.applyBy || '—' },
  {
    title: '申请时间',
    key: 'applyTime',
    width: 168,
    render: (row) => formatDateTime(row.applyTime || row.createTime),
  },
  { title: '用途', key: 'applyReason', minWidth: 240, ellipsis: { tooltip: true }, render: (row) => row.applyReason || '—' },
  {
    title: '状态',
    key: 'status',
    width: 100,
    render: (row) => h(NTag, { size: 'small', bordered: false, type: statusTone(row.status) }, { default: () => statusText(row.status) }),
  },
  {
    title: '审批',
    key: 'approvalReason',
    minWidth: 180,
    render: (row) =>
      row.approvalReason || (row.approverBy ? `${row.approverBy} 于 ${formatDateTime(row.approvalTime)} 处理` : '—'),
  },
  {
    title: '操作',
    key: '__actions',
    width: 150,
    fixed: 'right',
    render: (row) =>
      row.status === '0'
        ? h('div', { class: 'flex items-center gap-1' }, [
            h(NButton, { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openReview(row, true) }, { default: () => '通过' }),
            h(NButton, { size: 'tiny', quaternary: true, type: 'error', onClick: () => openReview(row, false) }, { default: () => '拒绝' }),
          ])
        : '—',
  },
])

onMounted(fetch)
</script>

<template>
  <div class="qd-page">
    <PageHeader title="开通审批" description="普通用户提交的服务开通申请；通过后自动授权申请人名下的应用。" :count="pagination.itemCount">
      <template #actions>
        <NSpace :size="8">
          <NButton quaternary @click="router.push('/ds/api')">返回服务目录</NButton>
          <NButton :loading="loading" @click="fetch">
            <template #icon><PhArrowsClockwise :size="15" /></template>
            刷新
          </NButton>
        </NSpace>
      </template>
    </PageHeader>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <span class="qd-caption">状态</span>
          <NSelect v-model:value="filters.status" :options="statusOptions" placeholder="全部" clearable class="w-[140px]" />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="apply-by">申请人</label>
          <NInput id="apply-by" v-model:value="filters.applyBy" placeholder="按申请人搜索" clearable class="w-[180px]" @keydown.enter="search" />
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
        :row-key="(row: DsApiApplyItem) => row.id as number"
        :scroll-x="1120"
        :max-height="'calc(100vh - 340px)'"
        size="small"
      >
        <template #empty>
          <EmptyState title="还没有开通申请" description="普通用户在服务目录提交申请后，这里会出现待审批记录。" />
        </template>
      </NDataTable>
    </NCard>

    <NDrawer v-model:show="review.show" :width="520" placement="right">
      <NDrawerContent :title="review.approved ? '通过申请' : '拒绝申请'" closable>
        <div class="flex flex-col gap-3 text-[13px]">
          <div class="rounded-md px-3 py-2" :style="{ background: 'var(--qd-bg-sunken)' }">
            {{ review.row?.apiName }} · 申请人 {{ review.row?.applyBy }}
          </div>
          <div>
            <div class="qd-caption mb-1">用途</div>
            <div>{{ review.row?.applyReason || '—' }}</div>
          </div>
          <div>
            <div class="qd-caption mb-1">{{ review.approved ? '审批意见（可选）' : '拒绝原因（必填）' }}</div>
            <NInput v-model:value="review.reason" type="textarea" :rows="3" placeholder="说明原因，申请人能看到" />
          </div>
          <div v-if="review.approved" class="grid grid-cols-2 gap-3">
            <div>
              <div class="qd-caption mb-1">授权开始日期（可选）</div>
              <NDatePicker v-model:formatted-value="review.start" value-format="yyyy-MM-dd" type="date" clearable class="w-full" />
            </div>
            <div>
              <div class="qd-caption mb-1">授权结束日期（可选）</div>
              <NDatePicker v-model:formatted-value="review.end" value-format="yyyy-MM-dd" type="date" clearable class="w-full" />
            </div>
          </div>
          <div class="qd-caption">通过后会自动给申请人名下的应用新增 API 授权关系；申请人没有应用时需手工处理。</div>
        </div>
        <template #footer>
          <div class="flex justify-end gap-2">
            <NButton @click="review.show = false">取消</NButton>
            <NButton :type="review.approved ? 'primary' : 'error'" :loading="review.saving" @click="submitReview">
              {{ review.approved ? '确认通过' : '确认拒绝' }}
            </NButton>
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
