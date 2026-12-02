<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NInput,
  NSelect,
  NSpace,
  NSpin,
  NTag,
  useMessage,
  type DataTableColumns,
} from 'naive-ui'
import { PhPlay, PhDownloadSimple } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useProjectStore } from '@/stores/project'
import { listDppDataSource, type DataSourceItem } from '@/api/da/datasource'
import { executeSqlQuery } from '@/api/da/query'

/**
 * 数据查询（自助取数）
 *
 * 只允许 SELECT（后端会校验非查询关键字）；SQL 会被 AES 加密后再传，这一点已封装在 api/da/query.ts。
 * 与旧壳的区别：旧壳是"先选库→再选表→生成 SQL"，干扰多；这里直接给一个 SQL 输入框，
 * 选好数据源就能跑，结果表格下面带分页，导出留了入口。
 */
const message = useMessage()
const project = useProjectStore()

const datasources = ref<DataSourceItem[]>([])
const datasourceId = ref<number | null>(null)
const sql = ref('')
const running = ref(false)
const errorText = ref('')

const result = reactive({
  columns: [] as string[],
  rows: [] as Array<Record<string, unknown>>,
  total: 0,
  pageNum: 1,
  pageSize: 20,
  elapsedMs: 0,
})

const currentDs = computed(() => datasources.value.find((d) => d.id === datasourceId.value))

const columns = computed<DataTableColumns<Record<string, unknown>>>(() =>
  result.columns.map((col) => ({
    title: col,
    key: col,
    minWidth: 140,
    ellipsis: { tooltip: true },
    render: (row) => {
      const value = row[col]
      if (value === null || value === undefined) return '—'
      return h('span', { class: 'qd-mono text-[12px]' }, String(value))
    },
  })),
)

async function loadDatasources() {
  try {
    const res = await listDppDataSource({ pageNum: 1, pageSize: 100, projectCode: project.currentCode || undefined })
    datasources.value = res.data?.rows || []
    if (!datasourceId.value && datasources.value.length) {
      datasourceId.value = (datasources.value[0].id as number) ?? null
    }
  } catch {
    datasources.value = []
  }
}

async function run(pageNum = 1) {
  if (!datasourceId.value) {
    message.warning('请先选择数据源')
    return
  }
  const text = sql.value.trim()
  if (!text) {
    message.warning('请输入查询 SQL')
    return
  }
  running.value = true
  errorText.value = ''
  const started = performance.now()
  try {
    const res = await executeSqlQuery({
      datasourceId: datasourceId.value,
      sql: text,
      pageNum,
      pageSize: result.pageSize,
    })
    const rows = (res.data?.data as Array<Record<string, unknown>>) || []
    result.rows = rows
    result.total = Number(res.data?.total ?? rows.length)
    result.columns = rows.length ? Object.keys(rows[0]) : []
    result.pageNum = pageNum
  } catch (error) {
    result.rows = []
    result.columns = []
    result.total = 0
    errorText.value = (error as Error)?.message || '查询失败'
  } finally {
    result.elapsedMs = Math.round(performance.now() - started)
    running.value = false
  }
}

const pagination = computed(() => ({
  page: result.pageNum,
  pageSize: result.pageSize,
  itemCount: result.total,
  showSizePicker: true,
  pageSizes: [20, 50, 100],
  onChange: (page: number) => {
    result.pageNum = page
    void run(page)
  },
  onUpdatePageSize: (size: number) => {
    result.pageSize = size
    void run(1)
  },
}))

/** 结果导出为 CSV（前端直出，不打扰后端） */
function exportCsv() {
  if (!result.rows.length) return
  const header = result.columns.join(',')
  const body = result.rows
    .map((row) =>
      result.columns
        .map((col) => {
          const value = row[col]
          const text = value === null || value === undefined ? '' : String(value)
          return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
        })
        .join(','),
    )
    .join('\n')
  const blob = new Blob([`\ufeff${header}\n${body}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `query_result_${Date.now()}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

onMounted(() => {
  void loadDatasources()
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="数据查询"
      description="选一个数据源，写 SELECT 直接查；结果可翻页、可导出 CSV。只允许查询语句。"
    />

    <NCard size="small">
      <div class="flex flex-col gap-3">
        <div class="flex flex-wrap items-end gap-2">
          <div class="flex w-[260px] flex-col gap-1">
            <label class="qd-caption" for="dq-ds">数据源</label>
            <NSelect
              id="dq-ds"
              v-model:value="datasourceId"
              :options="datasources.map((d) => ({ label: d.datasourceName || String(d.id), value: d.id as number }))"
              filterable
            />
          </div>
          <span v-if="currentDs" class="qd-caption">
            {{ currentDs.datasourceType }} · {{ currentDs.ip }}:{{ currentDs.port }}
          </span>
          <div class="ml-auto flex items-center gap-2">
            <NButton :loading="running" type="primary" @click="run(1)">
              <template #icon><PhPlay :size="15" /></template>
              执行
            </NButton>
            <NButton :disabled="!result.rows.length" @click="exportCsv">
              <template #icon><PhDownloadSimple :size="15" /></template>
              导出 CSV
            </NButton>
          </div>
        </div>

        <NInput
          v-model:value="sql"
          type="textarea"
          :rows="7"
          placeholder="SELECT * FROM ods_app_customers LIMIT 100"
          class="qd-mono"
          @keydown.ctrl.enter="run(1)"
        />
        <div class="qd-caption">Ctrl + Enter 直接执行 · 只允许单条查询语句</div>
      </div>
    </NCard>

    <div
      v-if="errorText"
      class="rounded-md px-3 py-2 text-[13px]"
      :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
    >
      {{ errorText }}
    </div>

    <NCard size="small">
      <template #header>
        <div class="flex items-center gap-2">
          <span>查询结果</span>
          <NTag v-if="result.total" size="small" :bordered="false">{{ result.total }} 行</NTag>
          <span v-if="result.elapsedMs" class="qd-caption">耗时 {{ result.elapsedMs }} ms</span>
        </div>
      </template>
      <NSpin :show="running">
        <NDataTable
          v-if="result.columns.length"
          remote
          :columns="columns"
          :data="result.rows"
          :pagination="pagination"
          :scroll-x="Math.max(600, result.columns.length * 160)"
          :max-height="'calc(100vh - 460px)'"
          size="small"
          :row-key="(row: Record<string, unknown>) => String(result.rows.indexOf(row))"
        />
        <EmptyState
          v-else
          title="还没有结果"
          description="选择数据源、写上 SQL 后点「执行」（或按 Ctrl+Enter）。"
        />
      </NSpin>
    </NCard>
  </div>
</template>
