<script setup lang="ts">
import { computed, h, ref, reactive, useSlots } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NForm,
  NFormItem,
  NInput,
  NInputNumber,
  NPopconfirm,
  NRadio,
  NRadioGroup,
  NSelect,
  NSpace,
  NSwitch,
  NTreeSelect,
  useMessage,
  type DataTableColumns,
  type FormInst,
  type FormRules,
  type SelectOption,
  type TreeSelectOption,
} from 'naive-ui'
import { PhMagnifyingGlass, PhPlus, PhDownloadSimple, PhPencilSimple, PhTrash } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useTable } from '@/composables/useTable'
import { useAuthStore } from '@/stores/auth'
import { download } from '@/api/client'
import type { CrudPerms, ExportTarget, FieldDef, FilterDef } from './types'

type Row = Record<string, unknown>

const props = defineProps<{
  title: string
  description?: string
  filters: FilterDef[]
  columns: DataTableColumns<Row>
  fetcher: (query: Record<string, unknown>) => Promise<{ rows?: unknown[]; total?: number }>
  rowKey: (row: Row) => string | number
  perms?: CrudPerms
  fields?: FieldDef[]
  createModel?: () => Row
  loadDetail?: (id: number | string) => Promise<Row>
  idKey?: string
  save?: (row: Row, isEdit: boolean) => Promise<void>
  remove?: (row: Row) => Promise<void>
  exportTarget?: (query: Record<string, unknown>) => ExportTarget
  scrollX?: number
}>()

const slots = useSlots()
const message = useMessage()
const auth = useAuthStore()

const idKey = computed(() => props.idKey || 'id')
const canAdd = computed(() => (!props.perms?.add ? false : auth.hasPermi(props.perms.add)))
const canEdit = computed(() => (!props.perms?.edit ? false : auth.hasPermi(props.perms.edit)))
const canRemove = computed(() => (!props.perms?.remove ? false : auth.hasPermi(props.perms.remove)))
const canExport = computed(() => (!props.perms?.export ? false : auth.hasPermi(props.perms.export)))
const hasRowExtra = computed(() => !!slots['row-extra'])

// ---------- filters ----------
const filterValues = reactive<Record<string, unknown>>({})
for (const filter of props.filters) {
  filterValues[filter.key] = filter.defaultValue ?? null
}

const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<Row>(
  (query) => props.fetcher(query) as Promise<{ rows?: Row[]; total?: number }>,
  filterValues,
)

// ---------- table ----------
const tableColumns = computed<DataTableColumns<Row>>(() => {
  const base = [...props.columns]
  const showActions = canEdit.value || canRemove.value || hasRowExtra.value
  if (showActions) {
    base.push({
      title: '操作',
      key: '__actions',
      width: 150,
      fixed: 'right',
      render: (row: Row) => {
        const children = []
        if (canEdit.value) {
          children.push(
            h(
              NButton,
              { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openEdit(row) },
              { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) },
            ),
          )
        }
        if (slots['row-extra']) {
          children.push(slots['row-extra']({ row }))
        }
        if (canRemove.value && props.remove) {
          children.push(
            h(
              NPopconfirm,
              { onPositiveClick: () => doRemove(row), positiveText: '删除', negativeText: '取消' },
              {
                trigger: () =>
                  h(
                    NButton,
                    { size: 'tiny', quaternary: true, type: 'error' },
                    { default: () => '删除', icon: () => h(PhTrash, { size: 14 }) },
                  ),
                default: () => '确认删除这条记录？该操作不可撤销。',
              },
            ),
          )
        }
        return h('div', { class: 'flex items-center gap-1' }, children)
      },
    })
  }
  return base
})

// ---------- create / edit drawer ----------
const drawer = reactive({ show: false, isEdit: false, saving: false, model: {} as Row })
const formRef = ref<FormInst | null>(null)

const rules = computed<FormRules>(() => {
  const result: FormRules = {}
  for (const field of props.fields || []) {
    if (!field.required) continue
    result[field.key] = [
      {
        required: true,
        message: `请填写${field.label}`,
        trigger: field.type === 'select' || field.type === 'tree-select' ? 'change' : ['blur', 'input'],
      },
    ]
  }
  return result
})

function openCreate() {
  drawer.isEdit = false
  drawer.model = props.createModel ? props.createModel() : {}
  drawer.show = true
}

async function openEdit(row: Row) {
  drawer.isEdit = true
  const id = row[idKey.value] as number | string
  if (props.loadDetail && id !== undefined) {
    drawer.saving = true
    try {
      drawer.model = { ...(await props.loadDetail(id)) }
    } finally {
      drawer.saving = false
    }
  } else {
    drawer.model = { ...row }
  }
  drawer.show = true
}

async function submit() {
  try {
    await formRef.value?.validate()
  } catch {
    return
  }
  if (!props.save) return
  drawer.saving = true
  try {
    await props.save({ ...drawer.model }, drawer.isEdit)
    drawer.show = false
    message.success(drawer.isEdit ? '已保存' : '已创建')
    fetch()
  } catch {
    /* toast handled by the request layer */
  } finally {
    drawer.saving = false
  }
}

async function doRemove(row: Row) {
  if (!props.remove) return
  try {
    await props.remove(row)
    message.success('已删除')
    fetch()
  } catch {
    /* toast handled by the request layer */
  }
}

// ---------- export ----------
const exporting = ref(false)
async function doExport() {
  if (!props.exportTarget) return
  exporting.value = true
  try {
    const target = props.exportTarget({ ...filterValues })
    await download(target.url, target.params ?? filterValues, target.filename, 'post')
  } finally {
    exporting.value = false
  }
}

