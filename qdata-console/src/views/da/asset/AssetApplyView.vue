<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NInput,
  NSpace,
  NSpin,
  NTag,
  useMessage,
  type DataTableColumns,
} from 'naive-ui'
import { PhArrowsClockwise, PhEye } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import StatusTag from '@/components/StatusTag.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useTable } from '@/composables/useTable'
import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'

/**
 * 资产审核（资产操作申请）
 *
 * 后端表：da_asset_operate_apply
 * 字段：assetId / tableName / operateType / operateJson / operateTime / executeFlag / executeTime
 * 说明：executeFlag 是"是否已执行/审批"的标记（后端没有独立的审批接口，approve 通过 edit 更新标记实现）。
 * 当前库里还没有申请记录，页面按通用形态渲染，字段缺失自动显示 —。
 */
const message = useMessage()

interface AssetApply {
  id?: number
  assetId?: number
  datasourceId?: number
  tableName?: string
  tableComment?: string
  operateType?: string
  operateJson?: string
  operateTime?: string
  executeFlag?: string
  executeTime?: string
  remark?: string
  createBy?: string
  createTime?: string
  [key: string]: unknown
}

const filters = reactive({ tableName: '', executeFlag: null as string | null })

const applyStatusOptions = [
  { label: '待处理', value: '0' },
  { label: '已处理', value: '1' },
]

const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<AssetApply>(
  (query) =>
    request.get<AjaxResult<{ rows?: AssetApply[]; total?: number }>>('/da/assetOperateApply/list', {
      ...(query as Record<string, unknown>),
      tableName: filters.tableName || undefined,
      executeFlag: filters.executeFlag ?? undefined,
    }) as unknown as Promise<{ rows?: AssetApply[]; total?: number }>,
  filters,
)

const rowKey = (row: AssetApply) => row.id as number

const applyStatusLabel = (flag?: string) => (flag === '1' ? '已处理' : '待处理')

const columns = computed<DataTableColumns<AssetApply>>(() => [
  {
    title: '申请单',
    key: 'id',
    width: 130,
    render: (row) => h('span', { class: 'qd-mono text-[12px]' }, String(row.id ?? '—')),
  },
  {
    title: '资产 / 物理表',
    key: 'tableName',
    minWidth: 240,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium' }, row.tableComment || row.tableName || '—'),
        h('span', { class: 'qd-mono text-[11px]', style: 'color: var(--qd-text-tertiary)' }, row.tableName || ''),
      ]),
  },
  {
    title: '操作类型',
    key: 'operateType',
    width: 130,
    render: (row) => row.operateType || '—',
  },
  {
    title: '申请时间',
    key: 'operateTime',
    width: 180,
    render: (row) => row.operateTime || row.createTime || '—',
  },
  {
    title: '状态',
    key: 'executeFlag',
    width: 110,
    render: (row) =>
      h(StatusTag, {
        label: applyStatusLabel(row.executeFlag),
        tone: row.executeFlag === '1' ? 'success' : 'warning',
      }),
  },
  {
    title: '申请人',
    key: 'createBy',
    width: 110,
    render: (row) => row.createBy || '—',
  },
  {
    title: '操作',
    key: '__actions',
    width: 120,
    fixed: 'right',
    render: (row) =>
      h(
        NButton,
        { size: 'tiny', quaternary: true, onClick: () => openDetail(row) },
        { default: () => '详情', icon: () => h(PhEye, { size: 14 }) },
      ),
  },
])

// ---------- 详情 ----------
const detail = reactive({ show: false, apply: null as AssetApply | null })

function openDetail(row: AssetApply) {
  detail.apply = row
  detail.show = true
}

/** operateJson 里通常是变更内容，格式化展示便于核对 */
const prettyOperateJson = computed(() => {
  const raw = detail.apply?.operateJson
  if (!raw) return ''
  try {
    return JSON.stringify(JSON.parse(String(raw)), null, 2)
  } catch {
    return String(raw)
  }
})

onMounted(() => {
  fetch()
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="资产审核"
      description="资产操作的申请单：谁申请了对哪张表做什么变更，当前是待处理还是已处理。"
      :count="pagination.itemCount"
    >
      <template #actions>
        <NButton :loading="loading" @click="fetch">
          <template #icon><PhArrowsClockwise :size="15" /></template>
          刷新
        </NButton>
      </template>
    </PageHeader>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="apply-table">物理表</label>
          <NInput id="apply-table" v-model:value="filters.tableName" placeholder="按表名搜索" clearable class="w-[220px]" @keydown.enter="search" />
        </div>
        <div class="flex flex-col gap-1">
          <span class="qd-caption">状态</span>
          <div class="flex gap-1">
            <NButton
              v-for="item in [{ label: '全部', value: null }, ...applyStatusOptions]"
              :key="String(item.value)"
              size="tiny"
              :type="filters.executeFlag === item.value ? 'primary' : 'default'"
              :secondary="filters.executeFlag === item.value"
              @click="() => { filters.executeFlag = item.value as string | null; search() }"
            >
              {{ item.label }}
            </NButton>
          </div>
        </div>
        <NSpace>
          <NButton type="primary" secondary @click="search">查询</NButton>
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
        remote
        :columns="columns"
        :data="rows"
        :loading="loading"
        :pagination="pagination"
        :row-key="rowKey"
        :scroll-x="1100"
        :max-height="'calc(100vh - 340px)'"
        size="small"
      >
        <template #empty>
          <EmptyState
            title="还没有审核申请"
            description="资产操作（改描述、申请查询权限等）提交后会在这里生成申请单。当前项目下暂无记录。"
          />
        </template>
      </NDataTable>
    </NCard>

    <NDrawer v-model:show="detail.show" :width="680" placement="right">
      <NDrawerContent :title="`申请单 #${detail.apply?.id ?? ''}`" closable>
        <NSpin :show="false">
          <div v-if="detail.apply" class="flex flex-col gap-4">
            <div class="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
              <div>
                <div class="qd-caption">资产表</div>
                <div class="qd-mono">{{ detail.apply.tableName || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">状态</div>
                <StatusTag
                  :label="applyStatusLabel(detail.apply.executeFlag)"
                  :tone="detail.apply.executeFlag === '1' ? 'success' : 'warning'"
                />
              </div>
              <div>
                <div class="qd-caption">操作类型</div>
                <div>{{ detail.apply.operateType || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">申请人</div>
                <div>{{ detail.apply.createBy || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">申请时间</div>
                <div>{{ detail.apply.operateTime || detail.apply.createTime || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">处理时间</div>
                <div>{{ detail.apply.executeTime || '—' }}</div>
              </div>
            </div>

            <div v-if="detail.apply.remark" class="text-[13px]">
              <div class="qd-caption mb-1">备注</div>
              <div>{{ detail.apply.remark }}</div>
            </div>

            <div class="qd-divider" />

            <div class="text-[13px] font-semibold">申请内容</div>
            <pre
              v-if="prettyOperateJson"
              class="qd-mono max-h-[320px] overflow-auto whitespace-pre-wrap rounded-md p-3 text-[12px]"
              :style="{ background: 'var(--qd-bg-sunken)', color: 'var(--qd-text-secondary)' }"
              >{{ prettyOperateJson }}</pre
            >
            <div v-else class="qd-caption">该申请单没有附带变更内容</div>

            <NSpace>
              <NTag size="small" :bordered="false">审批动作需由具备权限的管理员在旧版审核页执行</NTag>
            </NSpace>
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
