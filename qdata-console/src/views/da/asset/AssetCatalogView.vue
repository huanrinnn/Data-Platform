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
  NRadioButton,
  NRadioGroup,
  NSelect,
  NSpace,
  NSpin,
  NSwitch,
  NTabPane,
  NTabs,
  NTag,
  NTree,
  useDialog,
  useMessage,
  type DataTableColumns,
  type SelectOption,
  type TreeOption,
} from 'naive-ui'
import { PhMagnifyingGlass, PhArrowsClockwise, PhEye, PhPencilSimple, PhPlus, PhTrash } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import AssetQualityPanel from '@/views/da/asset/AssetQualityPanel.vue'
import { listDataDomain, listDataLayer, listThemeDomain } from '@/api/dm/modeling'
import { listTag, setAssetTags } from '@/api/att/tag'
import type { TagItem } from '@/api/att/tag'
import { listSensitiveLevels, updateColumnSensitiveLevel, type SensitiveLevel } from '@/api/da/security'
import { maskValue } from '@/utils/mask'
import { mergeTagIds } from '@/utils/tagging'
import StatusTag from '@/components/StatusTag.vue'
import EmptyState from '@/components/EmptyState.vue'
import AssetCreateDrawer from './AssetCreateDrawer.vue'
import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'
import { useTable } from '@/composables/useTable'
import { useProjectStore } from '@/stores/project'
import { listDppDataSource, type DataSourceItem } from '@/api/da/datasource'
import { bindColumnDataElem, listAssetColumnRels, listDataElemRules, listDataElems, type DataElem } from '@/api/da/dataElem'
import { QUALITY_RULE_TYPES, buildQualityRule } from '@/api/dpp/quality'
import {
  deleteAsset,
  getAsset,
  getAssetLineage,
  listAssetColumns,
  listAssetOperateLogs,
  listAssetPage,
  previewAssetData,
  type AssetOperateLog,
  type AssetTreeNode,
  type DaAsset,
  type DaAssetColumn,
} from '@/api/da/asset'

/**
 * 资产目录（原「资产地图」）。
 *
 * 设计取舍：旧壳是"画布式地图 + 三套视图"，新手一进来不知道从哪点。
 * 新页面按"找数据"这条主线组织：左边分类树（业务分类/数据域/主题域可切换）→ 中间列表 → 右边详情。
 */
const message = useMessage()
const project = useProjectStore()
const createDrawer = ref(false)
const editingAssetId = ref<number | null>(null)

/** 资产状态：0=草稿 2=已发布（实测 PUT /da/asset 传 status 即可切换） */
async function togglePublish(row: DaAsset) {
  if (!row.id) return
  const next = row.status === '2' ? '0' : '2'
  try {
    await request.put<AjaxResult>('/da/asset', { ...row, status: next })
    message.success(next === '2' ? '已发布' : '已转为草稿')
    void fetch()
  } catch (error) {
    message.error((error as Error)?.message || (next === '2' ? '发布失败' : '撤回失败'))
  }
}

function openEdit(row: DaAsset) {
  editingAssetId.value = row.id ?? null
  createDrawer.value = true
}
const dialog = useDialog()

// ---------- 标准数据元（一个数据元可被多个字段绑定） ----------
const dataElems = ref<DataElem[]>([])
/** columnId → 已绑定的关系（含数据元 id 与名称） */
const columnElemMap = ref<Record<string, { relId?: number; dataElemId: number; name: string }>>({})

const dataElemOptions = computed(() =>
  dataElems.value.map((item) => ({
    label: `${item.name || item.engName || item.id}${item.engName ? `（${item.engName}）` : ''}`,
    value: Number(item.id),
  })),
)

async function loadDataElems() {
  try {
    const res = await listDataElems()
    dataElems.value = res.data || []
  } catch {
    dataElems.value = []
  }
}

async function loadColumnRels(assetId: number) {
  columnElemMap.value = {}
  try {
    const res = await listAssetColumnRels(assetId)
    const map: Record<string, { relId?: number; dataElemId: number; name: string }> = {}
    for (const rel of res.data?.rows || []) {
      const elemId = Number(rel.dataElemId ?? 0)
      if (!elemId || !rel.columnName) continue
      const elem = dataElems.value.find((e) => Number(e.id) === elemId)
      map[String(rel.columnName)] = {
        relId: rel.id,
        dataElemId: elemId,
        name: String(elem?.name || elem?.engName || elemId),
      }
    }
    columnElemMap.value = map
  } catch {
    columnElemMap.value = {}
  }
}

/** 给某个字段绑定数据元 */
/** 每个数据元预设的规则名（用于 P2 展示 + P3 生成任务） */
const elemRulesMap = ref<Record<number, Array<Record<string, unknown>>>>({})
const generating = ref(false)

async function loadElemRules(elemIds: number[]) {
  for (const id of elemIds) {
    if (elemRulesMap.value[id]) continue
    try {
      const res = await listDataElemRules(id)
      elemRulesMap.value = { ...elemRulesMap.value, [id]: res.data?.rows || [] }
    } catch {
      elemRulesMap.value = { ...elemRulesMap.value, [id]: [] }
    }
  }
}

/** 数据元规则名拼接（绑定行下方展示） */
function rulesTextFor(elemId?: number): string {
  if (!elemId) return ''
  const rules = elemRulesMap.value[elemId] || []
  const names = rules.map((r) => String(r.ruleName || r.name || r.ruleCode || '')).filter(Boolean)
  return names.slice(0, 3).join(' / ')
}

