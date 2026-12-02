<script setup lang="ts">
import { computed, h, onMounted, reactive, ref, watch } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NInput,
  NSelect,
  NSpace,
  NSwitch,
  NTabPane,
  NTabs,
  NTag,
  type DataTableColumns,
} from 'naive-ui'
import { PhArrowsClockwise, PhClockCounterClockwise, PhMagnifyingGlass } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import StatusTag from '@/components/StatusTag.vue'
import { useTable } from '@/composables/useTable'
import { listMcTable, type McTableItem } from '@/api/mc/metadata'
import {
  listMcColumnLogs,
  listMcTableLogs,
  type McColumnLogItem,
  type McColumnLogQuery,
  type McTableLogItem,
  type McTableLogQuery,
} from '@/api/mc/metadataLog'
import { formatDateTime } from '@/utils/format'
import { useProjectStore } from '@/stores/project'
import {
  FIRST_COLUMN_CHANGE,
  FIRST_TABLE_CHANGE,
  changeSummary,
  columnChangeTypeLabels,
  formatBytes,
  isStorageOnly,
  parseColumnChange,
  parseTableChange,
  tableChangeTypeLabels,
} from '@/utils/metadata-change'

/**
 * 元数据变更记录（数据治理 → 元数据管理 → 变更记录）
 *
 * 采集任务每发现一次变化就写一条版本快照，本页把「表级 / 字段级」两类日志分页展示，
 * 并把后端写死的英文说明翻成中文，回答"这张表什么时候被谁改了什么"。
 *
 * 表级日志里绝大多数是「存储大小变化」（每次采集都会长一点），
 * 默认用 `excludeStorageOnly=true` 过滤掉，避免变更记录被例行记录淹没。
 */
type TabKey = 'table' | 'column'

const activeTab = ref<TabKey>('table')
const project = useProjectStore()

const tableFilters = reactive({ tableName: '', excludeStorageOnly: true })
const columnFilters = reactive({ tableId: null as number | null, columnName: '' })

/** 统一按时间倒序，最新变更在最上面 */
function withOrder(query: Record<string, unknown>) {
  return { ...query, orderByColumn: 'createTime', isAsc: 'desc' as const }
}

const {
  rows: tableRows,
  total: tableTotal,
  loading: tableLoading,
  errorText: tableError,
  pagination: tablePagination,
  fetch: fetchTablesLog,
  search: searchTablesLog,
  reset: resetTablesLog,
} = useTable<McTableLogItem>(
  (query) =>
    listMcTableLogs(
      withOrder({
        ...(query as Record<string, unknown>),
        projectId: project.currentId ?? undefined,
        projectCode: project.currentCode || undefined,
      }) as McTableLogQuery,
    ),
  tableFilters,
  { immediate: false },
)

const {
  rows: columnRows,
  total: columnTotal,
  loading: columnLoading,
  errorText: columnError,
  pagination: columnPagination,
  fetch: fetchColumnsLog,
  search: searchColumnsLog,
  reset: resetColumnsLog,
} = useTable<McColumnLogItem>(
  (query) =>
    listMcColumnLogs(
      withOrder({
        ...(query as Record<string, unknown>),
        projectId: project.currentId ?? undefined,
        projectCode: project.currentCode || undefined,
      }) as McColumnLogQuery,
    ),
  columnFilters,
  { immediate: false },
)

/** 首次切到字段页签时才请求，避免进页面打两次接口 */
const columnLoaded = ref(false)

const tables = ref<McTableItem[]>([])
const tableOptions = computed(() =>
  tables.value.map((table) => ({
    label: `${table.tableName || `#${table.id}`}${table.dbName ? ` · ${table.dbName}` : ''}`,
    value: table.id,
  })),
)
const tableNameById = computed(() => new Map(tables.value.map((table) => [table.id, table.tableName || `#${table.id}`])))

const activeTotal = computed(() => (activeTab.value === 'table' ? tableTotal.value : columnTotal.value))
const activeError = computed(() => (activeTab.value === 'table' ? tableError.value : columnError.value))
const activeLoading = computed(() => (activeTab.value === 'table' ? tableLoading.value : columnLoading.value))

async function loadTables() {
  try {
    const res = await listMcTable({
      pageNum: 1,
      pageSize: 100,
      projectId: project.currentId ?? undefined,
      projectCode: project.currentCode || undefined,
    })
    tables.value = res.data?.rows || []
  } catch {
    /* 选表下拉失败不影响日志列表 */
  }
}

watch(
  () => project.currentId,
  () => {
    void loadTables()
    refresh()
  },
)

