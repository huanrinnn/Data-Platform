<script setup lang="ts">
import { computed, h, onMounted, reactive } from 'vue'
import { NButton, NDataTable, NDrawer, NDrawerContent, NSpin, NTag, useMessage } from 'naive-ui'
import type { DataTableColumns, SelectOption } from 'naive-ui'
import CrudPage from '@/components/crud/CrudPage.vue'
import type { FieldDef, FilterDef } from '@/components/crud/types'
import CatManagerDrawer from '@/components/cat/CatManagerDrawer.vue'
import { addTag, deleteTag, listTag, updateTag } from '@/api/att/tag'
import type { TagItem } from '@/api/att/tag'
import { listAssetPage, type DaAsset } from '@/api/da/asset'
import { tagCatApi, type CatNode } from '@/api/att/cat'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime } from '@/utils/format'

/**
 * 资产标签（基础配置 → 资产标签）
 *
 * 唯一"多值"的维度：核心资产 / 敏感数据 / 对外共享这类横切标记都放这里，
 * 不再往数据域/主题域那棵树里塞。标签按「标签类目」分组，类目用页面右上角抽屉维护。
 */
const message = useMessage()
const auth = useAuthStore()

const catNodes = reactive<{ list: CatNode[] }>({ list: [] })
const catDrawer = reactive({ show: false })
const catPerms = { add: 'att:tagCat:add', edit: 'att:tagCat:edit', remove: 'att:tagCat:remove' }

const catOptions = computed<Array<{ label: string; value: string }>>(() =>
  catNodes.list.filter((item) => !!item.code).map((item) => ({ label: item.name || item.code || '', value: item.code as string })),
)

async function loadCats() {
  try {
    const res = await tagCatApi.list()
    catNodes.list = res.data || []
  } catch {
    catNodes.list = []
  }
}

const filters = computed<FilterDef[]>(() => [
  { key: 'name', label: '标签名称', type: 'input', width: 200 },
  { key: 'catCode', label: '标签类目', type: 'select', options: catOptions.value, width: 190 },
])

const fields = computed<FieldDef[]>(() => [
  { key: 'name', label: '标签名称', type: 'input', required: true, placeholder: '如：核心资产', span: 2 },
  { key: 'catCode', label: '标签类目', type: 'select', options: catOptions.value, required: true },
  { key: 'description', label: '说明', type: 'textarea', span: 2, placeholder: '这个标签代表什么、什么时候该打' },
])

const columns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  {
    title: '标签',
    key: 'name',
    minWidth: 180,
    render: (row) =>
      h(NTag, { size: 'small', bordered: false, type: 'info' }, { default: () => (row.name as string) || '—' }),
  },
  {
    title: '标签类目',
    key: 'catName',
    width: 180,
    render: (row) => (row.catName as string) || (row.catCode as string) || '—',
  },
  {
    title: '已打标资产',
    key: 'aeestCount',
    width: 130,
    render: (row) =>
      h(
        NButton,
        {
          size: 'tiny',
          quaternary: true,
          type: Number(row.aeestCount ?? 0) > 0 ? 'primary' : 'default',
          onClick: () => openTaggedAssets(row),
        },
        { default: () => `${row.aeestCount ?? 0} 个 ›` },
      ),
  },
  {
    title: '说明',
    key: 'description',
    minWidth: 280,
    ellipsis: { tooltip: true },
    render: (row) => (row.description as string) || '—',
  },
  {
    title: '创建时间',
    key: 'createTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.createTime as string)),
  },
])

function createModel(): Record<string, unknown> {
  return { name: '', catCode: catOptions.value[0]?.value || '', description: '' }
}

/** 列表返回 CommonResult 嵌套分页，解一层给 CrudPage */
async function fetchTags(query: Record<string, unknown>) {
  const res = await listTag(query as Parameters<typeof listTag>[0])
  const page = (res.data || {}) as { rows?: TagItem[]; total?: number }
  return { rows: page.rows || [], total: page.total || 0 }
}