/** 按已绑定数据元的规则，一键生成质量任务 */
async function generateQualityTask() {
  const asset = detail.asset
  if (!asset?.id) return
  const bound = Object.entries(columnElemMap.value)
  if (!bound.length) {
    message.warning('还没有字段绑定数据元')
    return
  }
  generating.value = true
  try {
    await loadElemRules([...new Set(bound.map(([, v]) => v.dataElemId))])
    const rules: Array<Record<string, unknown>> = []
    for (const [columnName, info] of bound) {
      for (const rule of elemRulesMap.value[info.dataElemId] || []) {
        // 只保留"能算对"的规则：后端对缺参数的规则会写 problem_total=-1（哨兵值），
        // 汇总后就会出现"问题数据 -13 条"这种负数。这里按支持的类型补齐参数后再下发。
        const code = String(rule.ruleCode || '')
        // 实测：只有"字段非空"能在不带额外参数的情况下算对（total=行数, problem=真实条数）。
        // 唯一/长度/枚举/日期等规则执行器仍会写 problem_total=-1，导致汇总出负数、得分>100。
        // 这里先只下发改动最小、结果可信的 NON-NULL，其余规则等确认参数格式后再放开。
        if (code !== 'NOT_NULL_VALIDATION') continue
        rules.push({
          name: `${columnName}_${rule.ruleName || rule.ruleCode}`,
          ruleCode: String(rule.ruleCode || 'NOT_NULL_VALIDATION'),
          ruleName: String(rule.ruleName || rule.ruleCode || '校验'),
          ruleType: String(rule.ruleCode || 'NOT_NULL_VALIDATION'),
          dimensionType: String(rule.dimensionType || '1'),
          warningLevel: '2',
          status: '1',
          evaColumn: columnName,
          objName: `资产质量_${asset.tableName}`,
          tableName: String(asset.tableName || ''),
          datasourceId: Number(asset.datasourceId ?? 0) || undefined,
          rule: buildQualityRule(code as never, [columnName], {}),
        })
      }
    }
    if (!rules.length) {
      message.warning('绑定的数据元上还没有预设规则')
      return
    }
    await request.post<AjaxResult>('/dpp/qualityTask', {
      taskName: `${asset.name || asset.tableName}_数据元稽核`,
      status: '0',
      priority: 'medium',
      workerGroup: 'default',
      strategy: 'PARALLEL',
      cycle: '0 0 2 * * ?',
      projectId: project.currentId ?? undefined,
      projectCode: project.currentCode || undefined,
      dppQualityTaskObjSaveReqVO: [
        { name: `资产质量_${asset.tableName}`, datasourceId: Number(asset.datasourceId ?? 0), tableName: String(asset.tableName || '') },
      ],
      dppQualityTaskEvaluateSaveReqVO: rules,
    })
    message.success(`已生成质量任务（${rules.length} 条规则），可到「数据资产 → 数据质量」查看`)
  } catch (error) {
    message.error((error as Error)?.message || '生成质量任务失败')
  } finally {
    generating.value = false
  }
}

async function onBindDataElem(columnName: string, dataElemId: number | null) {
  const asset = detail.asset
  if (!asset?.id || !dataElemId) return
  try {
    // 后端 DP_DATA_ELEM_ASSET_REL.column_id 是 NOT NULL，必须带上资产字段主键
    const column = detail.columns.find((c) => String(c.columnName || '') === columnName)
    if (!column?.id) {
      message.error('取不到该字段的 id，请重新打开详情后再试')
      return
    }
    await bindColumnDataElem({
      dataElemId,
      assetId: asset.id,
      tableName: String(asset.tableName || ''),
      columnId: Number(column.id),
      columnName,
    })
    message.success('已绑定数据元')
    await loadColumnRels(asset.id)
  } catch (error) {
    message.error((error as Error)?.message || '绑定失败')
  }
}

/** 删除资产（物理删除 dpp 资产记录，不影响底层库表） */
function onDelete(row: DaAsset) {
  dialog.warning({
    title: '删除资产',
    content: `确认删除资产「${row.name || row.tableName}」？只删除资产登记信息，不会动底层数据库里的表。`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      if (!row.id) return
      try {
        await deleteAsset(row.id)
        message.success('已删除')
        void fetch()
      } catch (error) {
        message.error((error as Error)?.message || '删除失败')
      }
    },
  })
}

const statusFilterOptions = [
  { label: '已上架', value: '2' },
  { label: '已下架', value: '0' },
]

// ---------- 筛选 ----------
const filters = reactive({
  keyword: '',
  dataDomainId: null as number | null,
  datasourceId: null as number | null,
  dataLayerId: null as number | null,
  datasourceCategoryId: null as number | null,
  themeDomainId: null as number | null,
  tagIdList: null as number[] | null,
  // 上下架：默认只看已上架；下架的资产可在「已下架」里找回并重新上架
  status: '2' as string | null,
})


const datasources = ref<DataSourceItem[]>([])

/**
 * 资产树：只有「数据域」一棵（业务边界）。
 * 原来的三棵树（业务分类 / 数据域 / 主题域）里两棵标签与后端不符、过滤参数也接错，
 * 轻量编目阶段统一收敛为一棵；主题域与数仓分层做顶部下拉筛选。
 */
/** 左侧树支持两种浏览方式：按业务（数据域）/ 按数仓分层 */
const treeView = ref<'domain' | 'layer'>('domain')
const domainNodes = ref<AssetTreeNode[]>([])
const layerNodes = ref<AssetTreeNode[]>([])
const treeLoading = ref(false)
const selectedNode = ref<AssetTreeNode | null>(null)

const currentTree = computed<AssetTreeNode[]>(() =>
  treeView.value === 'layer' ? layerNodes.value : domainNodes.value,
)
const treeViewLabel = computed(() => (treeView.value === 'layer' ? '数仓分层' : '数据域'))

function toTreeOptions(nodes: AssetTreeNode[]): TreeOption[] {
  return nodes.map((node) => ({
    key: String(node.id ?? node.name ?? ''),
    label: node.name || '未命名',
    children: node.children?.length ? toTreeOptions(node.children) : undefined,
    raw: node,
  }))
}

