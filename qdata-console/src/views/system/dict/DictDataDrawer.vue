<script setup lang="ts">
import { computed, h, reactive, ref, watch } from 'vue'
import {
  NButton,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NForm,
  NFormItem,
  NInput,
  NInputNumber,
  NModal,
  NPopconfirm,
  NSelect,
  NSpace,
  useMessage,
  type DataTableColumns,
  type FormInst,
  type FormRules,
  type SelectOption,
} from 'naive-ui'
import { PhPlus, PhMagnifyingGlass, PhPencilSimple, PhTrash } from '@phosphor-icons/vue'
import { useTable } from '@/composables/useTable'
import { useAuthStore } from '@/stores/auth'
import { useDictStore } from '@/stores/dict'
import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'
import type { SysDictData } from '@/api/system/dict'
import { listDictData } from '@/api/system/dict'
import StatusTag from '@/components/StatusTag.vue'
import EmptyState from '@/components/EmptyState.vue'

const props = defineProps<{
  show: boolean
  dictType: string
  dictName: string
}>()

const emit = defineEmits<{ 'update:show': [value: boolean] }>()

const message = useMessage()
const auth = useAuthStore()
const dict = useDictStore()

const filters = reactive({ dictLabel: '', status: null as string | null })
const { rows, loading, errorText, pagination, search, fetch } = useTable<SysDictData>(
  (query) => listDictData({ ...query, dictType: props.dictType } as Parameters<typeof listDictData>[0]),
  filters,
  { immediate: false },
)

const statusOptions = computed<SelectOption[]>(() =>
  (dict.cache.get('sys_normal_disable') || []).map((item) => ({
    label: item.dictLabel || '',
    value: item.dictValue || '',
  })),
)

const rowKey = (row: SysDictData) => row.dictCode as number

const columns = computed<DataTableColumns<SysDictData>>(() => [
  {
    title: '标签',
    key: 'dictLabel',
    minWidth: 140,
    render: (row) => h('span', { class: 'font-medium' }, row.dictLabel || '—'),
  },
  {
    title: '键值',
    key: 'dictValue',
    width: 120,
    render: (row) => h('span', { class: 'qd-mono' }, row.dictValue || '—'),
  },
  {
    title: '排序',
    key: 'dictSort',
    width: 80,
    render: (row) => h('span', { class: 'qd-num' }, String(row.dictSort ?? 0)),
  },
  {
    title: '状态',
    key: 'status',
    width: 96,
    render: (row) =>
      h(StatusTag, {
        label: dict.label('sys_normal_disable', row.status),
        tone: row.status === '0' ? 'success' : 'default',
      }),
  },
  {
    title: '操作',
    key: '__actions',
    width: 140,
    render: (row) => {
      const actions = []
      if (auth.hasPermi('system:dict:edit')) {
        actions.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openEdit(row) },
            { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) },
          ),
        )
      }
      if (auth.hasPermi('system:dict:remove')) {
        actions.push(
          h(
            NPopconfirm,
            { onPositiveClick: () => remove(row), positiveText: '删除', negativeText: '取消' },
            {
              trigger: () =>
                h(
                  NButton,
                  { size: 'tiny', quaternary: true, type: 'error' },
                  { default: () => '删除', icon: () => h(PhTrash, { size: 14 }) },
                ),
              default: () => `确认删除字典项「${row.dictLabel}」？`,
            },
          ),
        )
      }
      return h('div', { class: 'flex items-center gap-1' }, actions)
    },
  },
])

// ---------- inline editor ----------
const editor = reactive({ show: false, isEdit: false, saving: false })
const formRef = ref<FormInst | null>(null)
const model = reactive<SysDictData>({ dictLabel: '', dictValue: '', dictSort: 0, status: '0' })

const rules: FormRules = {
  dictLabel: [{ required: true, message: '请输入标签', trigger: ['blur', 'input'] }],
  dictValue: [{ required: true, message: '请输入键值', trigger: ['blur', 'input'] }],
}

function openCreate() {
  editor.isEdit = false
  Object.assign(model, { dictCode: undefined, dictLabel: '', dictValue: '', dictSort: rows.value.length, status: '0' })
  editor.show = true
}

