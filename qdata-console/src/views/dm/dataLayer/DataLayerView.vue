<script setup lang="ts">
import { computed, h, onMounted } from 'vue'
import { NTag } from 'naive-ui'
import type { DataTableColumns } from 'naive-ui'
import CrudPage from '@/components/crud/CrudPage.vue'
import type { FieldDef, FilterDef } from '@/components/crud/types'
import { addDataLayer, deleteDataLayer, listDataLayer, updateDataLayer } from '@/api/dm/modeling'
import { useAuthStore } from '@/stores/auth'
import { useDictStore } from '@/stores/dict'
import type { DataLayer } from '@/api/dm/modeling'
import { formatDateTime } from '@/utils/format'

/**
 * 数仓分层（数据建模 → 分类设置）
 *
 * ODS / DWD / DWS / ADS 这类**技术属性**，不是业务分类：
 * 它回答"这张表处于加工的哪一层"，模型与资产各标一个，用于血缘追踪和技术排查。
 */
/** 后端返回 CommonResult 嵌套分页（data.{rows,total}），解一层给 CrudPage */
async function fetchPage(query: Record<string, unknown>) {
  const res = await listDataLayer(query as Parameters<typeof listDataLayer>[0])
  const page = (res.data || {}) as { rows?: DataLayer[]; total?: number }
  return { rows: page.rows || [], total: page.total || 0 }
}
const dict = useDictStore()
const auth = useAuthStore()

/** 分类来自字典 dm_data_layer_category：1 贴源层 / 2 公共层 / 3 应用层 */
const categoryOptions = computed<Array<{ label: string; value: string }>>(() =>
  (dict.cache.get('dm_data_layer_category') || []).map((item) => ({
    label: item.dictLabel || '',
    value: item.dictValue || '',
  })),
)
const categoryLabel = (value?: string): string => categoryOptions.value.find((item) => item.value === value)?.label || value || '—'

const filters: FilterDef[] = [{ key: 'name', label: '分层名称', type: 'input', width: 200 }]

const fields: FieldDef[] = [
  { key: 'name', label: '分层名称', type: 'input', required: true, placeholder: '如：DWD 明细层', span: 2 },
  { key: 'engName', label: '英文名', type: 'input', required: true, placeholder: '如 dwd' },
  { key: 'category', label: '分类', type: 'select', options: categoryOptions.value, required: true },
  { key: 'description', label: '说明', type: 'textarea', span: 2, placeholder: '这一层的加工深度与使用场景' },
  { key: 'validFlag', label: '启用', type: 'switch' },
]

const columns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  {
    title: '分层',
    key: 'name',
    minWidth: 200,
    render: (row) => h('span', { class: 'font-medium' }, (row.name as string) || '—'),
  },
  {
    title: '英文名',
    key: 'engName',
    width: 140,
    render: (row) => h('span', { class: 'qd-mono text-[13px]' }, (row.engName as string) || '—'),
  },
  {
    title: '分类',
    key: 'category',
    width: 140,
    render: (row) => categoryLabel(row.category as string),
  },
  {
    title: '说明',
    key: 'description',
    minWidth: 240,
    ellipsis: { tooltip: true },
    render: (row) => (row.description as string) || '—',
  },
  {
    title: '状态',
    key: 'validFlag',
    width: 90,
    render: (row) =>
      h(
        NTag,
        { size: 'small', bordered: false, type: row.validFlag ? 'success' : 'default' },
        { default: () => (row.validFlag ? '启用' : '停用') },
      ),
  },
  {
    title: '创建时间',
    key: 'createTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.createTime as string)),
  },
])

/** owner_user_id 是后端必填：默认当前登录用户 */
function withOwner<T extends Record<string, unknown>>(row: T) {
  return { ...row, ownerUserId: (row.ownerUserId as number) ?? auth.userId ?? 1 }
}

function createModel(): Record<string, unknown> {
  return { name: '', engName: '', category: '', description: '', validFlag: true }
}

async function save(row: Record<string, unknown>, isEdit: boolean) {
  const payload = withOwner(row) as Partial<DataLayer>
  if (isEdit) await updateDataLayer(payload)
  else await addDataLayer(payload)
}

onMounted(() => dict.load('dm_data_layer_category'))

async function remove(row: Record<string, unknown>) {
  await deleteDataLayer(row.id as number)
}
</script>

<template>
  <CrudPage
    title="数仓分层"
    description="ODS / DWD / DWS / ADS 这类技术分层，是模型与资产的属性（不是业务分类），用于血缘追踪与排查。"
    :filters="filters"
    :columns="columns"
    :fetcher="fetchPage"
    :row-key="(row) => row.id as number"
    :perms="{ add: 'dm:dataLayer:add', edit: 'dm:dataLayer:edit', remove: 'dm:dataLayer:remove' }"
    :fields="fields"
    :create-model="createModel"
    :save="save"
    :remove="remove"
    :scroll-x="1080"
  />
</template>