const treeOptions = computed(() => toTreeOptions(currentTree.value))

/** 左侧树：数据域（业务维度）+ 数仓分层（技术维度），可切换 */
async function loadTree() {
  treeLoading.value = true
  try {
    const [domainRes, themeRes, layerRes] = await Promise.all([
      listDataDomain({ pageNum: 1, pageSize: 200 }).catch(() => null),
      listThemeDomain().catch(() => null),
      listDataLayer({ pageNum: 1, pageSize: 200 }).catch(() => null),
    ])
    const domainRows = (domainRes?.data?.rows || []).filter((item) => item.validFlag !== false)
    const themeRows = (themeRes?.data || []).filter((item) => item.validFlag !== false)
    domainNodes.value = domainRows.map((domain) => {
      const children = themeRows.filter((theme) => theme.dataDomainId === domain.id)
      return {
        id: domain.id,
        name: domain.name,
        // 主题域节点用 themeId 标记，选中时按主题域过滤
        children: children.length
          ? children.map((theme) => ({ id: theme.id, name: theme.name, themeId: theme.id }))
          : undefined,
      }
    })
    layerNodes.value = (layerRes?.data?.rows || [])
      .filter((item) => item.validFlag !== false)
      .map((item) => ({ id: item.id, name: item.name, children: undefined }))
  } catch {
    domainNodes.value = []
    layerNodes.value = []
  } finally {
    treeLoading.value = false
  }
}

/** 标签下拉（标签是横切维度，多选；主题域/分层都已由左侧树承担） */
const tags = ref<TagItem[]>([])
const tagOptions = computed(() => tags.value.map((item) => ({ label: item.name || String(item.id), value: item.id })))
async function loadClassificationOptions() {
  const tagRes = await listTag({ pageNum: 1, pageSize: 200 }).catch(() => null)
  tags.value = (tagRes?.data?.rows || []).filter((item) => item.validFlag !== false)
}

/** 列表接口给的是数组，部分旧接口给逗号串——统一成数组渲染 */
function tagNameList(row: DaAsset): string[] {
  const raw = row.tagNames as unknown
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean)
  return String(raw || '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
}

/** tagIds 偶发是字符串数组；缺失时用名称反查，保证编辑标签能回填 */
function tagIdsOf(row: DaAsset): number[] {
  const raw = row.tagIds
  if (Array.isArray(raw) && raw.length) {
    return raw.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0)
  }
  const names = tagNameList(row)
  return names
    .map((name) => tags.value.find((tag) => tag.name === name)?.id)
    .filter((id): id is number => typeof id === 'number')
}

/* ---------------- 打标（单个 / 批量） ---------------- */
const checkedKeys = ref<number[]>([])
const tagEditor = reactive({
  show: false,
  saving: false,
  batch: false,
  mode: 'append' as 'append' | 'replace',
  tagIds: [] as number[],
  row: null as DaAsset | null,
})

function openTagEditor(row: DaAsset) {
  tagEditor.batch = false
  tagEditor.row = row
  tagEditor.mode = 'replace'
  tagEditor.tagIds = tagIdsOf(row)
  tagEditor.show = true
}

function openBatchTagEditor() {
  if (!checkedKeys.value.length) return message.warning('先勾选要打标的资产')
  tagEditor.batch = true
  tagEditor.row = null
  tagEditor.mode = 'append'
  tagEditor.tagIds = []
  tagEditor.show = true
}

function tagNamesOfIds(ids: number[]): string[] {
  return ids
    .map((id) => tags.value.find((tag) => tag.id === id)?.name)
    .filter((name): name is string => !!name)
}

async function saveTags() {
  if (!tagEditor.batch && !tagEditor.row?.id) return
  tagEditor.saving = true
  try {
    if (!tagEditor.batch && tagEditor.row) {
      const row = tagEditor.row
      const ids = [...tagEditor.tagIds]
      await setAssetTags(row.id as number, ids)
      row.tagIds = ids
      row.tagNames = tagNamesOfIds(ids)
      if (detail.asset?.id === row.id) {
        detail.asset = { ...detail.asset, tagIds: ids, tagNames: tagNamesOfIds(ids) }
      }
      message.success(ids.length ? '标签已更新' : '已清空标签')
      // 列表行与详情可能是两个对象，刷新一次保证标签列同步
      void fetch()
    } else {
      const targets = rows.value.filter((row) => row.id && checkedKeys.value.includes(row.id))
      let updated = 0
      let failed = 0
      for (const row of targets) {
        const current = tagIdsOf(row)
        const ids = mergeTagIds(current, tagEditor.tagIds, tagEditor.mode)
        try {
          await setAssetTags(row.id as number, ids)
          updated += 1
        } catch {
          failed += 1
        }
      }
      if (failed) message.warning(`已更新 ${updated} 个资产，${failed} 个失败`)
      else message.success(`已为 ${updated} 个资产更新标签`)
      checkedKeys.value = []
      fetch()
    }
    tagEditor.show = false
  } catch (error) {
    message.error((error as Error)?.message || '保存标签失败')
  } finally {
    tagEditor.saving = false
  }
}

/* ---------------- 敏感等级（字段分级） ---------------- */
const sensitiveLevels = ref<SensitiveLevel[]>([])
const levelOptions = computed(() =>
  sensitiveLevels.value.map((level) => ({
    label: level.sensitiveLevel || `等级 #${level.id}`,
    value: Number(level.id),
    disabled: level.onlineFlag !== '1',
  })),
)
const levelById = computed(() => new Map(sensitiveLevels.value.map((level) => [Number(level.id), level])))

