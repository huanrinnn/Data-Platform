<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue'
import { NButton, NTag, useMessage, type DataTableColumns, type SelectOption } from 'naive-ui'
import CrudPage from '@/components/crud/CrudPage.vue'
import StatusTag from '@/components/StatusTag.vue'
import DictDataDrawer from './DictDataDrawer.vue'
import { useDictStore } from '@/stores/dict'
import {
  addDictType,
  deleteDictType,
  listDictType,
  refreshDictCache,
  updateDictType,
  type SysDictType,
} from '@/api/system/dict'
import { formatDateTime } from '@/utils/format'
import type { FieldDef, FilterDef } from '@/components/crud/types'

const message = useMessage()
const dict = useDictStore()

const statusOptions = computed<SelectOption[]>(() =>
  (dict.cache.get('sys_normal_disable') || []).map((item) => ({
    label: item.dictLabel || '',
    value: item.dictValue || '',
  })),
)

const filters = computed<FilterDef[]>(() => [
  { key: 'dictName', label: '字典名称', type: 'input', width: 170 },
  { key: 'dictType', label: '字典类型', type: 'input', width: 200 },
  { key: 'status', label: '状态', type: 'select', options: statusOptions.value, width: 120 },
])

const fields = computed<FieldDef[]>(() => [
  { key: 'dictName', label: '字典名称', type: 'input', required: true, placeholder: '例如：系统开关' },
  {
    key: 'dictType',
    label: '字典类型',
    type: 'input',
    required: true,
    disabledOnEdit: true,
    placeholder: '唯一编码，如 sys_normal_disable',
    help: '页面通过该编码读取字典项，创建后不可修改。',
  },
  { key: 'status', label: '状态', type: 'select', options: statusOptions.value, required: true },
  { key: 'remark', label: '备注', type: 'textarea', span: 2 },
])

const columns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  {
    title: '字典名称',
    key: 'dictName',
    minWidth: 170,
    render: (row) => h('span', { class: 'font-medium' }, (row.dictName as string) || '—'),
  },
  {
    title: '字典类型',
    key: 'dictType',
    minWidth: 220,
    render: (row) =>
      h(
        NTag,
        { size: 'small', bordered: false, type: 'info', class: 'qd-mono' },
        { default: () => (row.dictType as string) || '—' },
      ),
  },
  {
    title: '状态',
    key: 'status',
    width: 96,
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

const dataDrawer = reactive({ show: false, dictType: '', dictName: '' })

function openData(row: Record<string, unknown>) {
  dataDrawer.dictType = (row.dictType as string) || ''
  dataDrawer.dictName = (row.dictName as string) || ''
  dataDrawer.show = true
}

function createModel(): Record<string, unknown> {
  return { dictName: '', dictType: '', status: '0', remark: '' }
}

async function save(row: Record<string, unknown>, isEdit: boolean) {
  const payload = row as SysDictType
  if (isEdit) await updateDictType(payload)
  else await addDictType(payload)
  dict.clear()
}

async function remove(row: Record<string, unknown>) {
  await deleteDictType(row.dictId as number)
  dict.clear()
}

async function onRefreshCache() {
  await refreshDictCache()
  dict.clear()
  await dict.load('sys_normal_disable')
  message.success('字典缓存已刷新')
}

onMounted(() => dict.load('sys_normal_disable'))
</script>

<template>
  <div>
    <CrudPage
      title="字典管理"
      description="全站枚举的唯一来源。页面的状态下拉、标签文案都按这里的字典项渲染，不硬编码中文。"
      :filters="filters"
      :columns="columns"
      :fetcher="(q) => listDictType(q as Parameters<typeof listDictType>[0])"
      :row-key="(row) => row.dictId as number"
      :perms="{ add: 'system:dict:add', edit: 'system:dict:edit', remove: 'system:dict:remove' }"
      :fields="fields"
      :create-model="createModel"
      :save="save"
      :remove="remove"
      id-key="dictId"
      :scroll-x="900"
    >
      <template #toolbar>
        <NButton v-permi="'system:dict:remove'" secondary @click="onRefreshCache">刷新缓存</NButton>
      </template>
      <template #row-extra="{ row }">
        <NButton size="tiny" quaternary @click="openData(row as Record<string, unknown>)">字典数据</NButton>
      </template>
    </CrudPage>

    <DictDataDrawer v-model:show="dataDrawer.show" :dict-type="dataDrawer.dictType" :dict-name="dataDrawer.dictName" />
  </div>
</template>
