<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue'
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

/**
 * 规则管理（基础配置 → 规则管理）
 *
 * 一个组件覆盖两个页面：
 *   kind='clean' → 清洗规则 /att/cleanRule     （数据加工页的"清洗配方"从这里取）
 *   kind='audit' → 稽查规则 /att/auditRule     （质量任务按数据元生成规则时从这里取）
 *
 * 两页字段不同：
 *   清洗：name/code/type/level/useCase/example/strategyKey/description
 *   稽查：name/code/qualityDim/type/level/description
 */
const props = defineProps<{ kind: 'clean' | 'audit' }>()

const isClean = computed(() => props.kind === 'clean')
const baseUrl = computed(() => (isClean.value ? '/att/cleanRule' : '/att/auditRule'))
const title = computed(() => (isClean.value ? '清洗规则' : '稽查规则'))
const desc = computed(() =>
  isClean.value
    ? '清洗规则是数据加工页“清洗配方”的规则源；新增规则后，加工页下拉立即可用。'
    : '稽查规则是质量任务的规则源；资产字段绑定数据元后，可按数据元预设的稽查规则生成质量任务。',
)

const message = useMessage()
const dialog = useDialog()

interface RuleRow {
  id?: number
  name?: string
  code?: string
  type?: string
  level?: string
  qualityDim?: string
  useCase?: string
  example?: string
  strategyKey?: string
  description?: string
  validFlag?: boolean
  [key: string]: unknown
}

const rows = ref<RuleRow[]>([])
const loading = ref(false)
const errorText = ref('')
const keyword = ref('')

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return rows.value
  return rows.value.filter((r) =>
    [r.name, r.code, r.qualityDim].some((v) => String(v || '').toLowerCase().includes(kw)),
  )
})

async function fetch() {
  loading.value = true
  errorText.value = ''
  try {
    const res = await request.get<AjaxResult<{ rows?: RuleRow[] }>>(`${baseUrl.value}/list`, {
      pageNum: 1,
      pageSize: 500,
    })
    rows.value = res.data?.rows || []
  } catch (error) {
    rows.value = []
    errorText.value = (error as Error)?.message || '读取规则失败'
  } finally {
    loading.value = false
  }
}

// ---------- 新建 / 编辑 ----------
const editor = reactive({ show: false, saving: false, id: null as number | null })
const form = reactive({
  name: '',
  code: '',
  type: '0',
  level: '1',
  qualityDim: '1',
  useCase: '',
  example: '',
  strategyKey: '',
  description: '',
  /** 清洗规则专有：作用域 / 适用类型 / 参数定义 / SQL 模板 */
  scope: 'field',
  dataTypes: '',
  paramSchema: '[]',
  sqlTemplate: '',
})

function openEditor(row?: RuleRow) {
  editor.id = row?.id ?? null
  form.name = String(row?.name || '')
  form.code = String(row?.code || '')
  form.type = String(row?.type || '0')
  form.level = String(row?.level || '1')
  form.qualityDim = String(row?.qualityDim || '1')
  form.useCase = String(row?.useCase || '')
  form.example = String(row?.example || '')
  form.strategyKey = String(row?.strategyKey || '')
  form.description = String(row?.description || '')
  form.scope = String(row?.scope || 'field')
  form.dataTypes = String(row?.dataTypes || '')
  form.paramSchema = String(row?.paramSchema || '[]')
  form.sqlTemplate = String(row?.sqlTemplate || '')
  editor.show = true
}