async function loadSensitiveLevels() {
  try {
    const res = await listSensitiveLevels({ pageNum: 1, pageSize: 100 })
    sensitiveLevels.value = res.data?.rows || []
  } catch {
    sensitiveLevels.value = []
  }
}

function levelOfColumn(row: DaAssetColumn): SensitiveLevel | undefined {
  const id = Number(row.sensitiveLevelId ?? 0)
  return id ? levelById.value.get(id) : undefined
}

async function onBindSensitiveLevel(row: DaAssetColumn, levelId: number | null) {
  if (!row.id) return
  try {
    await updateColumnSensitiveLevel(row.id, levelId)
    row.sensitiveLevelId = levelId == null ? null : String(levelId)
    row.sensitiveLevelName = levelId ? levelById.value.get(levelId)?.sensitiveLevel : undefined
    message.success(levelId ? '已设置敏感等级' : '已取消分级')
  } catch (error) {
    message.error((error as Error)?.message || '更新敏感等级失败')
  }
}

function onTreeSelect(keys: Array<string | number>) {
  const key = String(keys[0] ?? '')
  const find = (nodes: AssetTreeNode[]): AssetTreeNode | null => {
    for (const node of nodes) {
      if (String(node.id ?? '') === key) return node
      const hit = node.children?.length ? find(node.children) : null
      if (hit) return hit
    }
    return null
  }
  selectedNode.value = find(currentTree.value)
  applyTreeFilter()
}

/** 树节点 → 过滤条件：业务树按数据域/主题域，技术树按数仓分层（三者互斥） */
function applyTreeFilter() {
  const node = selectedNode.value as (AssetTreeNode & { themeId?: number }) | null
  filters.dataDomainId = null
  filters.themeDomainId = null
  filters.dataLayerId = null
  if (!node?.id) {
    search()
    return
  }
  if (treeView.value === 'layer') {
    filters.dataLayerId = Number(node.id)
  } else if (node.themeId) {
    filters.themeDomainId = Number(node.themeId)
  } else {
    filters.dataDomainId = Number(node.id)
  }
  search()
}

/** 切换树视图时清空选中与对应过滤 */
function switchTreeView(view: 'domain' | 'layer') {
  treeView.value = view
  selectedNode.value = null
  filters.dataDomainId = null
  filters.dataLayerId = null
  search()
}

// ---------- 列表 ----------
const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<DaAsset>(
  (query) =>
    listAssetPage({
      ...(query as Record<string, unknown>),
      status: filters.status || undefined,
      projectId: project.currentId ?? undefined,
      projectCode: project.currentCode || undefined,
      keyword: filters.keyword || undefined,
      dataDomainId: filters.dataDomainId ?? undefined,
      datasourceId: filters.datasourceId ?? undefined,
      dataLayerId: filters.dataLayerId ?? undefined,
      datasourceCategoryId: filters.datasourceCategoryId ?? undefined,
      themeDomainId: filters.themeDomainId ?? undefined,
      tagIdList: filters.tagIdList || undefined,
    }) as unknown as Promise<{ rows?: DaAsset[]; total?: number }>,
  filters,
)

const rowKey = (row: DaAsset) => row.id as number

// 资产按项目隔离：切换顶栏项目后重新取资产和数据源
watch(
  () => project.currentId,
  () => {
    fetch()
    listDppDataSource({ pageNum: 1, pageSize: 100, projectCode: project.currentCode || undefined })
      .then((res) => (datasources.value = res.data?.rows || []))
      .catch(() => (datasources.value = []))
  },
)

// 翻页/刷新后清空勾选：批量打标只作用于当前页，避免跨页误操作
watch(
  () => rows.value,
  () => {
    checkedKeys.value = []
  },
)

const statusOptions: SelectOption[] = [
  { label: '已发布', value: '2' },
  { label: '待审核', value: '1' },
]

const columns = computed<DataTableColumns<DaAsset>>(() => [
  // 勾选列：批量打标
  { type: 'selection', fixed: 'left', width: 40 },
  {
    title: '资产名称',
    key: 'name',
    // 名称 + 表名两行都用小字号，170px 足够；之前 240px 长了一大截
    width: 170,
    fixed: 'left',
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium', style: 'color: var(--qd-text-primary)' }, row.name || '—'),
        h(
          'span',
          { class: 'qd-mono text-[11px]', style: 'color: var(--qd-text-tertiary)' },
          row.tableName || '',
        ),
      ]),
  },
  {
    title: '分层',
    key: 'dataLayerName',
    width: 110,
    render: (row) => row.dataLayerName || '—',
  },
  {
    // 业务维度只展示「数据域 / 主题域」；业务分类已停止使用，不再出现在列表里
    title: '数据域 / 主题域',
    key: 'dataDomainName',
    width: 200,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'text-[12px]' }, row.dataDomainName || '—'),
        h('span', { class: 'qd-caption' }, row.themeDomainName || ''),
      ]),
  },
  {
    title: '标签',
    key: 'tagNames',
    width: 200,
    render: (row) => {
      const names = tagNameList(row)
      if (!names.length) return '—'
      return h(
        'div',
        { class: 'flex flex-wrap gap-1' },
        names.map((name) => h(NTag, { size: 'tiny', bordered: false, type: 'info' }, { default: () => name })),
      )
    },
  },
  {
    title: '数据源',
    key: 'datasourceId',
    width: 150,
    render: (row) => datasources.value.find((d) => d.id === row.datasourceId)?.datasourceName || `#${row.datasourceId ?? '—'}`,
  },
  {
    title: '行数 / 字段数',
    key: 'dataCount',
    width: 140,
    render: (row) =>
      h('span', { class: 'qd-num text-[12px]' }, `${row.dataCount ?? 0} / ${row.fieldCount ?? 0}`),
  },
  {
    title: '状态',
    key: 'status',
    width: 100,
    render: (row) =>
      h(StatusTag, {
        label: row.status === '2' ? '已发布' : row.status === '1' ? '待审核' : '草稿',
        tone: row.status === '2' ? 'success' : 'warning',
      }),
  },
  {
    title: '负责人',
    key: 'createBy',
    width: 110,
    render: (row) => row.createBy || '—',
  },
  {
    title: '操作',
    key: '__actions',
    width: 150,
    fixed: 'right',
    render: (row) =>
      h('div', { class: 'flex items-center gap-1' }, [
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => openDetail(row) },
          { default: () => '详情', icon: () => h(PhEye, { size: 14 }) },
        ),
        h(
          NButton,
          {
            size: 'tiny',
            quaternary: true,
            type: row.status === '2' ? 'default' : 'primary',
            onClick: () => togglePublish(row),
          },
          { default: () => (row.status === '2' ? '撤回' : '发布') },
        ),
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => openEdit(row) },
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