function openEdit(row: SysDictData) {
  editor.isEdit = true
  Object.assign(model, row)
  editor.show = true
}

async function submit() {
  try {
    await formRef.value?.validate()
  } catch {
    return
  }
  editor.saving = true
  try {
    const payload: SysDictData = { ...model, dictType: props.dictType }
    if (editor.isEdit) {
      await request.put<AjaxResult>('/system/dict/data', payload)
    } else {
      await request.post<AjaxResult>('/system/dict/data', payload)
    }
    message.success(editor.isEdit ? '已保存' : '已新增')
    editor.show = false
    // Invalidate the global dict cache so every page picks up the change
    dict.clear()
    await dict.load('sys_normal_disable')
    fetch()
  } catch {
    /* toast handled by the request layer */
  } finally {
    editor.saving = false
  }
}

async function remove(row: SysDictData) {
  try {
    await request.delete<AjaxResult>(`/system/dict/data/${row.dictCode}`)
    message.success('已删除')
    dict.clear()
    fetch()
  } catch {
    /* toast handled by the request layer */
  }
}

watch(
  () => [props.show, props.dictType] as const,
  async ([visible]) => {
    if (!visible) return
    await dict.load('sys_normal_disable')
    search()
  },
)
</script>

<template>
  <NDrawer :show="show" :width="620" placement="right" @update:show="(v: boolean) => emit('update:show', v)">
    <NDrawerContent :title="`字典数据 · ${dictName}`" closable>
      <div class="flex flex-col gap-3">
        <div class="flex flex-wrap items-end gap-2">
          <div class="flex flex-col gap-1">
            <label class="qd-caption" for="d-label">标签</label>
            <NInput id="d-label" v-model:value="filters.dictLabel" placeholder="标签" clearable class="w-[150px]" @keydown.enter="search" />
          </div>
          <div class="flex flex-col gap-1">
            <label class="qd-caption" for="d-status">状态</label>
            <NSelect id="d-status" v-model:value="filters.status" :options="statusOptions" placeholder="全部" clearable class="w-[120px]" />
          </div>
          <NButton type="primary" secondary @click="search">
            <template #icon><PhMagnifyingGlass :size="15" /></template>
            查询
          </NButton>
          <NButton v-if="auth.hasPermi('system:dict:add')" type="primary" class="ml-auto" @click="openCreate">
            <template #icon><PhPlus :size="15" /></template>
            新增字典项
          </NButton>
        </div>

        <div
          v-if="errorText"
          class="rounded-md px-3 py-2 text-[13px]"
          :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
        >
          {{ errorText }}
        </div>

        <NDataTable
          remote
          size="small"
          :columns="columns"
          :data="rows"
          :loading="loading"
          :pagination="pagination"
          :row-key="rowKey"
          :scroll-x="600"
        >
          <template #empty>
            <EmptyState title="该字典下还没有数据" description="新增第一个字典项后，页面的下拉与标签会立即生效。" />
          </template>
        </NDataTable>
      </div>
    </NDrawerContent>
  </NDrawer>

  <NModal v-model:show="editor.show" preset="card" :title="editor.isEdit ? '编辑字典项' : '新增字典项'" class="w-[460px]" :bordered="false">
    <NForm ref="formRef" :model="model" :rules="rules" label-placement="top">
      <div class="grid grid-cols-2 gap-x-4">
        <NFormItem label="标签" path="dictLabel" class="col-span-2">
          <NInput v-model:value="model.dictLabel" placeholder="展示给用户的文案" />
        </NFormItem>
        <NFormItem label="键值" path="dictValue">
          <NInput v-model:value="model.dictValue" placeholder="存储到数据库的值，如 0" />
        </NFormItem>
        <NFormItem label="排序">
          <NInputNumber v-model:value="model.dictSort" :min="0" class="w-full" />
        </NFormItem>
        <NFormItem label="状态" class="col-span-2">
          <NSelect v-model:value="model.status" :options="statusOptions" />
        </NFormItem>
      </div>
    </NForm>
    <template #footer>
      <NSpace justify="end">
        <NButton @click="editor.show = false">取消</NButton>
        <NButton type="primary" :loading="editor.saving" @click="submit">保存</NButton>
      </NSpace>
    </template>
  </NModal>
</template>
