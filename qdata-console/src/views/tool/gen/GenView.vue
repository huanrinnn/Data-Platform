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
  NModal,
  NPopconfirm,
  NSelect,
  NSpace,
  NSpin,
  NTabPane,
  NTabs,
  NTag,
  useMessage,
  type DataTableColumns,
  type SelectOption,
} from 'naive-ui'
import {
  PhPlus,
  PhDownloadSimple,
  PhEye,
  PhPencilSimple,
  PhTrash,
  PhArrowsClockwise,
  PhMagnifyingGlass,
} from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useTable } from '@/composables/useTable'
import { useAuthStore } from '@/stores/auth'
import {
  batchGenCode,
  deleteGenTable,
  downloadCode,
  getGenTable,
  importTable,
  listDbTable,
  listGenTable,
  previewCode,
  syncTable,
  updateGenTable,
  type GenTable,
} from '@/api/tool/gen'
import { formatDateTime } from '@/utils/format'

const message = useMessage()
const auth = useAuthStore()

const tplCategoryOptions: SelectOption[] = [
  { label: '单表（crud）', value: 'crud' },
  { label: '树表（tree）', value: 'tree' },
  { label: '主子表（sub）', value: 'sub' },
]

const filters = reactive({ tableName: '', tableComment: '' })

const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<Record<string, unknown>>(
  (q) =>
    listGenTable(q as Parameters<typeof listGenTable>[0]) as unknown as Promise<{
      rows?: Record<string, unknown>[]
      total?: number
    }>,
  filters,
)

const rowKey = (row: Record<string, unknown>) => row.tableId as number

const columns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  {
    title: '表名称',
    key: 'tableName',
    minWidth: 190,
    render: (row) => h('span', { class: 'qd-mono font-medium' }, (row.tableName as string) || '—'),
  },
  {
    title: '表描述',
    key: 'tableComment',
    minWidth: 180,
    ellipsis: { tooltip: true },
    render: (row) => (row.tableComment as string) || '—',
  },
  {
    title: '实体类',
    key: 'className',
    width: 160,
    render: (row) => h('span', { class: 'qd-mono text-[13px]' }, (row.className as string) || '—'),
  },
  {
    title: '模板',
    key: 'tplCategory',
    width: 110,
    render: (row) =>
      h(NTag, { size: 'small', bordered: false, type: 'info' }, { default: () => (row.tplCategory as string) || 'crud' }),
  },
  {
    title: '创建时间',
    key: 'createTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.createTime as string)),
  },
  {
    title: '操作',
    key: '__actions',
    width: 300,
    fixed: 'right',
    render: (row) => {
      const buttons = []
      if (auth.hasPermi('tool:gen:preview')) {
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => openPreview(row) },
            { default: () => '预览', icon: () => h(PhEye, { size: 14 }) },
          ),
        )
      }
      if (auth.hasPermi('tool:gen:edit')) {
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openEdit(row) },
            { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) },
          ),
          h(NButton, { size: 'tiny', quaternary: true, onClick: () => onSync(row) }, { default: () => '同步' }),
        )
      }
      if (auth.hasPermi('tool:gen:code')) {
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => onDownload(row) },
            { default: () => '下载', icon: () => h(PhDownloadSimple, { size: 14 }) },
          ),
        )
      }
      if (auth.hasPermi('tool:gen:remove')) {
        buttons.push(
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
              default: () => `从代码生成列表中移除「${row.tableName}」？不会删除数据库表。`,
            },
          ),
        )
      }
      return h('div', { class: 'flex items-center gap-1' }, buttons)
    },
  },
])

// ---------- 导入表 ----------
const importModal = reactive({ show: false, loading: false, tableName: '', tableComment: '' })
const dbRows = ref<Array<Record<string, unknown>>>([])
const dbPagination = reactive({ page: 1, pageSize: 10, itemCount: 0 })
const dbSelected = ref<Array<string | number>>([])

async function loadDbTables() {
  importModal.loading = true
  try {
    const res = await listDbTable({
      pageNum: dbPagination.page,
      pageSize: dbPagination.pageSize,
      tableName: importModal.tableName || undefined,
      tableComment: importModal.tableComment || undefined,
    })
    dbRows.value = (res.rows || []) as unknown as Array<Record<string, unknown>>
    dbPagination.itemCount = Number(res.total ?? 0)
  } finally {
    importModal.loading = false
  }
}