/** 查看某个标签下已打标的资产（列表接口支持 tagIdList） */
const taggedAssets = reactive({ show: false, loading: false, tagName: '', rows: [] as DaAsset[] })

async function openTaggedAssets(row: Record<string, unknown>) {
  taggedAssets.show = true
  taggedAssets.tagName = String(row.name || '')
  taggedAssets.rows = []
  taggedAssets.loading = true
  try {
    const res = await listAssetPage({ tagIdList: [Number(row.id)], pageNum: 1, pageSize: 100 })
    taggedAssets.rows = res.data?.rows || []
  } catch {
    taggedAssets.rows = []
  } finally {
    taggedAssets.loading = false
  }
}

const taggedAssetColumns = computed<DataTableColumns<DaAsset>>(() => [
  {
    title: '资产',
    key: 'name',
    minWidth: 200,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium' }, row.name || '—'),
        h('span', { class: 'qd-mono text-[11px]' }, row.tableName || ''),
      ]),
  },
  {
    title: '状态',
    key: 'status',
    width: 90,
    render: (row) => (row.status === '2' ? '已发布' : '草稿'),
  },
  {
    title: '全部标签',
    key: 'tagNames',
    minWidth: 180,
    render: (row) => (Array.isArray(row.tagNames) ? row.tagNames.join('、') : String(row.tagNames || '—')),
  },
])

async function save(row: Record<string, unknown>, isEdit: boolean) {
  const payload = {
    ...(row as Partial<TagItem>),
    identifier: undefined,
  }
  if (isEdit) await updateTag(payload)
  else await addTag(payload)
}

async function remove(row: Record<string, unknown>) {
  // 有资产在用就不让删：关系表没有外键，删掉会留下悬空 tagId
  if (Number(row.aeestCount ?? 0) > 0) {
    message.warning(`还有 ${row.aeestCount} 个资产使用该标签，先到资产目录取消打标再删除`)
    throw new Error('tag in use')
  }
  await deleteTag(row.id as number)
}

onMounted(loadCats)
</script>

<template>
  <div>
    <CrudPage
      title="资产标签"
      description="资产的横切标记（核心资产 / 敏感数据 / 对外共享…），一个资产可以有多个标签；标签按标签类目分组。"
      :filters="filters"
      :columns="columns"
      :fetcher="fetchTags"
      :row-key="(row) => row.id as number"
      :perms="{ add: 'att:tag:add', edit: 'att:tag:edit', remove: 'att:tag:remove' }"
      :fields="fields"
      :create-model="createModel"
      :save="save"
      :remove="remove"
      :scroll-x="1080"
    >
      <template #toolbar>
        <NButton secondary @click="catDrawer.show = true">管理标签类目</NButton>
      </template>
    </CrudPage>

    <CatManagerDrawer
      v-model:show="catDrawer.show"
      :api="tagCatApi"
      :perms="catPerms"
      title="标签类目"
      task-label="标签"
      @changed="loadCats"
    />

    <!-- 某标签下的资产：点「已打标资产」数字打开 -->
    <NDrawer v-model:show="taggedAssets.show" :width="640" placement="right">
      <NDrawerContent :title="`已打标资产 · ${taggedAssets.tagName}`" closable>
        <NSpin :show="taggedAssets.loading">
          <div v-if="!taggedAssets.rows.length" class="qd-caption py-8 text-center">
            还没有资产使用这个标签。到「资产目录」勾选资产 → 批量打标即可。
          </div>
          <NDataTable
            v-else
            :columns="taggedAssetColumns"
            :data="taggedAssets.rows"
            size="small"
            :row-key="(row: DaAsset) => row.id as number"
            :max-height="'calc(100vh - 220px)'"
            :scroll-x="560"
          />
        </NSpin>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
