<script setup lang="ts">
import { computed, h, onMounted, reactive, ref, watch } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NInput,
  NModal,
  NSelect,
  NSpace,
  NSpin,
  NTag,
  useMessage,
  type DataTableColumns,
} from 'naive-ui'
import {
  PhArrowsClockwise,
  PhCloudArrowUp,
  PhListDashes,
  PhMagnifyingGlass,
  PhPencilSimple,
} from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useTable } from '@/composables/useTable'
import {
  getMcTable,
  listMcColumns,
  listMcTable,
  publishMcTables,
  updateMcColumnSensitiveLevel,
  updateMcTable,
  type McColumnItem,
  type McTableItem,
} from '@/api/mc/metadata'
import { listSensitiveLevels, type SensitiveLevel } from '@/api/da/security'
import { listDppDataSource, type DataSourceItem } from '@/api/da/datasource'
import { formatDateTime } from '@/utils/format'
import { looksSensitive } from '@/utils/sensitive-field'
import { useProjectStore } from '@/stores/project'

/**
 * 元数据台账（数据治理）
 *
 * 一页管完「采集到的表」到「数据资产」这道工序：
 *   状态筛选（待治理 / 已发布）→ 补全负责人与描述 → 发布 → 自动生成资产。
 * 发布后 da_asset.table_id 回连本表，资产目录里能看到来源。
 */
const message = useMessage()

/** 发布前分级用的敏感等级（字典/脱敏规则配置在「数据安全」页） */
const levels = ref<SensitiveLevel[]>([])
const levelOptions = computed(() =>
  levels.value.map((level) => ({
    label: level.sensitiveLevel || `等级 #${level.id}`,
    value: Number(level.id),
    disabled: level.onlineFlag !== '1',
  })),
)
const levelById = computed(() => new Map(levels.value.map((level) => [Number(level.id), level])))

async function loadLevels() {
  try {
    const res = await listSensitiveLevels({ pageNum: 1, pageSize: 100 })
    levels.value = res.data?.rows || []
  } catch {
    levels.value = []
  }
}

const filters = reactive({ tableName: '', datasourceId: null as number | null, status: null as string | null })
const statusOptions = [
  { label: '待治理（未发布）', value: '0' },
  { label: '已发布', value: '1' },
  // 源表已删除：保留记录可追溯，关联资产已自动下架
  { label: '已失效（源表已删除）', value: '2' },
]
const datasources = ref<DataSourceItem[]>([])
const publishing = ref(false)
const project = useProjectStore()

const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<McTableItem>(
  (query) =>
    listMcTable({
      ...(query as Parameters<typeof listMcTable>[0]),
      projectId: project.currentId ?? undefined,
      projectCode: project.currentCode || undefined,
    }) as unknown as Promise<{ rows?: McTableItem[]; total?: number }>,
  filters,
)
const checkedKeys = ref<number[]>([])
watch(
  () => project.currentId,
  () => fetch(),
)

const rowKey = (row: McTableItem) => row.id

/** 补全抽屉 */
const editor = reactive({ show: false, saving: false })
const form = reactive({
  id: null as number | null,
  tableName: '',
  tableComment: '',
  businessLeaderName: '',
  techLeaderName: '',
  safetyLevelName: '',
  description: '',
})

async function openEditor(row: McTableItem) {
  editor.show = true
  form.id = row.id
  form.tableName = row.tableName || ''
  form.tableComment = row.tableComment || ''
  form.businessLeaderName = row.businessLeaderName || ''
  form.techLeaderName = row.techLeaderName || ''
  form.safetyLevelName = row.safetyLevelName || ''
  form.description = row.description || ''
  try {
    const detail = await getMcTable(row.id)
    const data = detail.data as McTableItem | undefined
    if (data) {
      form.tableComment = data.tableComment || form.tableComment
      form.businessLeaderName = data.businessLeaderName || form.businessLeaderName
      form.techLeaderName = data.techLeaderName || form.techLeaderName
      form.safetyLevelName = data.safetyLevelName || form.safetyLevelName
      form.description = data.description || form.description
    }
  } catch {
    /* 详情拿不到时用列表行数据兜底 */
  }
}

async function saveEditor() {
  if (!form.id) return
  editor.saving = true
  try {
    await updateMcTable({
      id: form.id,
      tableComment: form.tableComment,
      description: form.description,
    })
    message.success('已保存')
    editor.show = false
    fetch()
  } catch {
    /* 错误提示由请求层统一处理 */
  } finally {
    editor.saving = false
  }
}