function refresh() {
  if (activeTab.value === 'table') fetchTablesLog()
  else fetchColumnsLog()
}

function search() {
  if (activeTab.value === 'table') searchTablesLog()
  else searchColumnsLog()
}

function reset() {
  if (activeTab.value === 'table') resetTablesLog()
  else resetColumnsLog()
}

function handleTab(value: string | number) {
  activeTab.value = value as TabKey
  if (activeTab.value === 'column' && !columnLoaded.value) {
    columnLoaded.value = true
    fetchColumnsLog()
  }
}

/* ---------------- 详情抽屉 ---------------- */
const detailVisible = ref(false)
const tableDetail = ref<McTableLogItem | null>(null)
const columnDetail = ref<McColumnLogItem | null>(null)

const detailLines = computed(() =>
  tableDetail.value ? parseTableChange(tableDetail.value.updateMsg) : columnDetail.value ? parseColumnChange(columnDetail.value.updateMsg) : [],
)
const detailFallback = computed(() => (tableDetail.value ? FIRST_TABLE_CHANGE : FIRST_COLUMN_CHANGE))
const detailTitle = computed(() =>
  tableDetail.value ? tableDetail.value.tableName || '表变更详情' : columnDetail.value?.columnName || '字段变更详情',
)

function openTableDetail(row: McTableLogItem) {
  tableDetail.value = row
  columnDetail.value = null
  detailVisible.value = true
}

function openColumnDetail(row: McColumnLogItem) {
  columnDetail.value = row
  tableDetail.value = null
  detailVisible.value = true
}

function columnTypeText(row: McColumnLogItem): string {
  const type = row.columnType || '—'
  if (row.columnLength === null || row.columnLength === undefined || row.columnLength === 0) return type
  const scale = row.columnScale !== null && row.columnScale !== undefined ? `,${row.columnScale}` : ''
  return `${type}(${row.columnLength}${scale})`
}

const flagText = (value?: string) => (value === '1' ? '是' : value === '0' ? '否' : '—')

/* ---------------- 表格列 ---------------- */
const tableColumns = computed<DataTableColumns<McTableLogItem>>(() => [
  {
    title: '变更时间',
    key: 'createTime',
    width: 165,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.createTime)),
  },
  {
    title: '表',
    key: 'tableName',
    minWidth: 190,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium' }, row.tableName || '—'),
        h('span', { class: 'qd-caption' }, row.dbName || '—'),
      ]),
  },
  {
    title: '变更类型',
    key: 'updateType',
    width: 150,
    render: (row) => {
      const labels = tableChangeTypeLabels(row.updateType)
      if (!labels.length) return h(NTag, { size: 'small', bordered: false, type: 'info' }, { default: () => '首次入账' })
      return h(
        'div',
        { class: 'flex flex-wrap gap-1' },
        labels.map((label) =>
          h(
            NTag,
            {
              size: 'small',
              bordered: false,
              type: label === '存储大小' && isStorageOnly(row.updateType) ? 'default' : 'info',
            },
            { default: () => label },
          ),
        ),
      )
    },
  },
  {
    title: '变更说明',
    key: 'updateMsg',
    minWidth: 300,
    ellipsis: { tooltip: true },
    render: (row) => changeSummary(parseTableChange(row.updateMsg), FIRST_TABLE_CHANGE),
  },
  {
    title: '版本',
    key: 'version',
    width: 140,
    render: (row) => h('span', { class: 'qd-mono text-[12px]' }, row.version || '—'),
  },
  {
    title: '操作人',
    key: 'createBy',
    width: 110,
    render: (row) => row.createBy || '系统',
  },
  {
    title: '操作',
    key: '__actions',
    width: 80,
    fixed: 'right',
    render: (row) =>
      h(NButton, { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openTableDetail(row) }, { default: () => '详情' }),
  },
])

