<script setup lang="ts">
import { computed, h, onMounted } from 'vue'
import type { DataTableColumns, SelectOption } from 'naive-ui'
import CrudPage from '@/components/crud/CrudPage.vue'
import StatusTag from '@/components/StatusTag.vue'
import { useDictStore } from '@/stores/dict'
import { addPost, deletePost, listPost, updatePost, type SysPost } from '@/api/system/post'
import { formatDateTime } from '@/utils/format'
import type { FieldDef, FilterDef } from '@/components/crud/types'

const dict = useDictStore()

const statusOptions = computed<SelectOption[]>(() =>
  (dict.cache.get('sys_normal_disable') || []).map((item) => ({
    label: item.dictLabel || '',
    value: item.dictValue || '',
  })),
)

const filters = computed<FilterDef[]>(() => [
  { key: 'postCode', label: '岗位编码', type: 'input', width: 160 },
  { key: 'postName', label: '岗位名称', type: 'input', width: 160 },
  { key: 'status', label: '状态', type: 'select', options: statusOptions.value, width: 120 },
])

const fields = computed<FieldDef[]>(() => [
  { key: 'postName', label: '岗位名称', type: 'input', required: true, placeholder: '例如：数据开发工程师' },
  { key: 'postCode', label: '岗位编码', type: 'input', required: true, placeholder: '唯一编码，如 data_dev' },
  { key: 'postSort', label: '显示排序', type: 'number', min: 0 },
  { key: 'status', label: '状态', type: 'select', options: statusOptions.value, required: true },
  { key: 'remark', label: '备注', type: 'textarea', span: 2 },
])

const columns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  {
    title: '岗位编码',
    key: 'postCode',
    width: 160,
    render: (row) => h('span', { class: 'qd-mono' }, (row.postCode as string) || '—'),
  },
  {
    title: '岗位名称',
    key: 'postName',
    minWidth: 180,
    render: (row) => h('span', { class: 'font-medium' }, (row.postName as string) || '—'),
  },
  {
    title: '排序',
    key: 'postSort',
    width: 80,
    render: (row) => h('span', { class: 'qd-num' }, String(row.postSort ?? 0)),
  },
  {
    title: '状态',
    key: 'status',
    width: 100,
    render: (row) =>
      h(StatusTag, {
        label: dict.label('sys_normal_disable', row.status as string),
        tone: row.status === '0' ? 'success' : 'default',
      }),
  },
  {
    title: '创建时间',
    key: 'createTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.createTime as string)),
  },
])

function createModel(): Record<string, unknown> {
  return { postName: '', postCode: '', postSort: 0, status: '0', remark: '' }
}

async function save(row: Record<string, unknown>, isEdit: boolean) {
  const payload = row as SysPost
  if (isEdit) await updatePost(payload)
  else await addPost(payload)
}

async function remove(row: Record<string, unknown>) {
  await deletePost(row.postId as number)
}

onMounted(() => dict.load('sys_normal_disable'))
</script>

<template>
  <CrudPage
    title="岗位管理"
    description="岗位是组织内的职务标签，用于用户归类与后续的业务分派；不承载权限。"
    :filters="filters"
    :columns="columns"
    :fetcher="(q) => listPost(q as Parameters<typeof listPost>[0])"
    :row-key="(row) => row.postId as number"
    :perms="{ add: 'system:post:add', edit: 'system:post:edit', remove: 'system:post:remove' }"
    :fields="fields"
    :create-model="createModel"
    :save="save"
    :remove="remove"
    id-key="postId"
    :scroll-x="860"
  />
</template>