/** 字段清单抽屉：字段级浏览（类型/主键/可空/注释），只读——采集会按源库整体刷新字段 */
const fields = reactive({
  show: false,
  loading: false,
  tableName: '',
  keyword: '',
  rows: [] as McColumnItem[],
})
const filteredFields = computed(() => {
  const keyword = fields.keyword.trim().toLowerCase()
  if (!keyword) return fields.rows
  return fields.rows.filter((row) =>
    [row.columnName, row.columnComment, row.businessDefinition].some((text) =>
      String(text || '').toLowerCase().includes(keyword),
    ),
  )
})

/** 按页取全一张表的字段（后端单页上限 100） */
async function fetchAllColumns(tableId: number): Promise<McColumnItem[]> {
  const all: McColumnItem[] = []
  let pageNum = 1
  for (;;) {
    const res = await listMcColumns({ tableId, pageNum, pageSize: 100 })
    const pageRows = res.data?.rows || []
    all.push(...pageRows)
    const total = Number(res.data?.total ?? all.length)
    if (!pageRows.length || all.length >= total || pageNum >= 10) break
    pageNum += 1
  }
  return all
}

async function openFields(row: McTableItem) {
  fields.show = true
  fields.tableName = row.tableName || ''
  fields.keyword = ''
  fields.rows = []
  fields.loading = true
  try {
    fields.rows = await fetchAllColumns(row.id)
  } catch {
    fields.rows = []
  } finally {
    fields.loading = false
  }
}

/** 发布前给元数据字段分级；发布时这些值会复制到资产字段 */
async function bindFieldLevel(row: McColumnItem, levelId: number | null) {
  if (!row.id) return
  try {
    await updateMcColumnSensitiveLevel(row.id, levelId)
    row.safetyLevelId = levelId
    row.safetyLevelName = levelId ? levelById.value.get(levelId)?.sensitiveLevel : undefined
    message.success(levelId ? '已设置敏感等级（发布后生效）' : '已取消分级')
  } catch (error) {
    message.error((error as Error)?.message || '设置敏感等级失败')
  }
}

const fieldColumns = computed<DataTableColumns<McColumnItem>>(() => [
  {
    title: '字段名',
    key: 'columnName',
    width: 180,
    render: (row) => h('span', { class: 'qd-mono text-[12px] font-medium' }, row.columnName || '—'),
  },
  {
    title: '中文名',
    key: 'columnComment',
    width: 200,
    ellipsis: { tooltip: true },
    render: (row) => row.columnComment || '—',
  },
  {
    title: '类型',
    key: 'columnType',
    width: 150,
    render: (row) => {
      const type = row.columnType || '—'
      const length = row.columnLength ? `(${row.columnLength}${row.columnScale ? `,${row.columnScale}` : ''})` : ''
      return h('span', { class: 'qd-mono text-[12px]' }, `${type}${length}`)
    },
  },
  {
    title: '主键',
    key: 'pkFlag',
    width: 70,
    render: (row) => (row.pkFlag === '1' ? h(NTag, { size: 'small', bordered: false, type: 'info' }, { default: () => '是' }) : '—'),
  },
  {
    title: '可空',
    key: 'nullableFlag',
    width: 70,
    render: (row) => (row.nullableFlag === '1' ? '是' : row.nullableFlag === '0' ? '否' : '—'),
  },
  {
    title: '敏感等级（发布前分级）',
    key: 'safetyLevelId',
    width: 200,
    render: (row) =>
      h(NSelect, {
        value: row.safetyLevelId ? Number(row.safetyLevelId) : null,
        options: levelOptions.value,
        size: 'small',
        clearable: true,
        placeholder: '未分级',
        onUpdateValue: (value: number | null) => void bindFieldLevel(row, value),
      }),
  },
  {
    title: '业务定义',
    key: 'businessDefinition',
    minWidth: 180,
    ellipsis: { tooltip: true },
    render: (row) => row.businessDefinition || '—',
  },
])

/* ---------------- 发布前检查（分级门禁） ---------------- */
interface PublishCheck {
  tableId: number
  tableName: string
  total: number
  unclassified: number
  disabled: number
  suspicious: string[]
}

const gate = reactive({
  show: false,
  blocking: false,
  ids: [] as number[],
  checks: [] as PublishCheck[],
  unclassified: 0,
  disabled: 0,
  suspicious: [] as string[],
})