const columnColumns = computed<DataTableColumns<McColumnLogItem>>(() => [
  {
    title: '变更时间',
    key: 'createTime',
    width: 165,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.createTime)),
  },
  {
    title: '表',
    key: 'tableId',
    width: 190,
    render: (row) => tableNameById.value.get(row.tableId as number) || (row.tableId ? `#${row.tableId}` : '—'),
  },
  {
    title: '字段',
    key: 'columnName',
    width: 160,
    render: (row) => h('span', { class: 'font-medium' }, row.columnName || '—'),
  },
  {
    title: '类型',
    key: 'columnType',
    width: 140,
    render: (row) => h('span', { class: 'qd-mono text-[12px]' }, columnTypeText(row)),
  },
  {
    title: '变更类型',
    key: 'updateType',
    width: 140,
    render: (row) => {
      const labels = columnChangeTypeLabels(row.updateType)
      if (!labels.length) return h(NTag, { size: 'small', bordered: false, type: 'info' }, { default: () => '首次入账' })
      return h(
        'div',
        { class: 'flex flex-wrap gap-1' },
        labels.map((label) => h(NTag, { size: 'small', bordered: false, type: 'info' }, { default: () => label })),
      )
    },
  },
  {
    title: '变更说明',
    key: 'updateMsg',
    minWidth: 280,
    ellipsis: { tooltip: true },
    render: (row) => changeSummary(parseColumnChange(row.updateMsg), FIRST_COLUMN_CHANGE),
  },
  {
    title: '版本',
    key: 'version',
    width: 70,
    render: (row) => h('span', { class: 'qd-num' }, row.version ? `v${row.version}` : '—'),
  },
  {
    title: '操作',
    key: '__actions',
    width: 80,
    fixed: 'right',
    render: (row) =>
      h(NButton, { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openColumnDetail(row) }, { default: () => '详情' }),
  },
])

