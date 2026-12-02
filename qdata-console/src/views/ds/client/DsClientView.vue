<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NInput,
  NPopconfirm,
  NSelect,
  NSpace,
  NSpin,
  NSwitch,
  NTag,
  useMessage,
  type DataTableColumns,
} from 'naive-ui'
import { PhArrowsClockwise, PhCopy, PhKey, PhPencilSimple, PhPlus, PhShieldCheck, PhTrash } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useTable } from '@/composables/useTable'
import { useRouter } from 'vue-router'
import { formatDateTime } from '@/utils/format'
import { listDsApis, type DsApiItem } from '@/api/ds/api'
import {
  addDsClientApiRel,
  createDsClient,
  deleteDsClient,
  deleteDsClientApiRel,
  listDsClientApiRels,
  listDsClients,
  resetDsClientSecret,
  updateDsClient,
  type DsClientItem,
} from '@/api/ds/client'

/**
 * 数据服务 · 应用管理
 *
 * 应用 = 调用方身份（appKey/secret）。授权 API 后才允许调用；
 * 密钥只在创建/重置时展示一次，列表默认打码。
 */
const message = useMessage()
const router = useRouter()
const filters = reactive({ name: '' })

const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<DsClientItem>(
  (query) =>
    listDsClients({ ...(query as Record<string, unknown>), name: filters.name || undefined }) as unknown as Promise<{
      rows?: DsClientItem[]
      total?: number
    }>,
  filters,
)

const typeOptions = [
  { label: '内部应用', value: '0' },
  { label: '外部应用', value: '1' },
]
const typeText = (type?: string) => (type === '1' ? '外部应用' : '内部应用')
const secretVisible = ref<number[]>([])
const toggleSecret = (id?: number) => {
  if (!id) return
  secretVisible.value = secretVisible.value.includes(id)
    ? secretVisible.value.filter((item) => item !== id)
    : [...secretVisible.value, id]
}
const maskSecret = (secret?: string) => (secret ? `${secret.slice(0, 4)}••••••${secret.slice(-4)}` : '—')

async function copyText(text?: string) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    message.success('已复制')
  } catch {
    message.warning('复制失败，请手动选择')
  }
}

/* ---------------- 新建 / 编辑 ---------------- */
const editor = reactive({
  show: false,
  saving: false,
  id: null as number | null,
  name: '',
  type: '0',
  publicFlag: '0',
  homepageUrl: '',
  allowUrl: '',
  description: '',
})

function openCreate() {
  editor.id = null
  editor.name = ''
  editor.type = '0'
  editor.publicFlag = '0'
  editor.homepageUrl = ''
  editor.allowUrl = ''
  editor.description = ''
  editor.show = true
}

function openEdit(row: DsClientItem) {
  editor.id = row.id ?? null
  editor.name = row.name || ''
  editor.type = row.type || '0'
  editor.publicFlag = row.publicFlag || '0'
  editor.homepageUrl = row.homepageUrl || ''
  editor.allowUrl = row.allowUrl || ''
  editor.description = row.description || ''
  editor.show = true
}

async function save() {
  if (!editor.name.trim()) return message.warning('请填写应用名称')
  editor.saving = true
  try {
    const payload = {
      id: editor.id ?? undefined,
      name: editor.name.trim(),
      type: editor.type,
      publicFlag: editor.publicFlag,
      homepageUrl: editor.homepageUrl || undefined,
      allowUrl: editor.allowUrl || undefined,
      description: editor.description || undefined,
    }
    if (editor.id) await updateDsClient(payload)
    else await createDsClient(payload)
    message.success(editor.id ? '已保存' : '已创建，密钥请到列表查看')
    editor.show = false
    fetch()
  } catch (error) {
    message.error((error as Error)?.message || '保存失败')
  } finally {
    editor.saving = false
  }
}

async function removeClient(row: DsClientItem) {
  if (!row.id) return
  try {
    await deleteDsClient(row.id)
    message.success('已删除')
    fetch()
  } catch (error) {
    message.error((error as Error)?.message || '删除失败')
  }
}

async function resetSecret(row: DsClientItem) {
  if (!row.id) return
  try {
    const res = await resetDsClientSecret(row.id)
    secretVisible.value = [...secretVisible.value, row.id]
    message.success(`密钥已重置：${res.data || ''}`)
    fetch()
  } catch (error) {
    message.error((error as Error)?.message || '重置失败')
  }
}