// ---------- 详情 ----------
const detail = reactive({
  show: false,
  loading: false,
  asset: null as DaAsset | null,
  columns: [] as DaAssetColumn[],
  /** 详情页签：字段 / 样例数据 / 操作日志 */
  tab: 'columns' as 'columns' | 'preview' | 'logs' | 'quality' | 'lineage',
  previewColumns: [] as Array<{ label: string; key: string }>,
  previewRows: [] as Array<Record<string, unknown>>,
  previewTotal: 0,
  previewLoading: false,
  previewError: '',
  logs: [] as AssetOperateLog[],
  logsLoading: false,
  lineage: null as unknown,
  lineageLoading: false,
})

/** 样例数据按字段敏感等级脱敏展示（查询链路本身还没做脱敏，这里先兜住界面） */
const maskedPreviewRows = computed(() => {
  const masks = new Map<string, SensitiveLevel>()
  for (const column of detail.columns) {
    const level = levelOfColumn(column)
    if (level && column.columnName) masks.set(String(column.columnName), level)
  }
  if (!masks.size) return detail.previewRows
  return detail.previewRows.map((row) => {
    const next: Record<string, unknown> = { ...row }
    masks.forEach((level, name) => {
      const value = next[name]
      if (value !== null && value !== undefined) next[name] = maskValue(String(value), level)
    })
    return next
  })
})
const maskedColumnCount = computed(() => {
  const keys = new Set(detail.previewColumns.map((column) => column.key))
  return detail.columns.filter(
    (column) => !!column.columnName && keys.has(String(column.columnName)) && !!levelOfColumn(column),
  ).length
})

/** 拉样例数据（后端要求必须带分页参数） */
async function loadPreview() {
  const id = detail.asset?.id
  if (!id) return
  detail.previewLoading = true
  try {
    const res = await previewAssetData({ id, pageNum: 1, pageSize: 5 })
    // 后端 columns 元素形如 { field, en, cn }：label 用于表头，key 用于取值
    const rawColumns = (res.data?.columns || []) as Array<{ field?: string; en?: string; cn?: string } | string>
    detail.previewColumns = rawColumns
      .map((col) => {
        if (typeof col === 'string') return { label: col, key: col }
        const key = col.field || col.en || ''
        return { label: col.cn || key, key }
      })
      .filter((col) => col.key)
    detail.previewRows = (res.data?.tableData || []) as Array<Record<string, unknown>>
    detail.previewTotal = Number(res.data?.total ?? 0)
    detail.previewError = ''
  } catch (error) {
    detail.previewColumns = []
    detail.previewRows = []
    detail.previewTotal = 0
    detail.previewError = (error as Error)?.message || '读取样例数据失败'
  } finally {
    detail.previewLoading = false
  }
}

async function loadLogs() {
  const id = detail.asset?.id
  if (!id) return
  detail.logsLoading = true
  try {
    const res = await listAssetOperateLogs({ assetId: id, pageNum: 1, pageSize: 20 })
    detail.logs = res.data?.rows || []
  } catch {
    detail.logs = []
  } finally {
    detail.logsLoading = false
  }
}

async function loadLineage() {
  const id = detail.asset?.id
  if (!id) return
  detail.lineageLoading = true
  try {
    const res = await getAssetLineage(id)
    detail.lineage = res.data ?? null
  } catch {
    detail.lineage = null
  } finally {
    detail.lineageLoading = false
  }
}

/** 血缘视图：把 currentTable / tasks / tables 整理成「上游 → 任务 → 下游」两段 */
const lineageView = computed(() => {
  const data = detail.lineage as
    | {
        currentTable?: { tableName?: string }
        tasks?: Array<Record<string, unknown>>
        tables?: Array<Record<string, unknown>>
        rels?: Array<{ type?: string; properties?: { tableName?: string } }>
      }
    | null
  if (!data) return { upstream: [], downstream: [], tasks: [] as Array<Record<string, unknown>> }
  const current = data.currentTable?.tableName || ''
  const tasks = data.tasks || []
  const rels = data.rels || []
  const upstream: string[] = []
  const downstream: string[] = []
  // 上下游以关系为准：TABLE_TO_TASK 指向任务（上游表），TASK_TO_TABLE 从任务指出（下游表）
  for (const rel of rels) {
    const name = String(rel.properties?.tableName || '')
    if (!name || name === current) continue
    if (rel.type === 'TABLE_TO_TASK' && !upstream.includes(name)) upstream.push(name)
    if (rel.type === 'TASK_TO_TABLE' && !downstream.includes(name)) downstream.push(name)
  }
  if (!upstream.length && !downstream.length) {
    const related = (data.tables || [])
      .map((item) => String(item.tableName || ''))
      .filter((name) => name && name !== current)
    upstream.push(...related)
  }
  return { upstream, downstream, tasks }
})

