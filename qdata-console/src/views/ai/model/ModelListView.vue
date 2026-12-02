<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue'
import {
  NButton,
  NDataTable,
  NForm,
  NFormItem,
  NInput,
  NInputNumber,
  NModal,
  NPopconfirm,
  NSelect,
  NSwitch,
  NTag,
  useMessage,
} from 'naive-ui'
import type { DataTableColumns } from 'naive-ui'
import { PhPlus, PhArrowsClockwise } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import {
  AI_PLATFORMS,
  createAiModel,
  deleteAiModel,
  listAiModelPage,
  updateAiModel,
  type AiModelItem,
} from '@/api/ai/model'

/**
 * 模型管理
 *
 * 这里维护的是"用哪个大模型来问数"：平台 + 模型名 + API Key。
 * 模型名必须和平台侧一致（DeepSeek 是 deepseek-chat），否则调用会 404。
 */
const message = useMessage()

const rows = ref<AiModelItem[]>([])
const total = ref(0)
const loading = ref(false)
const page = reactive({ pageNum: 1, pageSize: 20 })

const showForm = ref(false)
const saving = ref(false)
const editingId = ref<number | null>(null)
const form = reactive<AiModelItem>({
  name: '',
  platform: 'DeepSeek',
  apiUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  sortOrder: 1,
  description: '',
  validFlag: true,
})

const platformOptions = AI_PLATFORMS.map((item) => ({
  label: item.label,
  value: item.value,
}))
const platformHint = computed(() => AI_PLATFORMS.find((item) => item.value === form.platform)?.hint || '')

const columns: DataTableColumns<AiModelItem> = [
  {
    title: '模型名',
    key: 'name',
    minWidth: 160,
    render: (row) => h('span', { class: 'qd-mono text-[13px]' }, row.name || '-'),
  },
  {
    title: '平台',
    key: 'platform',
    width: 130,
    render: (row) => h(NTag, { size: 'small', bordered: false }, { default: () => row.platform || '-' }),
  },
  {
    title: 'API 地址',
    key: 'apiUrl',
    minWidth: 220,
    ellipsis: { tooltip: true },
    render: (row) => h('span', { class: 'text-[12px] text-[var(--qd-text-tertiary)]' }, row.apiUrl || '-'),
  },
  {
    title: '排序',
    key: 'sortOrder',
    width: 80,
  },
  {
    title: '状态',
    key: 'validFlag',
    width: 100,
    render: (row) =>
      h(
        NTag,
        { size: 'small', type: row.validFlag ? 'success' : 'default', bordered: false },
        { default: () => (row.validFlag ? '启用' : '停用') },
      ),
  },
  {
    title: '创建时间',
    key: 'createTime',
    width: 170,
    render: (row) => h('span', { class: 'text-[12px] text-[var(--qd-text-tertiary)]' }, row.createTime || '-'),
  },
  {
    title: '操作',
    key: 'actions',
    width: 190,
    fixed: 'right',
    render: (row) =>
      h('div', { class: 'flex items-center gap-1' }, [
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => openEdit(row) },
          { default: () => '编辑' },
        ),
        h(
          NButton,
          {
            size: 'tiny',
            quaternary: true,
            type: row.validFlag ? 'default' : 'primary',
            onClick: () => toggleEnabled(row),
          },
          { default: () => (row.validFlag ? '停用' : '启用') },
        ),
        h(
          NPopconfirm,
          { onPositiveClick: () => remove(row) },
          {
            trigger: () =>
              h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, { default: () => '删除' }),
            default: () => '删除后，已引用该模型的历史会话将无法继续提问，确认删除？',
          },
        ),
      ]),
  },
]

async function load() {
  loading.value = true
  try {
    const res = await listAiModelPage({
      pageNum: page.pageNum,
      pageSize: page.pageSize,
    })
    rows.value = res?.data?.rows || []
    total.value = Number(res?.data?.total || 0)
  } catch (error) {
    message.error(error instanceof Error ? error.message : '加载模型列表失败')
  } finally {
    loading.value = false
  }
}

function resetForm() {
  editingId.value = null
  form.name = ''
  form.platform = 'DeepSeek'
  form.apiUrl = 'https://api.deepseek.com/v1'
  form.apiKey = ''
  form.sortOrder = 1
  form.description = ''
  form.validFlag = true
}

function openCreate() {
  resetForm()
  showForm.value = true
}

function openEdit(row: AiModelItem) {
  resetForm()
  editingId.value = row.id ?? null
  form.name = row.name || ''
  form.platform = row.platform || 'DeepSeek'
  form.apiUrl = row.apiUrl || ''
  form.sortOrder = row.sortOrder ?? 1
  form.description = row.description || ''
  form.validFlag = row.validFlag ?? true
  // 出于安全考虑不回填 apiKey：留空表示"不修改"
  form.apiKey = ''
  showForm.value = true
}