function openImport() {
  importModal.show = true
  importModal.tableName = ''
  importModal.tableComment = ''
  dbPagination.page = 1
  dbSelected.value = []
  loadDbTables()
}

async function doImport() {
  if (!dbSelected.value.length) {
    message.warning('请先勾选要导入的表')
    return
  }
  await importTable(dbSelected.value.map(String))
  message.success(`已导入 ${dbSelected.value.length} 张表`)
  importModal.show = false
  fetch()
}

const dbColumns: DataTableColumns<Record<string, unknown>> = [
  { type: 'selection' },
  {
    title: '表名称',
    key: 'tableName',
    minWidth: 200,
    render: (row) => h('span', { class: 'qd-mono' }, (row.tableName as string) || '—'),
  },
  {
    title: '表描述',
    key: 'tableComment',
    minWidth: 200,
    ellipsis: { tooltip: true },
    render: (row) => (row.tableComment as string) || '—',
  },
  {
    title: '创建时间',
    key: 'createTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.createTime as string)),
  },
]

// ---------- 代码预览 ----------
const previewModal = reactive({ show: false, loading: false, tableName: '' })
const previewTabs = ref<Array<{ name: string; code: string }>>([])

async function openPreview(row: Record<string, unknown>) {
  previewModal.show = true
  previewModal.loading = true
  previewModal.tableName = (row.tableName as string) || ''
  previewTabs.value = []
  try {
    const res = await previewCode(row.tableId as number)
    previewTabs.value = Object.entries(res.data || {}).map(([name, code]) => ({
      name: name.replace(/\.vm$/, ''),
      code: String(code),
    }))
  } catch {
    previewTabs.value = []
  } finally {
    previewModal.loading = false
  }
}

// ---------- 编辑生成配置 ----------
const drawer = reactive({ show: false, loading: false, saving: false })
const model = reactive<GenTable>({})

async function openEdit(row: Record<string, unknown>) {
  drawer.show = true
  drawer.loading = true
  try {
    const res = await getGenTable(row.tableId as number)
    Object.assign(model, res.data || row)
  } finally {
    drawer.loading = false
  }
}

async function submit() {
  drawer.saving = true
  try {
    await updateGenTable({ ...model })
    message.success('生成配置已保存')
    drawer.show = false
    fetch()
  } catch {
    /* 错误提示由请求层统一处理 */
  } finally {
    drawer.saving = false
  }
}

// ---------- 其它动作 ----------
async function onSync(row: Record<string, unknown>) {
  await syncTable(String(row.tableName))
  message.success('表结构已同步')
  fetch()
}

async function onDownload(row: Record<string, unknown>) {
  await downloadCode(String(row.tableName))
}

async function remove(row: Record<string, unknown>) {
  await deleteGenTable(row.tableId as number)
  message.success('已移除')
  fetch()
}

async function onBatchGen() {
  const names = rows.value.map((row) => String(row.tableName))
  if (!names.length) {
    message.warning('当前没有可生成的表')
    return
  }
  await batchGenCode(names)
}