function onDetailTabChange(tab: string) {
  detail.tab = tab as typeof detail.tab
  if (tab === 'preview' && !detail.previewColumns.length) void loadPreview()
  if (tab === 'logs' && !detail.logs.length) void loadLogs()
  if (tab === 'lineage' && !detail.lineage) void loadLineage()
  // 质量面板自己按表名加载，切到该页签时组件才挂载
}

async function openDetail(row: DaAsset) {
  detail.show = true
  detail.loading = true
  detail.asset = row
  detail.columns = []
  detail.tab = 'columns'
  detail.previewColumns = []
  detail.previewRows = []
  detail.previewTotal = 0
  detail.logs = []
  detail.lineage = null
  try {
    const [full, cols] = await Promise.all([
      row.id ? getAsset(row.id).catch(() => null) : Promise.resolve(null),
      row.id ? listAssetColumns(row.id).catch(() => null) : Promise.resolve(null),
    ])
    detail.asset = (full?.data as DaAsset) || row
    detail.columns = (cols?.data as DaAssetColumn[]) || []
    // 数据元下拉 + 该资产已绑定的字段关系
    if (!dataElems.value.length) await loadDataElems()
    if (row.id) await loadColumnRels(row.id)
  } finally {
    detail.loading = false
  }
}

const columnTable = computed<DataTableColumns<DaAssetColumn>>(() => [
  { title: '字段', key: 'columnName', minWidth: 140, render: (row) => row.columnName || '—' },
  // 中文名/描述/敏感等级在库里大多是 null：显示"未填/未分级"比一片"—"更像"还没配置"而不是"页面坏了"
  { title: '中文名', key: 'columnComment', width: 140, render: (row) => row.columnComment || '未填' },
  {
    title: '类型',
    key: 'columnType',
    width: 130,
    render: (row) =>
      row.columnLength ? `${row.columnType}(${row.columnLength}${row.columnScale ? ',' + row.columnScale : ''})` : row.columnType || '—',
  },
  { title: '主键', key: 'pkFlag', width: 70, render: (row) => (row.pkFlag === '1' ? '是' : '否') },
  {
    title: '可空',
    key: 'nullableFlag',
    width: 70,
    render: (row) => (row.nullableFlag === '0' ? '否' : '是'),
  },
  {
    title: '敏感等级',
    key: 'sensitiveLevelId',
    width: 160,
    // 分级直接落到 da_asset_column.sensitive_level_id；走独立接口，不改数据元关系
    render: (row) =>
      h(NSelect, {
        value: row.sensitiveLevelId ? Number(row.sensitiveLevelId) : null,
        options: levelOptions.value,
        size: 'small',
        clearable: true,
        placeholder: '未分级',
        onUpdateValue: (value: number | null) => void onBindSensitiveLevel(row, value),
      }),
  },
  {
    title: '脱敏效果',
    key: '__mask',
    width: 150,
    render: (row) => {
      const level = levelOfColumn(row)
      if (!level) return h('span', { class: 'qd-caption' }, '—')
      return h('span', { class: 'qd-mono text-[12px]' }, maskValue('13800138000', level))
    },
  },
  {
    title: '标准数据元',
    key: '__dataElem',
    width: 200,
    // 一个数据元可被多个字段绑定：每个字段单独选，选到同一个数据元即可
    render: (row) => {
      const name = String(row.columnName || '')
      const bound = columnElemMap.value[name]
      return h(NSelect, {
        value: bound?.dataElemId ?? null,
        options: dataElemOptions.value,
        size: 'small',
        filterable: true,
        clearable: true,
        placeholder: '绑定数据元',
        onUpdateValue: (value: number | null) => void onBindDataElem(name, value),
      })
    },
  },
  { title: '描述', key: 'description', minWidth: 160, render: (row) => row.description || '未填' },
])