async function buildPublishCheck(tableId: number): Promise<PublishCheck> {
  const row = rows.value.find((item) => item.id === tableId)
  const columns = await fetchAllColumns(tableId)
  let unclassified = 0
  let disabled = 0
  const suspicious: string[] = []
  for (const column of columns) {
    const levelId = column.safetyLevelId ? Number(column.safetyLevelId) : null
    if (!levelId) {
      unclassified += 1
      if (looksSensitive(column.columnName)) suspicious.push(String(column.columnName))
      continue
    }
    const level = levelById.value.get(levelId)
    if (!level || level.onlineFlag !== '1') disabled += 1
  }
  return {
    tableId,
    tableName: row?.tableName || `#${tableId}`,
    total: columns.length,
    unclassified,
    disabled,
    suspicious,
  }
}

async function publish(rawIds: number[]) {
  let ids = rawIds
  if (!ids.length) return message.warning('请选择要发布的元数据表')
  // 已失效（源表已删除）的元数据不能发布：批量勾选时自动剔除并提示
  const invalidIds = rows.value.filter((row) => ids.includes(row.id) && row.status === '2').map((row) => row.id)
  if (invalidIds.length) {
    ids = ids.filter((id) => !invalidIds.includes(id))
    message.warning(`已跳过 ${invalidIds.length} 条「已失效」的元数据（源表已删除，不能发布）`)
    if (!ids.length) return
  }
  publishing.value = true
  try {
    if (!levels.value.length) await loadLevels()
    const checks: PublishCheck[] = []
    for (const id of ids) {
      checks.push(await buildPublishCheck(id))
    }
    gate.ids = ids
    gate.checks = checks
    gate.unclassified = checks.reduce((sum, item) => sum + item.unclassified, 0)
    gate.disabled = checks.reduce((sum, item) => sum + item.disabled, 0)
    gate.suspicious = checks.flatMap((item) => item.suspicious)
    gate.blocking = gate.disabled > 0 || gate.suspicious.length > 0

    if (gate.blocking) {
      gate.show = true
      return
    }
    if (gate.unclassified > 0) {
      gate.show = true
      return
    }
    await doPublish(ids)
  } catch (error) {
    message.error((error as Error)?.message || '发布前检查失败，请重试')
  } finally {
    publishing.value = false
  }
}

/** 门禁通过（或用户确认未分级后）真正调用发布 */
async function doPublish(ids: number[]) {
  const res = await publishMcTables(ids)
  const data = res.data || { created: 0, updated: 0, skipped: 0, failed: [] }
  // 说清结果：表已有资产时不会重复创建，只补关联
  if (data.created > 0) {
    message.success(
      `发布完成：新建 ${data.created} 张资产${data.updated ? `，另有 ${data.updated} 张已存在（已补关联）` : ''}${data.skipped ? `，跳过 ${data.skipped} 张` : ''}${data.failed.length ? `，失败 ${data.failed.length} 张` : ''}`,
    )
  } else if (data.updated > 0) {
    message.info(`这 ${data.updated} 张表在资产目录里已存在，已补上元数据关联与字段`)
  } else {
    message.warning(`没有可发布的表（跳过 ${data.skipped} 张，请检查数据源与表名）`)
  }
  if (data.failed?.length) {
    const reasons = Object.values(data.reasons || {})
    message.error(`发布失败 ${data.failed.length} 张：${reasons[0] || '未通过后端发布门禁'}`)
  }
  checkedKeys.value = []
  fetch()
}

async function confirmPublish() {
  const ids = [...gate.ids]
  gate.show = false
  publishing.value = true
  try {
    await doPublish(ids)
  } catch {
    /* 错误提示由请求层统一处理 */
  } finally {
    publishing.value = false
  }
}

function goClassify() {
  gate.show = false
  const first = gate.checks[0]
  const row = rows.value.find((item) => item.id === first?.tableId)
  if (row) void openFields(row)
}