onMounted(async () => {
  await loadTables()
  if (project.currentId) fetchTablesLog()
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="元数据变更记录"
      description="采集任务每次发现表结构、注释、索引或存储变化都会留下一个版本快照；可按表追溯「谁、何时、改了什么」。"
      :count="activeTotal"
    >
      <template #actions>
        <NButton secondary :loading="activeLoading" @click="refresh">
          <template #icon><PhArrowsClockwise :size="16" /></template>
          刷新
        </NButton>
      </template>
    </PageHeader>

    <div
      v-if="activeError"
      class="rounded-md px-3 py-2 text-[13px]"
      :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
    >
      {{ activeError }}
      <NButton text type="primary" size="tiny" class="ml-2" @click="refresh">重试</NButton>
    </div>

    <NCard size="small">
      <NTabs :value="activeTab" type="line" size="small" animated @update:value="handleTab">
        <NTabPane name="table">
          <template #tab>表变更（{{ tableTotal }}）</template>
        </NTabPane>
        <NTabPane name="column">
          <template #tab>字段变更（{{ columnLoaded ? columnTotal : '—' }}）</template>
        </NTabPane>
      </NTabs>

      <div v-if="activeTab === 'table'" class="mt-3 flex flex-wrap items-end gap-3">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="log-table">表名</label>
          <NInput
            id="log-table"
            v-model:value="tableFilters.tableName"
            placeholder="表名 / 库名"
            clearable
            class="w-[220px]"
            @keydown.enter="search"
          >
            <template #prefix><PhMagnifyingGlass :size="14" /></template>
          </NInput>
        </div>
        <div class="flex flex-col gap-1">
          <span class="qd-caption">例行记录</span>
          <div class="flex h-[34px] items-center gap-2">
            <NSwitch v-model:value="tableFilters.excludeStorageOnly" size="small" @update:value="search" />
            <span class="text-[12px]" :style="{ color: 'var(--qd-text-secondary)' }">隐藏仅存储大小变化</span>
          </div>
        </div>
        <NSpace>
          <NButton type="primary" secondary @click="search">查询</NButton>
          <NButton @click="reset">重置</NButton>
        </NSpace>
        <span class="qd-caption ml-auto">存储大小每次采集都会变，属例行记录，默认隐藏</span>
      </div>

      <div v-else class="mt-3 flex flex-wrap items-end gap-3">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="log-source-table">表</label>
          <NSelect
            id="log-source-table"
            v-model:value="columnFilters.tableId"
            :options="tableOptions"
            placeholder="全部表"
            clearable
            filterable
            class="w-[240px]"
          />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="log-column">字段名</label>
          <NInput
            id="log-column"
            v-model:value="columnFilters.columnName"
            placeholder="字段名"
            clearable
            class="w-[180px]"
            @keydown.enter="search"
          >
            <template #prefix><PhMagnifyingGlass :size="14" /></template>
          </NInput>
        </div>
        <NSpace>
          <NButton type="primary" secondary @click="search">查询</NButton>
          <NButton @click="reset">重置</NButton>
        </NSpace>
      </div>
    </NCard>

    <NCard size="small">
      <NDataTable
        v-if="activeTab === 'table'"
        :columns="tableColumns"
        :data="tableRows"
        :loading="tableLoading"
        :pagination="tablePagination"
        :row-key="(row: McTableLogItem) => row.id"
        :scroll-x="1100"
        size="small"
      >
        <template #empty>
          <EmptyState
            title="还没有表变更记录"
            description="采集任务执行后，发现表注释、字段结构或索引变化时会在这里留下版本记录。"
          />
        </template>
      </NDataTable>

      <NDataTable
        v-else
        :columns="columnColumns"
        :data="columnRows"
        :loading="columnLoading"
        :pagination="columnPagination"
        :row-key="(row: McColumnLogItem) => row.id"
        :scroll-x="1180"
        size="small"
      >
        <template #empty>
          <EmptyState
            title="还没有字段变更记录"
            description="字段的注释、类型、长度、主键/可空等属性变化，会按版本记录在这里。"
          />
        </template>
      </NDataTable>
    </NCard>

    <!-- 变更详情 -->
    <NDrawer v-model:show="detailVisible" :width="620" placement="right">
      <NDrawerContent :title="detailTitle" closable>
        <div v-if="tableDetail" class="flex flex-col gap-4">
          <div class="grid grid-cols-3 gap-x-4 gap-y-3 text-[12px]">
            <div>
              <div class="qd-caption">数据库</div>
              <div>{{ tableDetail.dbName || '—' }}</div>
            </div>
            <div>
              <div class="qd-caption">版本</div>
              <div class="qd-mono">{{ tableDetail.version || '—' }}</div>
            </div>
            <div>
              <div class="qd-caption">存储大小</div>
              <div class="qd-num">{{ formatBytes(tableDetail.storageSize) }}</div>
            </div>
            <div>
              <div class="qd-caption">表注释</div>
              <div>{{ tableDetail.tableComment || '—' }}</div>
            </div>
            <div>
              <div class="qd-caption">操作人</div>
              <div>{{ tableDetail.createBy || '系统' }}</div>
            </div>
            <div>
              <div class="qd-caption">记录时间</div>
              <div class="qd-num">{{ formatDateTime(tableDetail.createTime) }}</div>
            </div>
          </div>

          <div v-if="tableDetail.remark" class="rounded-md px-3 py-2 text-[12px]" :style="{ background: 'var(--qd-bg-sunken)' }">
            {{ tableDetail.remark }}
          </div>

          <div>
            <div class="qd-caption mb-2">变更内容</div>
            <div v-if="!detailLines.length" class="text-[13px]" :style="{ color: 'var(--qd-text-secondary)' }">
              {{ detailFallback }}
            </div>
            <div v-else class="flex flex-col gap-2">
              <div v-for="line in detailLines" :key="`${line.label}-${line.text}`" class="flex items-start gap-2">
                <StatusTag :label="line.label" tone="info" />
                <span class="text-[13px] leading-[22px]">{{ line.text }}</span>
              </div>
            </div>
          </div>
        </div>

        <div v-else-if="columnDetail" class="flex flex-col gap-4">
          <div class="grid grid-cols-3 gap-x-4 gap-y-3 text-[12px]">
            <div>
              <div class="qd-caption">表</div>
              <div>{{ tableNameById.get(columnDetail.tableId as number) || '—' }}</div>
            </div>
            <div>
              <div class="qd-caption">字段</div>
              <div class="font-medium">{{ columnDetail.columnName || '—' }}</div>
            </div>
            <div>
              <div class="qd-caption">类型</div>
              <div class="qd-mono">{{ columnTypeText(columnDetail) }}</div>
            </div>
            <div>
              <div class="qd-caption">主键 / 可空</div>
              <div>{{ flagText(columnDetail.pkFlag) }} / {{ flagText(columnDetail.nullableFlag) }}</div>
            </div>
            <div>
              <div class="qd-caption">版本</div>
              <div class="qd-num">{{ columnDetail.version ? `v${columnDetail.version}` : '—' }}</div>
            </div>
            <div>
              <div class="qd-caption">记录时间</div>
              <div class="qd-num">{{ formatDateTime(columnDetail.createTime) }}</div>
            </div>
          </div>

          <div>
            <div class="qd-caption mb-2">变更内容</div>
            <div v-if="!detailLines.length" class="text-[13px]" :style="{ color: 'var(--qd-text-secondary)' }">
              {{ detailFallback }}
            </div>
            <div v-else class="flex flex-col gap-2">
              <div v-for="line in detailLines" :key="`${line.label}-${line.text}`" class="flex items-start gap-2">
                <StatusTag :label="line.label" tone="info" />
                <span class="text-[13px] leading-[22px]">{{ line.text }}</span>
              </div>
            </div>
          </div>
        </div>

        <template #footer>
          <div class="flex items-center gap-1 text-[12px]" :style="{ color: 'var(--qd-text-tertiary)' }">
            <PhClockCounterClockwise :size="14" />
            版本快照由采集任务写入，不可修改
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