/* ---------------- 授权 API ---------------- */
const apiOptions = ref<Array<{ label: string; value: number }>>([])
const authorize = reactive({ show: false, loading: false, saving: false, client: null as DsClientItem | null, apiIds: [] as number[], rels: [] as Array<{ id?: number; apiId?: number }> })

async function loadApiOptions() {
  if (apiOptions.value.length) return
  try {
    const res = await listDsApis({ pageNum: 1, pageSize: 100 })
    apiOptions.value = (res.data?.rows || []).map((api: DsApiItem) => ({
      label: `${api.name || `#${api.id}`}${api.apiUrl ? ` · ${api.apiUrl}` : ''}`,
      value: Number(api.id),
    }))
  } catch {
    apiOptions.value = []
  }
}

async function openAuthorize(row: DsClientItem) {
  authorize.show = true
  authorize.client = row
  authorize.loading = true
  authorize.apiIds = []
  authorize.rels = []
  try {
    await loadApiOptions()
    const res = await listDsClientApiRels(row.id as number)
    authorize.rels = res.data?.rows || []
    authorize.apiIds = authorize.rels.map((rel) => Number(rel.apiId)).filter(Boolean)
  } catch (error) {
    message.error((error as Error)?.message || '读取授权关系失败')
  } finally {
    authorize.loading = false
  }
}

async function saveAuthorize() {
  if (!authorize.client?.id) return
  authorize.saving = true
  try {
    const current = new Set(authorize.rels.map((rel) => Number(rel.apiId)))
    const next = new Set(authorize.apiIds)
    const toAdd = [...next].filter((id) => !current.has(id))
    const toRemove = authorize.rels.filter((rel) => !next.has(Number(rel.apiId)))
    for (const apiId of toAdd) {
      await addDsClientApiRel({ clientId: authorize.client.id, apiId, pvFlag: '1', status: '1' })
    }
    for (const rel of toRemove) {
      if (rel.id) await deleteDsClientApiRel(rel.id)
    }
    message.success(`授权已更新：新增 ${toAdd.length} 个，移除 ${toRemove.length} 个`)
    authorize.show = false
  } catch (error) {
    message.error((error as Error)?.message || '保存授权失败')
  } finally {
    authorize.saving = false
  }
}

const columns = computed<DataTableColumns<DsClientItem>>(() => [
  {
    title: '应用',
    key: 'name',
    minWidth: 220,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium' }, row.name || '—'),
        h('span', { class: 'qd-caption' }, row.description || ''),
      ]),
  },
  { title: '类型', key: 'type', width: 110, render: (row) => typeText(row.type) },
  {
    title: '公开',
    key: 'publicFlag',
    width: 80,
    render: (row) => (row.publicFlag === '1' ? h(NTag, { size: 'small', bordered: false, type: 'info' }, { default: () => '公开' }) : '内部'),
  },
  {
    title: 'Secret',
    key: 'secret',
    minWidth: 240,
    render: (row) => {
      const shown = row.id != null && secretVisible.value.includes(row.id)
      return h('div', { class: 'flex items-center gap-1' }, [
        h('span', { class: 'qd-mono text-[12px]' }, shown ? row.secret || '—' : maskSecret(row.secret)),
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => toggleSecret(row.id) },
          { default: () => (shown ? '隐藏' : '查看') },
        ),
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => copyText(row.secret) },
          { default: () => '复制', icon: () => h(PhCopy, { size: 13 }) },
        ),
      ])
    },
  },
  {
    title: '更新时间',
    key: 'updateTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.updateTime || row.createTime)),
  },
  {
    title: '操作',
    key: '__actions',
    width: 300,
    fixed: 'right',
    render: (row) => {
      const buttons = [
        h(
          NButton,
          { size: 'tiny', quaternary: true, type: 'primary', onClick: () => void openAuthorize(row) },
          { default: () => '授权 API', icon: () => h(PhShieldCheck, { size: 14 }) },
        ),
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => openEdit(row) },
          { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) },
        ),
        h(
          NPopconfirm,
          { onPositiveClick: () => void resetSecret(row), positiveText: '重置', negativeText: '取消' },
          {
            trigger: () => h(NButton, { size: 'tiny', quaternary: true }, { default: () => '重置密钥', icon: () => h(PhKey, { size: 14 }) }),
            default: () => '重置后旧密钥立即失效，确认继续？',
          },
        ),
        h(
          NPopconfirm,
          { onPositiveClick: () => void removeClient(row), positiveText: '删除', negativeText: '取消' },
          {
            trigger: () => h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, { default: () => '删除', icon: () => h(PhTrash, { size: 14 }) }),
            default: () => `确认删除应用「${row.name}」？已授权关系会一并失效。`,
          },
        ),
      ]
      return h('div', { class: 'flex items-center gap-1' }, buttons)
    },
  },
])

