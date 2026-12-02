<script setup lang="ts">
import { computed, h, onMounted } from 'vue'
import { NTag, useMessage } from 'naive-ui'
import type { DataTableColumns } from 'naive-ui'
import CrudPage from '@/components/crud/CrudPage.vue'
import type { FieldDef, FilterDef } from '@/components/crud/types'
import { useDictStore } from '@/stores/dict'
import {
  addSourceSystem,
  deleteSourceSystem,
  listSourceSystem,
  updateSourceSystem,
} from '@/api/att/sourceSystem'
import type { SourceSystemItem } from '@/api/att/sourceSystem'
import { formatDateTime } from '@/utils/format'

/**
 * 来源系统（基础配置 → 来源系统）
 *
 * 资产目录里"这张表来自哪个业务系统"就取这张表；和"数据源"不是一回事：
 * 数据源是物理连接，来源系统是业务口径（业务系统 / 采集层 / 加工层…）。
 *
 * 注意 `type` 在库里是 char(1)，取值来自字典 `sys_source_system_type`（1~6），
 * 不是自由文本 —— 写成 "ERP" 会直接撑爆字段。
 */
const dict = useDictStore()
const message = useMessage()

const typeOptions = computed<Array<{ label: string; value: string }>>(() =>
  (dict.cache.get('sys_source_system_type') || []).map((item) => ({
    label: item.dictLabel || '',
    value: item.dictValue || '',
  })),
)

const typeLabel = (value?: string): string => typeOptions.value.find((item) => item.value === value)?.label || value || '—'

const filters = computed<FilterDef[]>(() => [
  { key: 'name', label: '系统名称', type: 'input', width: 200 },
  { key: 'type', label: '系统类型', type: 'select', options: typeOptions.value, width: 160 },
])

const fields = computed<FieldDef[]>(() => [
  { key: 'name', label: '系统名称', type: 'input', required: true, placeholder: '如：ERP 生产系统', span: 2 },
  { key: 'type', label: '系统类型', type: 'select', options: typeOptions.value, placeholder: '选择系统所处层次' },
  { key: 'sortOrder', label: '排序', type: 'number', min: 0, placeholder: '数字越小越靠前' },
  { key: 'description', label: '系统说明', type: 'textarea', span: 2, placeholder: '这个系统承载哪些业务、数据怎么产生' },
  { key: 'validFlag', label: '启用', type: 'switch' },
])

const columns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  {
    title: '系统名称',
    key: 'name',
    minWidth: 200,
    render: (row) => h('span', { class: 'font-medium' }, (row.name as string) || '—'),
  },
  {
    title: '系统类型',
    key: 'type',
    width: 150,
    render: (row) => typeLabel(row.type as string),
  },
  {
    title: '排序',
    key: 'sortOrder',
    width: 80,
    render: (row) => h('span', { class: 'qd-num' }, String(row.sortOrder ?? 0)),
  },
  {
    title: '负责人',
    key: 'responsiblePersonName',
    width: 120,
    render: (row) => (row.responsiblePersonName as string) || '—',
  },
  {
    title: '联系人',
    key: 'contactPersonName',
    width: 120,
    render: (row) => (row.contactPersonName as string) || '—',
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

function createModel(): Record<string, unknown> {
  return { name: '', type: '1', sortOrder: 0, description: '', validFlag: true }
}

async function save(row: Record<string, unknown>, isEdit: boolean) {
  const payload = row as Partial<SourceSystemItem>
  if (isEdit) await updateSourceSystem(payload)
  else await addSourceSystem(payload)
}

async function remove(row: Record<string, unknown>) {
  // 后端规则：启用中的来源系统不允许删除（att.error.source.system.enabled），先提示停用
  if (row.validFlag) {
    message.warning('启用中的来源系统不能删除，请先在「编辑」里停用')
    return
  }
  await deleteSourceSystem(row.id as number)
}

/** 列表返回 CommonResult 嵌套分页，解一层给 CrudPage */
async function fetchSourceSystems(query: Record<string, unknown>) {
  const res = await listSourceSystem(query as Parameters<typeof listSourceSystem>[0])
  const page = (res.data || {}) as { rows?: SourceSystemItem[]; total?: number }
  return { rows: page.rows || [], total: page.total || 0 }
}

onMounted(() => dict.load('sys_source_system_type'))
</script>

<template>
  <CrudPage
    title="来源系统"
    description="业务口径上的“数据来自哪个系统”，资产目录与数据元的来源都引用这里；和数据源（物理连接）是两件事。"
    :filters="filters"
    :columns="columns"
    :fetcher="fetchSourceSystems"
    :row-key="(row) => row.id as number"
    :perms="{ add: 'att:sourcesystem:add', edit: 'att:sourcesystem:edit', remove: 'att:sourcesystem:remove' }"
    :fields="fields"
    :create-model="createModel"
    :save="save"
    :remove="remove"
    :scroll-x="1220"
  />
</template>