const columns = computed<DataTableColumns<McTableItem>>(() => [
  // 勾选列：支持批量发布
  { type: 'selection', fixed: 'left' },
  {
    title: '表名',
    key: 'tableName',
    minWidth: 200,
    render: (row) => h('span', { class: 'font-medium' }, row.tableName || '—'),
  },
  {
    title: '注释',
    key: 'tableComment',
    minWidth: 180,
    ellipsis: { tooltip: true },
    render: (row) => row.tableComment || '—',
  },
  {
    title: '数据源',
    key: 'datasourceName',
    width: 160,
    render: (row) => row.datasourceName || `#${row.datasourceId ?? '—'}`,
  },
  {
    title: '字段数',
    key: 'columnCount',
    width: 90,
    render: (row) => h('span', { class: 'qd-num' }, String(row.columnCount ?? 0)),
  },
  {
    title: '负责人',
    key: 'businessLeaderName',
    width: 120,
    render: (row) => row.businessLeaderName || '—',
  },
  {
    title: '状态',
    key: 'status',
    width: 110,
    render: (row) =>
      h(
        NTag,
        {
          size: 'small',
          bordered: false,
          type: row.status === '1' ? 'success' : row.status === '2' ? 'error' : 'warning',
        },
        { default: () => (row.status === '1' ? '已发布' : row.status === '2' ? '已失效' : '待治理') },
      ),
  },
  {
    title: '更新时间',
    key: 'updateTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime((row as unknown as { updateTime?: string }).updateTime)),
  },
  {
    title: '操作',
    key: '__actions',
    width: 230,
    fixed: 'right',
    render: (row) => {
      const buttons = [
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => openFields(row) },
          { default: () => '字段', icon: () => h(PhListDashes, { size: 14 }) },
        ),
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => openEditor(row) },
          { default: () => '补全', icon: () => h(PhPencilSimple, { size: 14 }) },
        ),
      ]
      // 只有待治理（0）可以发布；已发布无需再发，已失效（源表已删）不能发
      if (row.status === '0') {
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, type: 'primary', onClick: () => publish([row.id]) },
            { default: () => '发布', icon: () => h(PhCloudArrowUp, { size: 14 }) },
          ),
        )
      }
      return h('div', { class: 'flex items-center gap-1' }, buttons)
    },
  },
])