async function submit() {
  if (!form.name.trim()) return message.warning('请填写规则名称')
  if (!form.code.trim()) return message.warning('请填写规则编码')
  editor.saving = true
  try {
    const common = {
      id: editor.id ?? undefined,
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      type: form.type,
      level: form.level,
      description: form.description || undefined,
    }
    const payload = isClean.value
      ? {
          ...common,
          useCase: form.useCase || undefined,
          example: form.example || undefined,
          strategyKey: form.strategyKey || undefined,
          scope: form.scope,
          dataTypes: form.dataTypes || undefined,
          paramSchema: form.paramSchema || '[]',
          sqlTemplate: form.sqlTemplate || undefined,
        }
      : { ...common, qualityDim: form.qualityDim, useCase: form.useCase || undefined, example: form.example || undefined }
    if (editor.id) {
      await request.put<AjaxResult>(baseUrl.value, payload)
      message.success('已保存')
    } else {
      await request.post<AjaxResult>(baseUrl.value, payload)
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

function onDelete(row: RuleRow) {
  dialog.warning({
    title: `删除${title.value}`,
    content: `确认删除「${row.name}」？已引用该规则的任务/配方需要重新配置。`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      if (!row.id) return
      try {
        await request.delete<AjaxResult>(`${baseUrl.value}/${row.id}`)
        message.success('已删除')
        await fetch()
      } catch (error) {
        message.error((error as Error)?.message || '删除失败')
      }
    },
  })
}

const typeOptions = computed(() =>
  isClean.value
    ? [
        { label: '字段级', value: '0' },
        { label: '行级', value: '1' },
      ]
    : [
        { label: '完整性', value: '1' },
        { label: '唯一性', value: '2' },
        { label: '有效性', value: '3' },
        { label: '一致性', value: '4' },
        { label: '自定义', value: '5' },
      ],
)

const columns = computed<DataTableColumns<RuleRow>>(() => {
  const base: DataTableColumns<RuleRow> = [
    {
      title: '规则名称',
      key: 'name',
      minWidth: 200,
      render: (row) =>
        h('div', { class: 'flex flex-col leading-tight' }, [
          h('span', { class: 'font-medium' }, row.name || '—'),
          h('span', { class: 'qd-mono text-[11px]', style: 'color: var(--qd-text-tertiary)' }, row.code || ''),
        ]),
    },
    {
      title: '编码',
      key: 'code',
      width: 200,
      render: (row) => h('span', { class: 'qd-mono text-[12px]' }, row.code || '—'),
    },
  ]
  if (!isClean.value) {
    base.push({
      title: '质量维度',
      key: 'qualityDim',
      width: 110,
      render: (row) => {
        const map: Record<string, string> = { '1': '完整性', '2': '唯一性', '3': '有效性', '4': '一致性', '5': '自定义' }
        return map[String(row.qualityDim || '')] || '—'
      },
    })
  }
  base.push(
    { title: '说明', key: 'description', minWidth: 220, render: (row) => row.description || '—' },
    {
      title: '状态',
      key: 'validFlag',
      width: 90,
      render: (row) =>
        h(StatusTag, {
          label: row.validFlag === false ? '停用' : '启用',
          tone: row.validFlag === false ? 'default' : 'success',
        }),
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
  )
  return base
})

onMounted(() => {
  void fetch()
})
</script>

<template>
  <div class="qd-page">
    <PageHeader :title="title" :description="desc" :count="filtered.length">
      <template #actions>
        <NSpace :size="8">
          <NButton :loading="loading" @click="fetch">
            <template #icon><PhArrowsClockwise :size="15" /></template>
            刷新
          </NButton>
          <NButton type="primary" @click="openEditor()">
            <template #icon><PhPlus :size="15" /></template>
            新建规则
          </NButton>
        </NSpace>
      </template>
    </PageHeader>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="r-kw">名称 / 编码</label>
          <NInput id="r-kw" v-model:value="keyword" placeholder="搜索规则" clearable class="w-[240px]" />
        </div>
        <NTag size="small" :bordered="false">共 {{ filtered.length }} 条</NTag>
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
        :pagination="{ pageSize: 20 }"
        :row-key="(row: RuleRow) => row.id as number"
        :scroll-x="1100"
        :max-height="'calc(100vh - 330px)'"
        size="small"
      >
        <template #empty>
          <EmptyState :title="`还没有${title}`" description="新建规则后，数据加工页（清洗配方）/ 质量任务（稽查规则）即可引用。" />
        </template>
      </NDataTable>
    </NCard>

    <NDrawer v-model:show="editor.show" :width="620" placement="right">
      <NDrawerContent :title="editor.id ? `编辑${title}` : `新建${title}`" closable>
        <NForm label-placement="top" size="small">
          <div class="grid grid-cols-2 gap-x-4">
            <NFormItem label="规则名称" required>
              <NInput v-model:value="form.name" placeholder="如 去首尾空格" />
            </NFormItem>
            <NFormItem label="规则编码" required>
              <NInput v-model:value="form.code" placeholder="如 TRIM_SPACE" />
            </NFormItem>
            <NFormItem label="类型">
              <NSelect v-model:value="form.type" :options="typeOptions" />
            </NFormItem>
            <NFormItem label="级别">
              <NSelect
                v-model:value="form.level"
                :options="[
                  { label: '高', value: '1' },
                  { label: '中', value: '2' },
                  { label: '低', value: '3' },
                ]"
              />
            </NFormItem>
            <NFormItem v-if="!isClean" label="质量维度">
              <NSelect v-model:value="form.qualityDim" :options="typeOptions" />
            </NFormItem>
            <NFormItem v-if="isClean" label="策略标识">
              <NInput v-model:value="form.strategyKey" placeholder="如 TRIM_SPACE" />
            </NFormItem>
          </div>
          <NFormItem label="使用场景">
            <NInput v-model:value="form.useCase" placeholder="如：手机号、身份证等文本字段的格式统一" />
          </NFormItem>
          <NFormItem label="示例">
            <NInput v-model:value="form.example" placeholder="如：' 138 0013 8000 ' → '13800138000'" />
          </NFormItem>
          <template v-if="isClean">
            <div class="grid grid-cols-2 gap-x-4">
              <NFormItem label="作用域">
                <NSelect
                  v-model:value="form.scope"
                  :options="[
                    { label: '字段级（作用于单列）', value: 'field' },
                    { label: '行级（去重 / 过滤）', value: 'row' },
                  ]"
                />
              </NFormItem>
              <NFormItem label="适用字段类型">
                <NInput v-model:value="form.dataTypes" placeholder="varchar,text（留空=全部）" />
              </NFormItem>
            </div>
            <NFormItem label="参数定义（JSON）">
              <NInput
                v-model:value="form.paramSchema"
                type="textarea"
                :rows="4"
                class="qd-mono"
                placeholder='[{"key":"maxLen","label":"最大长度","type":"number","default":255}]'
              />
            </NFormItem>
            <NFormItem label="SQL 模板">
              <NInput
                v-model:value="form.sqlTemplate"
                type="textarea"
                :rows="3"
                class="qd-mono"
                placeholder="LEFT({{column}}, {{maxLen}})   —— {{column}} 代表当前字段"
              />
            </NFormItem>
          </template>
          <NFormItem label="说明">
            <NInput v-model:value="form.description" type="textarea" :rows="3" />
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
  </div>
</template>
