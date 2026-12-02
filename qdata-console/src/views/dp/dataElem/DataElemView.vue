<script setup lang="ts">
import { computed, h, onMounted, reactive, ref, watch } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NForm,
  NFormItem,
  NInput,
  NSelect,
  NSpace,
  NTag,
  useDialog,
  useMessage,
  type DataTableColumns,
} from 'naive-ui'
import { PhArrowsClockwise, PhPencilSimple, PhPlus, PhTrash } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import StatusTag from '@/components/StatusTag.vue'
import EmptyState from '@/components/EmptyState.vue'
import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'
import { dataElemCatApi } from '@/api/att/cat'
import { useCategoryOptions } from '@/composables/useCategoryOptions'
import CatManagerDrawer from '@/components/cat/CatManagerDrawer.vue'

/**
 * 标准数据元（/dp/dataElem）
 *
 * 这页是数据资产「字段绑定数据元」和「按数据元生成质量任务」的数据源，
 * 字段以后端 RespVO 为准：code / name / engName / catCode / catName / type /
 * columnType / personCharge / contactNumber / status / description
 */
interface DataElem {
  id?: number
  code?: string
  name?: string
  engName?: string
  catCode?: string
  catName?: string
  type?: string
  columnType?: string
  personCharge?: string
  contactNumber?: string
  status?: string
  description?: string
  [key: string]: unknown
}

const message = useMessage()

/** 标准数据元类目：入口就在本页，保存后立即刷新下拉 */
const elemCats = useCategoryOptions(dataElemCatApi)
const elemCatOptions = elemCats.options
const catDrawer = reactive({ show: false })
const catPerms = { add: 'att:dataElemCat:add', edit: 'att:dataElemCat:edit', remove: 'att:dataElemCat:remove' }
const dialog = useDialog()

const rows = ref<DataElem[]>([])
const loading = ref(false)
const errorText = ref('')
const filters = reactive({ name: '' })

const pageNum = ref(1)
const pageSize = ref(20)

const filtered = computed(() => {
  const kw = filters.name.trim().toLowerCase()
  if (!kw) return rows.value
  return rows.value.filter((r) =>
    [r.name, r.engName, r.code].some((v) => String(v || '').toLowerCase().includes(kw)),
  )
})

const pagination = computed(() => ({
  page: pageNum.value,
  pageSize: pageSize.value,
  itemCount: filtered.value.length,
  showSizePicker: true,
  pageSizes: [10, 20, 50],
  onChange: (p: number) => (pageNum.value = p),
  onUpdatePageSize: (s: number) => {
    pageSize.value = s
    pageNum.value = 1
  },
}))

// 搜索条件变化时回到第一页，避免停留在已不存在的页码
watch(
  () => filters.name,
  () => {
    pageNum.value = 1
  },
)

async function fetch() {
  loading.value = true
  errorText.value = ''
  try {
    const res = await request.get<AjaxResult<{ rows?: DataElem[] }>>('/dp/dataElem/list', {
      pageNum: 1,
      pageSize: 500,
    })
    rows.value = res.data?.rows || []
  } catch (error) {
    rows.value = []
    errorText.value = (error as Error)?.message || '读取数据元失败'
  } finally {
    loading.value = false
  }
}

// ---------- 新建 / 编辑 ----------
const editor = reactive({ show: false, saving: false, id: null as number | null })
const form = reactive({
  name: '',
  engName: '',
  catCode: '',
  type: '1',
  columnType: 'varchar',
  personCharge: '',
  contactNumber: '',
  status: '1',
  description: '',
})

function openEditor(row?: DataElem) {
  editor.id = row?.id ?? null
  form.name = String(row?.name || '')
  form.engName = String(row?.engName || '')
  form.catCode = row?.catCode && row.catCode !== '-1' ? String(row.catCode) : ''
  form.type = String(row?.type || '1')
  form.columnType = String(row?.columnType || 'varchar')
  form.personCharge = String(row?.personCharge || '')
  form.contactNumber = String(row?.contactNumber || '')
  form.status = String(row?.status || '1')
  form.description = String(row?.description || '')
  editor.show = true
}

async function submit() {
  if (!form.name.trim()) return message.warning('请填写数据元名称')
  if (!form.engName.trim()) return message.warning('请填写英文名')
  // 后端 DP_DATA_ELEM.cat_code 是 NOT NULL，不传会直接报 SQL 错误
  if (!form.catCode) return message.warning('请选择数据元类目')
  editor.saving = true
  try {
    const payload = {
      id: editor.id ?? undefined,
      name: form.name.trim(),
      engName: form.engName.trim(),
      catCode: form.catCode,
      type: form.type,
      columnType: form.columnType,
      personCharge: form.personCharge || undefined,
      contactNumber: form.contactNumber || undefined,
      status: form.status,
      description: form.description || undefined,
    }
    if (editor.id) {
      await request.put<AjaxResult>('/dp/dataElem', payload)
      message.success('已保存')
    } else {
      await request.post<AjaxResult>('/dp/dataElem', payload)
      message.success('已创建')
    }
    editor.show = false
    await fetch()
  } catch (error) {
    message.error((error as Error)?.message || '保存失败')
  } finally {
    editor.saving = false
  }
}

function onDelete(row: DataElem) {
  dialog.warning({
    title: '删除数据元',
    content: `确认删除「${row.name}」？已绑定该数据元的资产字段会失去关联。`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      if (!row.id) return
      try {
        await request.delete<AjaxResult>(`/dp/dataElem/${row.id}`)
        message.success('已删除')
        await fetch()
      } catch (error) {
        message.error((error as Error)?.message || '删除失败')
      }
    },
  })
}