onMounted(async () => {
  void loadClassificationOptions()
  void loadSensitiveLevels()
  await Promise.all([
    listDppDataSource({ pageNum: 1, pageSize: 100, projectCode: project.currentCode || undefined })
      .then((res) => (datasources.value = res.data?.rows || []))
      .catch(() => (datasources.value = [])),
    loadTree(),
  ])
  // 资产按项目隔离：没有当前项目时不请求，避免短暂看到全量
  if (project.currentId) fetch()
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="资产目录"
      description="按业务分类、数据域或主题域找到需要的表，点详情看字段、数据量与负责人。"
      :count="pagination.itemCount"
    >
      <template #actions>
        <NSpace :size="8">
          <NButton :loading="loading" @click="fetch">
            <template #icon><PhArrowsClockwise :size="15" /></template>
            刷新
          </NButton>
          <NButton secondary :disabled="!checkedKeys.length" @click="openBatchTagEditor">
            批量打标{{ checkedKeys.length ? `（${checkedKeys.length}）` : '' }}
          </NButton>
          <NButton type="primary" @click="editingAssetId = null; createDrawer = true">
            <template #icon><PhPlus :size="15" /></template>
            新建资产
          </NButton>
        </NSpace>
      </template>
    </PageHeader>

    <div class="flex items-start gap-4">
      <!-- 左侧：分类树 -->
      <NCard size="small" class="w-[260px] shrink-0">
        <div class="mb-2 flex items-center gap-1">
          <NButton
            v-for="item in [
              { key: 'domain', label: '按数据域' },
              { key: 'layer', label: '按数仓分层' },
            ]"
            :key="item.key"
            size="tiny"
            :type="treeView === item.key ? 'primary' : 'default'"
            :secondary="treeView === item.key"
            @click="switchTreeView(item.key as 'domain' | 'layer')"
          >
            {{ item.label }}
          </NButton>
          <NButton size="tiny" quaternary class="ml-auto" @click="() => { selectedNode = null; applyTreeFilter() }">全部</NButton>
        </div>
        <NSpin :show="treeLoading">
          <NTree
            block-line
            :data="treeOptions"
            :selected-keys="selectedNode?.id ? [String(selectedNode.id)] : []"
            @update:selected-keys="onTreeSelect"
          />
        </NSpin>
      </NCard>

      <!-- 右侧：列表 -->
      <div class="flex min-w-0 flex-1 flex-col gap-3">
        <NCard size="small">
          <div class="flex flex-wrap items-end gap-2">
            <div class="flex flex-col gap-1">
              <label class="qd-caption" for="asset-kw">关键字</label>
              <NInput
                id="asset-kw"
                v-model:value="filters.keyword"
                placeholder="任务名/表名/描述"
                clearable
                class="w-[220px]"
                @keydown.enter="search"
              >
                <template #prefix><PhMagnifyingGlass :size="14" /></template>
              </NInput>
            </div>
            <div class="flex flex-col gap-1">
              <span class="qd-caption">标签</span>
              <NSelect
                v-model:value="filters.tagIdList"
                :options="tagOptions"
                placeholder="全部"
                multiple
                clearable
                class="w-[220px]"
              />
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
              <span class="qd-caption">上下架</span>
              <NSelect
                v-model:value="filters.status"
                :options="statusFilterOptions"
                clearable
                placeholder="全部"
                class="w-[130px]"
              />
            </div>
            <NSpace>
              <NButton type="primary" secondary @click="search">查询</NButton>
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
            v-model:checked-row-keys="checkedKeys"
            :scroll-x="1320"
            :max-height="'calc(100vh - 360px)'"
            size="small"
          >
            <template #empty>
              <EmptyState title="没有匹配的资产" description="换个关键字，或在左侧换一个分类看看。" />
            </template>
          </NDataTable>
        </NCard>
      </div>
    </div>

    <AssetCreateDrawer v-model:show="createDrawer" :asset-id="editingAssetId" @created="fetch" @saved="fetch" />

    <!-- 打标：单个资产编辑 / 勾选后批量追加或覆盖 -->
    <NModal v-model:show="tagEditor.show" :mask-closable="false">
      <NCard size="small" class="w-[520px]" :title="tagEditor.batch ? '批量打标签' : '编辑标签'">
        <div class="flex flex-col gap-3">
          <div v-if="tagEditor.batch" class="text-[13px]" :style="{ color: 'var(--qd-text-secondary)' }">
            将对已勾选的 {{ checkedKeys.length }} 个资产生效
          </div>
          <div>
            <div class="qd-caption mb-1">标签</div>
            <NSelect
              v-model:value="tagEditor.tagIds"
              multiple
              :options="tagOptions"
              placeholder="选择标签（可多选）"
            />
          </div>
          <div v-if="tagEditor.batch">
            <div class="qd-caption mb-1">应用方式</div>
            <NRadioGroup v-model:value="tagEditor.mode">
              <NRadioButton value="append">追加</NRadioButton>
              <NRadioButton value="replace">覆盖</NRadioButton>
            </NRadioGroup>
            <div class="qd-caption mt-1">追加=保留已有标签；覆盖=用这里的选择替换原标签</div>
          </div>
          <div v-else class="qd-caption">取消所有选择并保存，即清空该资产的标签。</div>
        </div>
        <template #footer>
          <div class="flex justify-end gap-2">
            <NButton @click="tagEditor.show = false">取消</NButton>
            <NButton type="primary" :loading="tagEditor.saving" @click="saveTags">保存</NButton>
          </div>
        </template>
      </NCard>
    </NModal>

    <!-- 资产详情 -->
    <NDrawer v-model:show="detail.show" :width="820" placement="right">
      <NDrawerContent :title="detail.asset?.name || '资产详情'" closable>
        <NSpin :show="detail.loading">
          <div class="mb-3 flex items-center justify-between">
            <span class="qd-caption">字段可绑定标准数据元；绑定后可按数据元预设规则一键生成质量任务</span>
            <NButton size="small" type="primary" :loading="generating" @click="generateQualityTask">
              按数据元生成质量任务
            </NButton>
          </div>
          <div v-if="detail.asset" class="flex flex-col gap-4">
            <div class="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
              <div>
                <div class="qd-caption">物理表</div>
                <div class="qd-mono">{{ detail.asset.tableName || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">状态</div>
                <StatusTag
                  :label="detail.asset.status === '2' ? '已发布' : '待审核'"
                  :tone="detail.asset.status === '2' ? 'success' : 'warning'"
                />
              </div>
              <div>
                <div class="qd-caption">分层</div>
                <div>{{ detail.asset.dataLayerName || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">数据源</div>
                <div>{{ detail.asset.datasourceName || `#${detail.asset.datasourceId ?? '—'}` }}</div>
              </div>
              <div>
                <div class="qd-caption">业务分类</div>
                <div>{{ detail.asset.businessCategoryName || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">数据域 / 主题域</div>
                <div>{{ detail.asset.dataDomainName || '—' }} / {{ detail.asset.themeDomainName || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">数据量</div>
                <div class="qd-num">{{ detail.asset.dataCount ?? 0 }} 行</div>
              </div>
              <div>
                <div class="qd-caption">字段数</div>
                <div class="qd-num">{{ detail.asset.fieldCount ?? detail.columns.length }}</div>
              </div>
              <div>
                <div class="qd-caption">负责人</div>
                <div>{{ detail.asset.createBy || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">更新时间</div>
                <div>{{ detail.asset.updateTime || detail.asset.createTime || '—' }}</div>
              </div>
            </div>

            <div v-if="detail.asset.description" class="text-[13px]">
              <div class="qd-caption mb-1">描述</div>
              <div>{{ detail.asset.description }}</div>
            </div>

            <div>
              <div class="flex items-center gap-2">
                <span class="qd-caption">标签</span>
                <NButton size="tiny" quaternary type="primary" @click="openTagEditor(detail.asset as DaAsset)">编辑标签</NButton>
              </div>
              <div v-if="tagNameList(detail.asset as DaAsset).length" class="mt-1 flex flex-wrap gap-1">
                <NTag v-for="tag in tagNameList(detail.asset as DaAsset)" :key="tag" size="small" :bordered="false">
                  {{ tag }}
                </NTag>
              </div>
              <span v-else class="qd-caption">未打标签</span>
            </div>

            <div class="qd-divider" />

            <NTabs :value="detail.tab" type="line" size="small" @update:value="onDetailTabChange">
              <NTabPane name="columns" :tab="`字段（${detail.columns.length}）`">
                <NDataTable
                  :columns="columnTable"
                  :data="detail.columns"
                  size="small"
                  :max-height="360"
                  :scroll-x="900"
                />
              </NTabPane>

              <NTabPane name="preview" tab="样例数据">
                <NSpin :show="detail.previewLoading">
                  <div v-if="!detail.previewRows.length" class="qd-caption py-6 text-center">
                    {{ detail.previewError || '该表暂无数据（0 行）' }}
                  </div>
                  <div v-else class="flex flex-col gap-2">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="qd-caption">共 {{ detail.previewTotal }} 行，预览前 {{ detail.previewRows.length }} 行</span>
                      <span v-if="maskedColumnCount" class="qd-caption">
                        · 其中 {{ maskedColumnCount }} 个字段按敏感等级脱敏展示
                      </span>
                    </div>
                    <div class="overflow-auto rounded-md border" :style="{ borderColor: 'var(--qd-border)' }">
                      <table class="w-full text-[12px]">
                        <thead :style="{ background: 'var(--qd-bg-sunken)' }">
                          <tr>
                            <th v-for="col in detail.previewColumns" :key="col.label" class="px-2 py-1.5 text-left font-medium">
                              {{ col.label }}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr v-for="(row, index) in maskedPreviewRows" :key="index" class="border-t" :style="{ borderColor: 'var(--qd-border)' }">
                            <td v-for="col in detail.previewColumns" :key="col.label" class="qd-mono px-2 py-1.5">
                              {{ row[col.key] ?? '—' }}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                </NSpin>
              </NTabPane>

        <NTabPane name="quality" tab="数据质量">
          <AssetQualityPanel :table-name="detail.asset?.tableName" :datasource-id="detail.asset?.datasourceId" />
        </NTabPane>

              <NTabPane name="lineage" tab="数据血缘">
                <NSpin :show="detail.lineageLoading">
                  <div v-if="!lineageView.tasks.length && !lineageView.upstream.length && !lineageView.downstream.length" class="py-6 text-center">
                    <div class="qd-caption">暂无血缘数据</div>
                    <div class="qd-caption mt-1 text-[12px]">
                      血缘在任务执行成功后自动登记：同步任务按读表/写表，加工任务按 SQL 里的读写表。
                    </div>
                  </div>
                  <div v-else class="flex flex-col gap-3">
                    <div class="flex items-center gap-2 text-[13px]">
                      <NTag size="small" type="info" :bordered="false">{{ detail.asset?.tableName || '当前表' }}</NTag>
                      <span class="qd-caption">当前表</span>
                    </div>

                    <div v-if="lineageView.upstream.length" class="rounded-md p-3" :style="{ background: 'var(--qd-bg-sunken)' }">
                      <div class="qd-caption mb-2">上游来源（{{ lineageView.upstream.length }}）</div>
                      <div class="flex flex-wrap gap-2">
                        <NTag v-for="name in lineageView.upstream" :key="'up-' + name" size="small" :bordered="false">
                          {{ name }}
                        </NTag>
                      </div>
                    </div>

                    <div v-if="lineageView.tasks.length" class="rounded-md p-3" :style="{ background: 'var(--qd-bg-sunken)' }">
                      <div class="qd-caption mb-2">加工任务（{{ lineageView.tasks.length }}）</div>
                      <div class="flex flex-col gap-2">
                        <div v-for="task in lineageView.tasks" :key="String(task.taskId)" class="flex items-center justify-between text-[12px]">
                          <span class="font-medium">{{ task.name || task.taskId }}</span>
                          <span class="qd-caption">
                            {{ task.type === '3' ? '数据加工' : '数据同步' }}
                            <template v-if="task.taskTime"> · {{ task.taskTime }}</template>
                            <template v-if="task.taskStatus"> · 状态 {{ task.taskStatus }}</template>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div v-if="lineageView.downstream.length" class="rounded-md p-3" :style="{ background: 'var(--qd-bg-sunken)' }">
                      <div class="qd-caption mb-2">下游去向（{{ lineageView.downstream.length }}）</div>
                      <div class="flex flex-wrap gap-2">
                        <NTag v-for="name in lineageView.downstream" :key="'down-' + name" size="small" type="success" :bordered="false">
                          {{ name }}
                        </NTag>
                      </div>
                    </div>
                  </div>
                </NSpin>
              </NTabPane>

              <NTabPane name="logs" tab="操作日志">
                <NSpin :show="detail.logsLoading">
                  <div v-if="!detail.logs.length" class="qd-caption py-6 text-center">暂无操作记录</div>
                  <div v-else class="flex flex-col gap-2">
                    <div
                      v-for="log in detail.logs"
                      :key="String(log.id)"
                      class="flex items-center justify-between gap-3 rounded-md px-3 py-2 text-[12px]"
                      :style="{ background: 'var(--qd-bg-sunken)' }"
                    >
                      <span>{{ log.operateDesc || log.operateType || '操作' }}</span>
                      <span class="qd-caption">{{ log.createBy }} · {{ log.createTime }}</span>
                    </div>
                  </div>
                </NSpin>
              </NTabPane>
            </NTabs>
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