onMounted(async () => {
  await Promise.all([
    listDppDataSource({ pageNum: 1, pageSize: 100 }).then((res) => (datasources.value = res.data?.rows || [])).catch(() => undefined),
    loadLevels(),
  ])
  if (project.currentId) fetch()
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="元数据台账"
      description="采集进来的表在这里治理：补全负责人/描述 → 发布 → 自动生成数据资产（资产目录可见，来源可追溯）。"
      :count="pagination.itemCount"
    >
      <template #actions>
        <NButton secondary :loading="loading" @click="fetch">
          <template #icon><PhArrowsClockwise :size="16" /></template>
          刷新
        </NButton>
        <NButton type="primary" :loading="publishing" :disabled="!checkedKeys.length" @click="publish(checkedKeys)">
          <template #icon><PhCloudArrowUp :size="16" /></template>
          发布选中（{{ checkedKeys.length }}）
        </NButton>
      </template>
    </PageHeader>

    <div
      v-if="errorText"
      class="rounded-md px-3 py-2 text-[13px]"
      :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
    >
      {{ errorText }}
      <NButton text type="primary" size="tiny" class="ml-2" @click="fetch">重试</NButton>
    </div>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="mc-name">表名</label>
          <NInput id="mc-name" v-model:value="filters.tableName" placeholder="表名 / 注释" clearable class="w-[200px]" @keydown.enter="search">
            <template #prefix><PhMagnifyingGlass :size="14" /></template>
          </NInput>
        </div>
        <div class="flex flex-col gap-1">
          <span class="qd-caption">数据源</span>
          <NSelect
            v-model:value="filters.datasourceId"
            :options="datasources.map((d) => ({ label: d.datasourceName || String(d.id), value: d.id as number }))"
            clearable
            class="w-[190px]"
          />
        </div>
        <div class="flex flex-col gap-1">
          <span class="qd-caption">状态</span>
          <NSelect v-model:value="filters.status" :options="statusOptions" placeholder="全部" clearable class="w-[170px]" />
        </div>
        <NSpace>
          <NButton type="primary" secondary @click="search">查询</NButton>
          <NButton @click="reset">重置</NButton>
        </NSpace>
      </div>
    </NCard>

    <NCard size="small">
      <NDataTable
        :columns="columns"
        :data="rows"
        :loading="loading"
        :pagination="pagination"
        :row-key="rowKey"
        v-model:checked-row-keys="checkedKeys"
        :scroll-x="1240"
        size="small"
      >
        <template #empty>
          <EmptyState title="还没有采集到元数据" description="先去「采集任务」执行一次采集，表和字段会出现在这里。" />
        </template>
      </NDataTable>
    </NCard>

    <div v-if="editor.show" class="fixed inset-0 z-40 flex items-center justify-center" :style="{ background: 'rgba(0,0,0,.35)' }" @click.self="editor.show = false">
      <NCard size="small" class="w-[520px]" title="补全元数据">
        <div class="flex flex-col gap-3 text-[13px]">
          <div>
            <div class="qd-caption mb-1">表名</div>
            <NInput :value="form.tableName" disabled />
          </div>
          <div>
            <div class="qd-caption mb-1">表注释</div>
            <NInput v-model:value="form.tableComment" placeholder="这张表存什么数据" />
          </div>
          <div>
            <div class="qd-caption mb-1">业务负责人</div>
            <NInput v-model:value="form.businessLeaderName" placeholder="可选" disabled />
          </div>
          <div>
            <div class="qd-caption mb-1">说明</div>
            <NInput v-model:value="form.description" type="textarea" :rows="3" placeholder="补充口径、使用注意事项" />
          </div>
        </div>
        <template #footer>
          <div class="flex justify-end gap-2">
            <NButton @click="editor.show = false">取消</NButton>
            <NButton type="primary" :loading="editor.saving" @click="saveEditor">保存</NButton>
          </div>
        </template>
      </NCard>
    </div>

    <!-- 字段清单：字段级浏览 + 补中文名 -->
    <NDrawer v-model:show="fields.show" :width="860" placement="right">
      <NDrawerContent :title="`字段清单 · ${fields.tableName || ''}`" closable>
        <div class="flex flex-col gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <NInput v-model:value="fields.keyword" placeholder="搜索字段名 / 中文名" clearable class="w-[240px]">
              <template #prefix><PhMagnifyingGlass :size="14" /></template>
            </NInput>
            <span class="qd-caption">
              共 {{ fields.rows.length }} 个字段<template v-if="fields.keyword">，匹配 {{ filteredFields.length }} 个</template>
            </span>
            <span class="qd-caption ml-auto">字段属性来自源库；敏感等级为人工配置，采集重建字段时会保留</span>
          </div>
          <div class="rounded-md px-3 py-2 text-[12px]" :style="{ background: 'var(--qd-bg-sunken)', color: 'var(--qd-text-secondary)' }">
            字段清单用于核对表结构；中文名以源库注释为准。敏感等级可在这里先分好，发布成资产时会带到资产字段。
          </div>
          <NSpin :show="fields.loading">
            <NDataTable
              :columns="fieldColumns"
              :data="filteredFields"
              size="small"
              :row-key="(row: McColumnItem) => row.id"
              :max-height="'calc(100vh - 300px)'"
              :scroll-x="1120"
            >
              <template #empty>
                <EmptyState compact title="没有字段" description="这张表还没有采集到字段，或搜索没有匹配项。" />
              </template>
            </NDataTable>
          </NSpin>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- 发布前检查：疑似敏感字段必须分级；普通未分级字段可确认后继续 -->
    <NModal v-model:show="gate.show" :mask-closable="false">
      <NCard size="small" class="w-[600px]" :title="gate.blocking ? '发布前检查未通过' : '发布前确认'">
        <div class="flex flex-col gap-3 text-[13px]">
          <div v-if="gate.disabled" class="rounded-md px-3 py-2" :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }">
            有 {{ gate.disabled }} 个字段引用了已停用或不存在的敏感等级。请先到「数据安全」启用等级，或重新给字段分级。
          </div>

          <div v-if="gate.suspicious.length" class="rounded-md px-3 py-2" :style="{ background: 'var(--qd-warning-bg)', color: 'var(--qd-warning)' }">
            <div class="font-medium">检测到 {{ gate.suspicious.length }} 个疑似敏感字段未分级，必须先处理：</div>
            <div class="mt-1 flex flex-wrap gap-1">
              <NTag v-for="name in gate.suspicious" :key="name" size="small" :bordered="false">{{ name }}</NTag>
            </div>
          </div>

          <div v-if="!gate.blocking && gate.unclassified" class="rounded-md px-3 py-2" :style="{ background: 'var(--qd-bg-sunken)' }">
            共 {{ gate.unclassified }} 个字段尚未分级。发布后仍可在资产详情补分级，但建议现在处理。
          </div>

          <div class="qd-caption">
            检查范围：{{ gate.checks.length }} 张表 / {{ gate.checks.reduce((sum, item) => sum + item.total, 0) }} 个字段；
            发布时会把这里的敏感等级复制到资产字段。
          </div>
        </div>
        <template #footer>
          <div class="flex justify-end gap-2">
            <NButton @click="gate.show = false">取消</NButton>
            <NButton v-if="gate.blocking" type="primary" @click="goClassify">去分级</NButton>
            <NButton v-else type="primary" :loading="publishing" @click="confirmPublish">仍然发布</NButton>
          </div>
        </template>
      </NCard>
    </NModal>
  </div>
</template>
