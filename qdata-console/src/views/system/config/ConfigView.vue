<script setup lang="ts">
import { computed, h } from 'vue'
import { NButton, NTag, type DataTableColumns } from 'naive-ui'
import CrudPage from '@/components/crud/CrudPage.vue'
import { addConfig, listConfig, updateConfig, deleteConfig, refreshConfigCache } from '@/api/system/config-notice'
import type { SysConfig } from '@/api/system/config-notice'
import { formatDateTime } from '@/utils/format'
import { useMessage } from 'naive-ui'
import type { FieldDef, FilterDef } from '@/components/crud/types'

const message = useMessage()

const configTypeOptions = [
  { label: '系统内置', value: 'Y' },
  { label: '自定义', value: 'N' },
]

const filters: FilterDef[] = [
  { key: 'configName', label: '参数名称', type: 'input', width: 180 },
  { key: 'configKey', label: '参数键名', type: 'input', width: 200 },
  { key: 'configType', label: '类型', type: 'select', options: configTypeOptions, width: 130 },
]

const fields: FieldDef[] = [
  { key: 'configName', label: '参数名称', type: 'input', required: true, placeholder: '便于人阅读的名称' },
  {
    key: 'configKey',
    label: '参数键名',
    type: 'input',
    required: true,
    disabledOnEdit: true,
    placeholder: '唯一键，如 sys.account.registerUser',
    help: '键名是代码里读取该参数的依据，创建后不可修改。',
  },
  { key: 'configValue', label: '参数值', type: 'input', required: true, span: 1 },
  { key: 'configType', label: '是否内置', type: 'select', options: configTypeOptions, required: true },
  { key: 'remark', label: '备注', type: 'textarea', span: 2 },
]

const columns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  {
    title: '参数名称',
    key: 'configName',
    minWidth: 180,
    render: (row) => h('span', { class: 'font-medium' }, (row.configName as string) || '—'),
  },
  {
    title: '参数键名',
    key: 'configKey',
    minWidth: 240,
    render: (row) => h('span', { class: 'qd-mono text-[13px]' }, (row.configKey as string) || '—'),
  },
  {
    title: '参数值',
    key: 'configValue',
    minWidth: 160,
    ellipsis: { tooltip: true },
    render: (row) => h('span', { class: 'qd-mono' }, (row.configValue as string) ?? '—'),
  },
  {
    title: '是否内置',
    key: 'configType',
    width: 110,
    render: (row) =>
      h(
        NTag,
        { size: 'small', bordered: false, type: row.configType === 'Y' ? 'info' : 'default' },
        { default: () => (row.configType === 'Y' ? '系统内置' : '自定义') },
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
  return { configName: '', configKey: '', configValue: '', configType: 'N', remark: '' }
}

async function save(row: Record<string, unknown>, isEdit: boolean) {
  const payload = row as SysConfig
  if (isEdit) await updateConfig(payload)
  else await addConfig(payload)
}

async function remove(row: Record<string, unknown>) {
  await deleteConfig(row.configId as number)
}

async function onRefreshCache() {
  await refreshConfigCache()
  message.success('参数缓存已刷新')
}
</script>

<template>
  <CrudPage
    title="参数设置"
    description="平台运行期的可调参数。后端按参数键名读取值，修改后需刷新缓存才会全量生效。"
    :filters="filters"
    :columns="columns"
    :fetcher="(q) => listConfig(q as Parameters<typeof listConfig>[0])"
    :row-key="(row) => row.configId as number"
    :perms="{ add: 'system:config:add', edit: 'system:config:edit', remove: 'system:config:remove' }"
    :fields="fields"
    :create-model="createModel"
    :save="save"
    :remove="remove"
    id-key="configId"
    :scroll-x="960"
  >
    <template #toolbar>
      <NButton v-permi="'system:config:remove'" secondary @click="onRefreshCache">刷新缓存</NButton>
    </template>
  </CrudPage>
</template>