async function submit() {
  if (!form.name?.trim()) {
    message.warning('请填写模型名，例如 deepseek-chat')
    return
  }
  if (!editingId.value && !form.apiKey?.trim()) {
    message.warning('请填写 API Key')
    return
  }
  saving.value = true
  try {
    const payload: Partial<AiModelItem> = {
      name: form.name.trim(),
      platform: form.platform,
      apiUrl: form.apiUrl?.trim() || undefined,
      sortOrder: form.sortOrder ?? 1,
      description: form.description || undefined,
      validFlag: form.validFlag,
    }
    if (form.apiKey?.trim()) payload.apiKey = form.apiKey.trim()

    if (editingId.value) {
      await updateAiModel({ ...payload, id: editingId.value })
      message.success('已保存')
    } else {
      await createAiModel(payload)
      message.success('已新增模型')
    }
    showForm.value = false
    await load()
  } catch (error) {
    message.error(error instanceof Error ? error.message : '保存失败')
  } finally {
    saving.value = false
  }
}

async function toggleEnabled(row: AiModelItem) {
  try {
    await updateAiModel({ id: row.id, validFlag: !row.validFlag })
    await load()
  } catch (error) {
    message.error(error instanceof Error ? error.message : '操作失败')
  }
}

async function remove(row: AiModelItem) {
  try {
    if (row.id) await deleteAiModel(row.id)
    message.success('已删除')
    await load()
  } catch (error) {
    message.error(error instanceof Error ? error.message : '删除失败')
  }
}

onMounted(load)
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="模型管理"
      description="配置智能问数使用的大模型：平台、模型名与 API Key。模型名需与平台侧完全一致（如 deepseek-chat）。"
      :count="total"
    >
      <template #actions>
        <NButton quaternary @click="load">
          <template #icon><PhArrowsClockwise :size="16" /></template>
          刷新
        </NButton>
        <NButton type="primary" @click="openCreate">
          <template #icon><PhPlus :size="16" /></template>
          新增模型
        </NButton>
      </template>
    </PageHeader>

    <div class="qd-card overflow-hidden">
      <NDataTable
        :columns="columns"
        :data="rows"
        :loading="loading"
        size="small"
        :scroll-x="1100"
        :bordered="false"
        :single-line="false"
        :pagination="{
          page: page.pageNum,
          pageSize: page.pageSize,
          itemCount: total,
          showSizePicker: true,
          pageSizes: [10, 20, 50],
          onChange: (value: number) => {
            page.pageNum = value
            load()
          },
          onUpdatePageSize: (value: number) => {
            page.pageSize = value
            page.pageNum = 1
            load()
          },
        }"
      />
    </div>

    <NModal
      v-model:show="showForm"
      preset="card"
      :title="editingId ? '编辑模型' : '新增模型'"
      class="w-[560px]"
      :mask-closable="!saving"
    >
      <NForm label-placement="top" :show-feedback="false">
        <div class="grid grid-cols-2 gap-3">
          <NFormItem label="模型名" required>
            <NInput v-model:value="form.name" placeholder="deepseek-chat" />
          </NFormItem>
          <NFormItem label="平台" required>
            <NSelect v-model:value="form.platform" :options="platformOptions" />
          </NFormItem>
        </div>

        <NFormItem label="API 地址" class="mt-3">
          <NInput v-model:value="form.apiUrl" placeholder="https://api.deepseek.com/v1" />
        </NFormItem>

        <NFormItem
          label="API Key"
          class="mt-3"
          :required="!editingId"
        >
          <NInput
            v-model:value="form.apiKey"
            type="password"
            show-password-on="click"
            :placeholder="editingId ? '留空表示不修改已保存的 Key' : 'sk-...'"
          />
        </NFormItem>

        <div class="mt-3 grid grid-cols-2 gap-3">
          <NFormItem label="排序">
            <NInputNumber v-model:value="form.sortOrder" :min="1" class="w-full" />
          </NFormItem>
          <NFormItem label="启用">
            <div class="flex h-8 items-center">
              <NSwitch v-model:value="form.validFlag" />
            </div>
          </NFormItem>
        </div>

        <NFormItem label="说明" class="mt-3">
          <NInput v-model:value="form.description" type="textarea" :rows="2" placeholder="可选" />
        </NFormItem>
      </NForm>

      <p v-if="platformHint" class="m-0 mt-1 text-[12px]" :style="{ color: 'var(--qd-text-tertiary)' }">
        {{ platformHint }}
      </p>

      <template #footer>
        <div class="flex justify-end gap-2">
          <NButton :disabled="saving" @click="showForm = false">取消</NButton>
          <NButton type="primary" :loading="saving" @click="submit">保存</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