onMounted(fetch)
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="代码生成"
      description="从数据库表反向生成后端与前端脚手架。导入表 → 调整生成配置 → 下载 zip；不会修改数据库结构。"
      :count="pagination.itemCount"
    >
      <template #actions>
        <NButton v-permi="'tool:gen:code'" secondary @click="onBatchGen">
          <template #icon><PhDownloadSimple :size="16" /></template>
          批量生成
        </NButton>
        <NButton v-permi="'tool:gen:import'" type="primary" @click="openImport">
          <template #icon><PhPlus :size="16" /></template>
          导入表
        </NButton>
      </template>
    </PageHeader>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="g-name">表名称</label>
          <NInput id="g-name" v-model:value="filters.tableName" placeholder="表名" clearable class="w-[190px]" @keydown.enter="search" />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="g-comment">表描述</label>
          <NInput id="g-comment" v-model:value="filters.tableComment" placeholder="表描述" clearable class="w-[190px]" @keydown.enter="search" />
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
        remote
        :columns="columns"
        :data="rows"
        :loading="loading"
        :pagination="pagination"
        :row-key="rowKey"
        :scroll-x="1180"
        :max-height="'calc(100vh - 320px)'"
        size="small"
      >
        <template #empty>
          <EmptyState title="还没有导入任何表" description="点击「导入表」从当前数据库中选择要生成代码的表。">
            <NButton v-if="auth.hasPermi('tool:gen:import')" size="small" type="primary" @click="openImport">导入表</NButton>
          </EmptyState>
        </template>
      </NDataTable>
    </NCard>

    <!-- 导入 -->
    <NModal v-model:show="importModal.show" preset="card" class="w-[860px]" :bordered="false" title="导入数据库表">
      <div class="mb-3 flex flex-wrap items-center gap-2">
        <NInput v-model:value="importModal.tableName" placeholder="表名称" clearable size="small" class="w-[180px]" @keydown.enter="loadDbTables" />
        <NInput v-model:value="importModal.tableComment" placeholder="表描述" clearable size="small" class="w-[180px]" @keydown.enter="loadDbTables" />
        <NButton size="small" secondary @click="loadDbTables">
          <template #icon><PhMagnifyingGlass :size="14" /></template>
          查询
        </NButton>
        <NButton size="small" quaternary @click="loadDbTables">
          <template #icon><PhArrowsClockwise :size="14" /></template>
        </NButton>
        <span class="qd-caption ml-auto">已选 {{ dbSelected.length }} 张表</span>
      </div>

      <NDataTable
        remote
        :columns="dbColumns"
        :data="dbRows"
        :loading="importModal.loading"
        :row-key="(row: Record<string, unknown>) => String(row.tableName)"
        :pagination="{
          page: dbPagination.page,
          pageSize: dbPagination.pageSize,
          itemCount: dbPagination.itemCount,
          onChange: (page: number) => {
            dbPagination.page = page
            loadDbTables()
          },
        }"
        :scroll-x="820"
        size="small"
        :max-height="380"
        @update:checked-row-keys="(keys: Array<string | number>) => (dbSelected = keys)"
      />
      <template #footer>
        <NSpace justify="end">
          <NButton @click="importModal.show = false">取消</NButton>
          <NButton type="primary" :disabled="!dbSelected.length" @click="doImport">导入所选</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 预览 -->
    <NModal v-model:show="previewModal.show" preset="card" class="w-[900px]" :bordered="false">
      <template #header>
        <span class="text-[15px] font-semibold">代码预览 · {{ previewModal.tableName }}</span>
      </template>
      <NSpin :show="previewModal.loading">
        <div v-if="!previewTabs.length" class="py-8 text-center text-[13px]" :style="{ color: 'var(--qd-text-tertiary)' }">
          未返回预览内容
        </div>
        <NTabs v-else type="line" animated>
          <NTabPane v-for="tab in previewTabs" :key="tab.name" :name="tab.name" :tab="tab.name">
            <pre
              class="qd-mono max-h-[420px] overflow-auto whitespace-pre rounded-md p-3 text-[12px] leading-relaxed"
              :style="{ background: 'var(--qd-bg-sunken)', color: 'var(--qd-text-secondary)' }"
              >{{ tab.code }}</pre
            >
          </NTabPane>
        </NTabs>
      </NSpin>
    </NModal>

    <!-- 编辑配置 -->
    <NDrawer v-model:show="drawer.show" :width="520" placement="right">
      <NDrawerContent title="生成配置" closable>
        <NSpin :show="drawer.loading">
          <NForm :model="model" label-placement="top">
            <div class="grid grid-cols-2 gap-x-4">
              <NFormItem label="表名称" class="col-span-2">
                <NInput :value="model.tableName" disabled />
              </NFormItem>
              <NFormItem label="实体类名">
                <NInput v-model:value="model.className as string" />
              </NFormItem>
              <NFormItem label="模板类型">
                <NSelect v-model:value="model.tplCategory as string" :options="tplCategoryOptions" />
              </NFormItem>
              <NFormItem label="包路径" class="col-span-2">
                <NInput v-model:value="model.packageName as string" placeholder="如 tech.qiantong.qdata" />
              </NFormItem>
              <NFormItem label="模块名">
                <NInput v-model:value="model.moduleName as string" placeholder="如 system" />
              </NFormItem>
              <NFormItem label="业务名">
                <NInput v-model:value="model.businessName as string" placeholder="如 user" />
              </NFormItem>
              <NFormItem label="功能名">
                <NInput v-model:value="model.functionName as string" />
              </NFormItem>
              <NFormItem label="作者">
                <NInput v-model:value="model.functionAuthor as string" />
              </NFormItem>
            </div>
          </NForm>
        </NSpin>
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