const columns = computed<DataTableColumns<DataElem>>(() => [
  {
    title: '数据元',
    key: 'name',
    minWidth: 220,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium' }, row.name || '—'),
        h('span', { class: 'qd-mono text-[11px]', style: 'color: var(--qd-text-tertiary)' }, row.engName || ''),
      ]),
  },
  { title: '编码', key: 'code', width: 150, render: (row) => h('span', { class: 'qd-mono text-[12px]' }, row.code || '—') },
  { title: '类目', key: 'catName', width: 150, render: (row) => elemCats.nameOf(row.catCode as string) },
  { title: '字段类型', key: 'columnType', width: 120, render: (row) => row.columnType || '—' },
  { title: '负责人', key: 'personCharge', width: 110, render: (row) => row.personCharge || '—' },
  {
    title: '状态',
    key: 'status',
    width: 90,
    render: (row) =>
      h(StatusTag, { label: row.status === '1' ? '启用' : '停用', tone: row.status === '1' ? 'success' : 'default' }),
  },
  {
    title: '操作',
    key: '__actions',
    width: 160,
    fixed: 'right',
    render: (row) =>
      h('div', { class: 'flex items-center gap-1' }, [
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => openEditor(row) },
          { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) },
        ),
        h(
          NButton,
          { size: 'tiny', quaternary: true, type: 'error', onClick: () => onDelete(row) },
          { default: () => '删除', icon: () => h(PhTrash, { size: 14 }) },
        ),
      ]),
  },
])

onMounted(() => {
  void elemCats.reload()
  void fetch()
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="标准数据元"
      description="数据元是字段的“标准定义”：资产字段绑定数据元后，可按数据元预设规则自动生成质量任务。"
      :count="filtered.length"
    >
      <template #actions>
        <NSpace :size="8">
          <NButton :loading="loading" @click="fetch">
            <template #icon><PhArrowsClockwise :size="15" /></template>
            刷新
          </NButton>
          <NButton @click="catDrawer.show = true">管理数据元类目</NButton>
          <NButton type="primary" @click="openEditor()">
            <template #icon><PhPlus :size="15" /></template>
            新建数据元
          </NButton>
        </NSpace>
      </template>
    </PageHeader>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="de-name">名称 / 编码</label>
          <NInput id="de-name" v-model:value="filters.name" placeholder="搜索数据元" clearable class="w-[220px]" />
        </div>
        <NButton @click="pageNum = 1">筛选</NButton>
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
        :columns="columns"
        :data="filtered"
        :loading="loading"
        :pagination="pagination"
        :row-key="(row: DataElem) => row.id as number"
        :scroll-x="1100"
        :max-height="'calc(100vh - 330px)'"
        size="small"
      >
        <template #empty>
          <EmptyState title="还没有数据元" description="先建数据元（如手机号、身份证），资产字段才能绑定它并按标准校验。" />
        </template>
      </NDataTable>
    </NCard>

    <NDrawer v-model:show="editor.show" :width="620" placement="right">
      <NDrawerContent :title="editor.id ? '编辑数据元' : '新建数据元'" closable>
        <NForm label-placement="top" size="small">
          <div class="grid grid-cols-2 gap-x-4">
            <NFormItem label="中文名" required>
              <NInput v-model:value="form.name" placeholder="如 手机号" />
            </NFormItem>
            <NFormItem label="英文名" required>
              <NInput v-model:value="form.engName" placeholder="如 mobile" />
            </NFormItem>
            <NFormItem label="数据元类目" required>
              <NSelect
                v-model:value="form.catCode"
                :options="elemCatOptions"
                placeholder="选择类目（决定数据元归属）"
              />
            </NFormItem>
            <NFormItem label="字段类型">
              <NSelect
                v-model:value="form.columnType"
                :options="[
                  { label: 'varchar', value: 'varchar' },
                  { label: 'bigint', value: 'bigint' },
                  { label: 'decimal', value: 'decimal' },
                  { label: 'datetime', value: 'datetime' },
                  { label: 'text', value: 'text' },
                ]"
              />
            </NFormItem>
            <NFormItem label="负责人">
              <NInput v-model:value="form.personCharge" placeholder="可选" />
            </NFormItem>
            <NFormItem label="联系方式">
              <NInput v-model:value="form.contactNumber" placeholder="可选" />
            </NFormItem>
            <NFormItem label="状态">
              <NSelect
                v-model:value="form.status"
                :options="[
                  { label: '启用', value: '1' },
                  { label: '停用', value: '0' },
                ]"
              />
            </NFormItem>
          </div>
          <NFormItem label="描述">
            <NInput v-model:value="form.description" type="textarea" :rows="3" placeholder="这个数据元的业务含义" />
          </NFormItem>
        </NForm>
        <template #footer>
          <NSpace justify="end">
            <NButton @click="editor.show = false">取消</NButton>
            <NButton type="primary" :loading="editor.saving" @click="submit">
              {{ editor.id ? '保存' : '创建' }}
            </NButton>
          </NSpace>
        </template>
      </NDrawerContent>
    </NDrawer>

    <CatManagerDrawer
      v-model:show="catDrawer.show"
      :api="dataElemCatApi"
      :perms="catPerms"
      title="标准数据元类目"
      task-label="数据元"
      @changed="elemCats.reload"
    />
  </div>
</template>