defineExpose({ refresh: fetch })

function fieldDisabled(field: FieldDef): boolean {
  return field.disabled === true || (drawer.isEdit && field.disabledOnEdit === true)
}
</script>

<template>
  <div class="qd-page">
    <PageHeader :title="title" :description="description" :count="pagination.itemCount">
      <template #actions>
        <slot name="toolbar" />
        <NButton v-if="canExport && exportTarget" secondary :loading="exporting" @click="doExport">
          <template #icon><PhDownloadSimple :size="16" /></template>
          导出
        </NButton>
        <NButton v-if="canAdd && save" type="primary" @click="openCreate">
          <template #icon><PhPlus :size="16" /></template>
          新增
        </NButton>
      </template>
    </PageHeader>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div v-for="filter in filters" :key="filter.key" class="flex flex-col gap-1">
          <label class="qd-caption" :for="`f-${filter.key}`">{{ filter.label }}</label>
          <NInput
            v-if="filter.type === 'input'"
            :id="`f-${filter.key}`"
            v-model:value="filterValues[filter.key] as string"
            :placeholder="filter.placeholder || filter.label"
            clearable
            :style="{ width: `${filter.width || 170}px` }"
            @keydown.enter="search"
          />
          <NSelect
            v-else
            :id="`f-${filter.key}`"
            v-model:value="filterValues[filter.key] as string"
            :options="filter.options"
            :placeholder="filter.placeholder || '全部'"
            clearable
            :style="{ width: `${filter.width || 140}px` }"
          />
        </div>
        <NSpace>
          <NButton type="primary" secondary @click="search">
            <template #icon><PhMagnifyingGlass :size="16" /></template>
            查询
          </NButton>
          <NButton @click="reset">重置</NButton>
        </NSpace>
      </div>
    </NCard>

    <NCard size="small">
      <div
        v-if="errorText"
        class="mb-3 rounded-md px-3 py-2 text-[13px]"
        :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
      >
        {{ errorText }}
        <NButton text type="primary" size="tiny" class="ml-2" @click="fetch">重试</NButton>
      </div>

      <NDataTable
        remote
        :columns="tableColumns"
        :data="rows"
        :loading="loading"
        :pagination="pagination"
        :row-key="rowKey"
        :scroll-x="scrollX || 900"
        :max-height="'calc(100vh - 320px)'"
        size="small"
      >
        <template #empty>
          <EmptyState
            :title="errorText ? '加载失败' : '暂无数据'"
            :description="errorText ? '请检查后端服务是否可用，或稍后重试。' : '调整筛选条件后重试。'"
          >
            <NButton v-if="!errorText && canAdd && save" size="small" type="primary" @click="openCreate">
              <template #icon><PhPlus :size="14" /></template>
              新增
            </NButton>
          </EmptyState>
        </template>
      </NDataTable>
    </NCard>

    <!-- create / edit -->
    <NDrawer v-if="fields && fields.length" v-model:show="drawer.show" :width="480" placement="right">
      <NDrawerContent :title="drawer.isEdit ? '编辑' : '新增'" closable>
        <NForm ref="formRef" :model="drawer.model" :rules="rules" label-placement="top">
          <div class="grid grid-cols-2 gap-x-4">
            <NFormItem
              v-for="field in fields"
              :key="field.key"
              :label="field.label"
              :path="field.key"
              :class="field.span === 2 ? 'col-span-2' : ''"
            >
              <NInput
                v-if="field.type === 'input'"
                v-model:value="drawer.model[field.key] as string"
                :placeholder="field.placeholder || field.label"
                :disabled="fieldDisabled(field)"
              />
              <NInputNumber
                v-else-if="field.type === 'number'"
                v-model:value="drawer.model[field.key] as number"
                :min="field.min"
                :max="field.max"
                :disabled="fieldDisabled(field)"
                class="w-full"
              />
              <NInput
                v-else-if="field.type === 'textarea'"
                v-model:value="drawer.model[field.key] as string"
                type="textarea"
                :rows="4"
                :placeholder="field.placeholder || field.label"
                :disabled="fieldDisabled(field)"
              />
              <NSelect
                v-else-if="field.type === 'select'"
                v-model:value="drawer.model[field.key] as string"
                :options="(field.options as SelectOption[])"
                :placeholder="field.placeholder || '请选择'"
                :disabled="fieldDisabled(field)"
                clearable
              />
              <NRadioGroup
                v-else-if="field.type === 'radio'"
                v-model:value="drawer.model[field.key] as string"
                :disabled="fieldDisabled(field)"
              >
                <NRadio
                  v-for="option in (field.options as SelectOption[])"
                  :key="String(option.value)"
                  :value="option.value as string"
                  :label="String(option.label)"
                />
              </NRadioGroup>
              <NSwitch
                v-else-if="field.type === 'switch'"
                v-model:value="drawer.model[field.key] as boolean"
                :disabled="fieldDisabled(field)"
              />
              <NTreeSelect
                v-else
                v-model:value="drawer.model[field.key] as number"
                :options="(field.options as TreeSelectOption[])"
                :placeholder="field.placeholder || '请选择'"
                :disabled="fieldDisabled(field)"
                clearable
                filterable
                default-expand-all
              />
              <div v-if="field.help" class="qd-caption mt-1">{{ field.help }}</div>
            </NFormItem>
          </div>
        </NForm>

        <template #footer>
          <NSpace justify="end">
            <NButton @click="drawer.show = false">取消</NButton>
            <NButton type="primary" :loading="drawer.saving" @click="submit">保存</NButton>
          </NSpace>
        </template>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