onMounted(fetch)
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="应用管理"
      description="调用方身份与应用密钥：先建应用，再授权可调用的 API；密钥只在创建/重置时展示。"
      :count="pagination.itemCount"
    >
      <template #actions>
        <NSpace :size="8">
          <NButton quaternary @click="router.push('/ds/api')">返回服务目录</NButton>
          <NButton :loading="loading" @click="fetch">
            <template #icon><PhArrowsClockwise :size="15" /></template>
            刷新
          </NButton>
          <NButton type="primary" @click="openCreate">
            <template #icon><PhPlus :size="15" /></template>
            新建应用
          </NButton>
        </NSpace>
      </template>
    </PageHeader>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="client-name">应用名称</label>
          <NInput id="client-name" v-model:value="filters.name" placeholder="按名称搜索" clearable class="w-[220px]" @keydown.enter="search" />
        </div>
        <NSpace>
          <NButton type="primary" secondary @click="search">查询</NButton>
          <NButton @click="reset">重置</NButton>
        </NSpace>
      </div>
    </NCard>

    <div v-if="errorText" class="rounded-md px-3 py-2 text-[13px]" :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }">
      {{ errorText }}
      <NButton text type="primary" size="tiny" class="ml-2" @click="fetch">重试</NButton>
    </div>

    <NCard size="small">
      <NDataTable
        remote
        :columns="columns"
        :data="rows"
        :loading="loading"
        :pagination="pagination"
        :row-key="(row: DsClientItem) => row.id as number"
        :scroll-x="1280"
        :max-height="'calc(100vh - 340px)'"
        size="small"
      >
        <template #empty>
          <EmptyState title="还没有应用" description="新建一个应用，拿到 appKey/secret 后即可授权调用已发布的 API。" />
        </template>
      </NDataTable>
    </NCard>

    <NDrawer v-model:show="editor.show" :width="560" placement="right">
      <NDrawerContent :title="editor.id ? '编辑应用' : '新建应用'" closable>
        <div class="flex flex-col gap-3">
          <div>
            <div class="qd-caption mb-1">应用名称</div>
            <NInput v-model:value="editor.name" placeholder="如：客户数据看板" />
          </div>
          <div>
            <div class="qd-caption mb-1">应用类型</div>
            <NSelect v-model:value="editor.type" :options="typeOptions" />
          </div>
          <div>
            <div class="qd-caption mb-1">是否公开</div>
            <NSwitch v-model:value="editor.publicFlag" checked-value="1" unchecked-value="0" />
            <span class="qd-caption ml-2">公开应用可被门户展示，不代表跳过鉴权</span>
          </div>
          <div>
            <div class="qd-caption mb-1">主页地址</div>
            <NInput v-model:value="editor.homepageUrl" placeholder="https://…" />
          </div>
          <div>
            <div class="qd-caption mb-1">允许授权 URL</div>
            <NInput v-model:value="editor.allowUrl" placeholder="OAuth 回调地址，可选" />
          </div>
          <div>
            <div class="qd-caption mb-1">说明</div>
            <NInput v-model:value="editor.description" type="textarea" :rows="3" />
          </div>
        </div>
        <template #footer>
          <div class="flex justify-end gap-2">
            <NButton @click="editor.show = false">取消</NButton>
            <NButton type="primary" :loading="editor.saving" @click="save">保存</NButton>
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>

    <NDrawer v-model:show="authorize.show" :width="560" placement="right">
      <NDrawerContent :title="`授权 API · ${authorize.client?.name || ''}`" closable>
        <NSpin :show="authorize.loading">
          <div class="flex flex-col gap-3">
            <div class="qd-caption">只有勾选的 API 才允许该应用调用；取消勾选会删除对应授权关系。</div>
            <NSelect
              v-model:value="authorize.apiIds"
              multiple
              filterable
              :options="apiOptions"
              placeholder="选择 API（可多选）"
            />
            <div class="qd-caption">已授权 {{ authorize.apiIds.length }} 个 API</div>
          </div>
        </NSpin>
        <template #footer>
          <div class="flex justify-end gap-2">
            <NButton @click="authorize.show = false">取消</NButton>
            <NButton type="primary" :loading="authorize.saving" @click="saveAuthorize">保存授权</NButton>
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
