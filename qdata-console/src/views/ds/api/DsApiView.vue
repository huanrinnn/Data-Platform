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
import {
  PhArrowsClockwise,
  PhBug,
  PhCloudArrowUp,
  PhCopy,
  PhEye,
  PhPencilSimple,
  PhPlus,
  PhTrash,
  PhXCircle,
} from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import StatusTag from '@/components/StatusTag.vue'
import CatManagerDrawer from '@/components/cat/CatManagerDrawer.vue'
import { useTable } from '@/composables/useTable'
import { useRouter } from 'vue-router'
import { apiCatApi, type CatNode } from '@/api/att/cat'
import { listAllDataSource, type DataSourceItem } from '@/api/da/datasource'
import { formatDateTime } from '@/utils/format'
import {
  cancelDsApi,
  createDsApi,
  deleteDsApi,
  getDsApi,
  listDsApis,
  releaseDsApi,
  repeatFlagDsApi,
  sqlParseDsApi,
  testDsApi,
  updateDsApi,
  type DsApiItem,
  type DsExecuteConfig,
  type DsReqParam,
  type DsResParam,
} from '@/api/ds/api'

/**
 * 数据服务 · API 服务
 *
 * 一页完成「建 API → 解析参数 → 调试 → 发布/下线」：
 *  - 列表只保留运营最关心的信息（路径/方法/状态/更新时间）
 *  - 编辑器按「基本信息 → SQL 与参数 → 调试」纵向排布，不用旧壳的三步向导
 *  - 参数由 SQL 解析产生，允许改名称/类型/默认值/示例值
 */
const message = useMessage()
const router = useRouter()

const statusOptions = [
  { label: '已发布', value: '1' },
  { label: '草稿', value: '0' },
]
const methodOptions = [
  { label: 'GET', value: '1' },
  { label: 'POST', value: '2' },
]
const resTypeOptions = [
  { label: '详情', value: '1' },
  { label: '列表', value: '2' },
  { label: '分页', value: '3' },
]

const filters = reactive({ name: '', status: null as string | null, catCode: null as string | null })

const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<DsApiItem>(
  (query) =>
    listDsApis({
      ...(query as Record<string, unknown>),
      name: filters.name || undefined,
      status: filters.status || undefined,
      catCode: filters.catCode || undefined,
    }) as unknown as Promise<{ rows?: DsApiItem[]; total?: number }>,
  filters,
)

const categories = ref<CatNode[]>([])
const catOptions = computed(() =>
  categories.value
    .filter((cat) => !!cat.code)
    .map((cat) => ({ label: cat.name || cat.code || '', value: cat.code as string })),
)
const catNameByCode = computed(() => new Map(categories.value.map((cat) => [cat.code, cat.name])))
const catDrawer = reactive({ show: false })

const sources = ref<DataSourceItem[]>([])
const sourceOptions = computed(() =>
  sources.value.map((source) => ({
    label: `${source.datasourceName || `#${source.id}`}${source.datasourceType ? ` · ${source.datasourceType}` : ''}`,
    value: Number(source.id),
  })),
)

const methodText = (method?: string) => (method === '2' ? 'POST' : 'GET')
const statusText = (status?: string) => (status === '1' ? '已发布' : '草稿')
const resTypeText = (type?: string) => resTypeOptions.find((item) => item.value === type)?.label || '列表'
const gatewayUrl = (api?: DsApiItem) => {
  const raw = api?.apiUrl
  const path = String(raw || '').startsWith('/') ? raw : `/${raw || ''}`
  // 动态网关路径是 /services/{apiVersion}{apiUrl}；旧实现漏了版本，复制出来调不通
  const version = api?.apiVersion?.trim() || 'v1.0.0'
  return `${window.location.protocol}//${window.location.hostname}:8080/services/${version}${path}`
}

async function loadCategories() {
  try {
    const res = await apiCatApi.list()
    categories.value = res.data || []
  } catch {
    categories.value = []
  }
}

async function loadSources() {
  try {
    const res = await listAllDataSource({ pageNum: 1, pageSize: 100 })
    sources.value = res.data?.rows || []
  } catch {
    sources.value = []
  }
}

async function toggleRelease(row: DsApiItem) {
  if (!row.id) return
  try {
    if (row.status === '1') {
      await cancelDsApi(row.id)
      message.success('已下线')
    } else {
      await releaseDsApi(row.id)
      message.success('已发布')
    }
    fetch()
  } catch (error) {
    message.error((error as Error)?.message || '操作失败')
  }
}

async function removeApi(row: DsApiItem) {
  if (!row.id) return
  try {
    await deleteDsApi(row.id)
    message.success('已删除')
    fetch()
  } catch (error) {
    message.error((error as Error)?.message || '删除失败')
  }
}

/* ---------------- 详情 ---------------- */
const detail = reactive({ show: false, loading: false, api: null as DsApiItem | null, config: null as DsExecuteConfig | null, reqParams: [] as DsReqParam[], resParams: [] as DsResParam[] })

function parseJson<T>(text?: string, fallback?: T): T | undefined {
  if (!text) return fallback
  try {
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}

async function openDetail(row: DsApiItem) {
  detail.show = true
  detail.loading = true
  detail.api = row
  detail.config = null
  detail.reqParams = []
  detail.resParams = []
  try {
    const res = await getDsApi(row.id as number)
    const api = res.data || row
    detail.api = api
    detail.config = parseJson<DsExecuteConfig>(api.configJson, null as unknown as DsExecuteConfig) || null
    detail.reqParams = parseJson<DsReqParam[]>(api.reqParams, []) || []
    detail.resParams = parseJson<DsResParam[]>(api.resParams, []) || []
  } catch (error) {
    message.error((error as Error)?.message || '读取 API 详情失败')
  } finally {
    detail.loading = false
  }
}

/* ---------------- 新建 / 编辑 ---------------- */
const editor = reactive({
  show: false,
  saving: false,
  parsing: false,
  testing: false,
  id: null as number | null,
  published: false,
  name: '',
  catCode: '' as string | null,
  apiVersion: 'v1.0.0',
  apiUrl: '',
  reqMethod: '1',
  resDataType: '2',
  description: '',
  sourceId: null as number | null,
  sqlText: '',
  reqParams: [] as DsReqParam[],
  resParams: [] as DsResParam[],
  testValues: {} as Record<string, string>,
  testResult: '',
})

const editorTitle = computed(() => (editor.id ? '编辑 API' : '新建 API'))

function resetEditor() {
  editor.id = null
  editor.published = false
  editor.name = ''
  editor.catCode = catOptions.value[0]?.value || ''
  editor.apiVersion = 'v1.0.0'
  editor.apiUrl = ''
  editor.reqMethod = '1'
  editor.resDataType = '2'
  editor.description = ''
  editor.sourceId = sourceOptions.value[0]?.value || null
  editor.sqlText = 'SELECT *\nFROM your_table\nWHERE 1 = 1\n${ AND your_column = :your_column }'
  editor.reqParams = []
  editor.resParams = []
  editor.testValues = {}
  editor.testResult = ''
}

function openCreate() {
  if (!catOptions.value.length) {
    message.warning('先在「管理类目」里建一个 API 类目')
    return
  }
  resetEditor()
  editor.show = true
}

async function openEdit(row: DsApiItem) {
  editor.id = row.id ?? null
  editor.published = row.status === '1'
  editor.name = row.name || ''
  editor.catCode = row.catCode || catOptions.value[0]?.value || ''
  editor.apiVersion = row.apiVersion || 'v1.0.0'
  editor.apiUrl = row.apiUrl || ''
  editor.reqMethod = row.reqMethod || '1'
  editor.resDataType = row.resDataType || '2'
  editor.description = row.description || ''
  editor.reqParams = []
  editor.resParams = []
  editor.testValues = {}
  editor.testResult = ''
  editor.show = true
  try {
    const res = await getDsApi(row.id as number)
    const api = res.data || row
    const config = parseJson<DsExecuteConfig>(api.configJson, null as unknown as DsExecuteConfig)
    editor.sourceId = config?.sourceId ? Number(config.sourceId) : sourceOptions.value[0]?.value || null
    editor.sqlText = config?.sqlText || ''
    editor.reqParams = parseJson<DsReqParam[]>(api.reqParams, config?.reqParams || []) || []
    editor.resParams = parseJson<DsResParam[]>(api.resParams, config?.resParams || []) || []
    const values: Record<string, string> = {}
    editor.reqParams.forEach((param) => {
      values[param.paramName] = String(param.exampleValue ?? param.defaultValue ?? '')
    })
    editor.testValues = values
  } catch (error) {
    message.error((error as Error)?.message || '读取 API 配置失败')
  }
}

async function parseParams() {
  if (!editor.sourceId) return message.warning('先选择数据源')
  if (!editor.sqlText.trim()) return message.warning('先填写 SQL')
  editor.parsing = true
  try {
    const res = await sqlParseDsApi({ sourceId: String(editor.sourceId), sqlText: editor.sqlText })
    const nextReq = res.data?.reqParams || []
    // 保留已有参数的注释/默认值/示例值，避免重新解析后配置丢失
    const oldByName = new Map(editor.reqParams.map((param) => [param.paramName, param]))
    editor.reqParams = nextReq.map((param) => ({ ...oldByName.get(param.paramName), ...param }))
    editor.resParams = res.data?.resParams || []
    const values = { ...editor.testValues }
    editor.reqParams.forEach((param) => {
      if (!(param.paramName in values)) values[param.paramName] = ''
    })
    editor.testValues = values
    message.success(`解析到 ${editor.reqParams.length} 个请求参数、${editor.resParams.length} 个响应字段`)
  } catch (error) {
    message.error((error as Error)?.message || 'SQL 解析失败')
  } finally {
    editor.parsing = false
  }
}

function addParam() {
  editor.reqParams.push({ paramName: '', paramComment: '', paramType: '1', nullable: '1', defaultValue: '', exampleValue: '' })
}

function removeParam(index: number) {
  editor.reqParams.splice(index, 1)
}

function buildExecuteConfig(): DsExecuteConfig {
  return {
    sourceId: String(editor.sourceId),
    apiServiceType: '2',
    tableName: '',
    tableId: '',
    dbName: '',
    dbType: '',
    sid: '',
    sqlText: editor.sqlText,
    reqParams: editor.reqParams,
    resParams: editor.resParams,
    headerJson: [],
  }
}

function buildPayload(status: string) {
  const config = buildExecuteConfig()
  const cat = categories.value.find((item) => item.code === editor.catCode)
  const apiUrl = editor.apiUrl.trim().startsWith('/') ? editor.apiUrl.trim() : `/${editor.apiUrl.trim()}`
  return {
    id: editor.id ?? undefined,
    catId: cat?.id,
    catCode: editor.catCode,
    catName: cat?.name,
    name: editor.name.trim(),
    apiVersion: editor.apiVersion.trim(),
    apiUrl,
    reqMethod: editor.reqMethod,
    apiServiceType: '2',
    resDataType: editor.resDataType,
    description: editor.description,
    status,
    configJson: JSON.stringify(config),
    reqParams: JSON.stringify(editor.reqParams),
    resParams: JSON.stringify(editor.resParams),
    headerJson: '[]',
    executeConfig: config,
    reqParamsList: editor.reqParams,
    resParamsList: editor.resParams,
    validFlag: true,
  }
}

async function save(publishNow = false) {
  if (!editor.name.trim()) return message.warning('请填写 API 名称')
  if (!editor.apiUrl.trim()) return message.warning('请填写 API 路径')
  if (!editor.sourceId) return message.warning('请选择数据源')
  if (!editor.sqlText.trim()) return message.warning('请填写 SQL')
  if (editor.description.trim().length < 5) return message.warning('请填写面向使用者的服务说明（至少 5 个字）')

  editor.saving = true
  try {
    const duplicate = await repeatFlagDsApi({
      name: editor.name.trim(),
      apiVersion: editor.apiVersion.trim(),
      apiUrl: editor.apiUrl.trim(),
      id: editor.id ?? undefined,
    })
    if (duplicate.data?.id) {
      message.warning('同名/同版本/同路径的 API 已存在，请检查后重试')
      return
    }
    const payload = buildPayload(publishNow || editor.published ? '1' : '0')
    if (editor.id) await updateDsApi(payload)
    else await createDsApi(payload)
    message.success(publishNow ? '已保存并发布' : '已保存草稿')
    editor.show = false
    fetch()
  } catch (error) {
    message.error((error as Error)?.message || '保存失败')
  } finally {
    editor.saving = false
  }
}

async function runTest() {
  if (!editor.sourceId || !editor.sqlText.trim()) return message.warning('先补全数据源与 SQL')
  editor.testing = true
  editor.testResult = ''
  try {
    const config = buildExecuteConfig()
    const res = await testDsApi({
      executeConfig: config,
      apiServiceType: '2',
      resDataType: editor.resDataType,
      reqParams: JSON.stringify(editor.reqParams),
      resParams: JSON.stringify(editor.resParams),
      reqParamsList: editor.reqParams,
      resParamsList: editor.resParams,
      params: editor.testValues,
      configJson: JSON.stringify(config),
    })
    editor.testResult = JSON.stringify(res.data ?? res, null, 2)
    message.success('调试完成')
  } catch (error) {
    editor.testResult = (error as Error)?.message || '调试失败'
    message.error(editor.testResult)
  } finally {
    editor.testing = false
  }
}

async function copyGateway(row: DsApiItem) {
  try {
    await navigator.clipboard.writeText(gatewayUrl(row))
    message.success('网关地址已复制')
  } catch {
    message.warning('复制失败，请手动选择地址')
  }
}

const columns = computed<DataTableColumns<DsApiItem>>(() => [
  {
    title: 'API',
    key: 'name',
    minWidth: 240,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium' }, row.name || '—'),
        h('span', { class: 'qd-mono text-[11px]' }, `${methodText(row.reqMethod)} ${row.apiUrl || ''}`),
      ]),
  },
  {
    title: '方法',
    key: 'reqMethod',
    width: 80,
    render: (row) =>
      h(NTag, { size: 'small', bordered: false, type: row.reqMethod === '2' ? 'warning' : 'success' }, { default: () => methodText(row.reqMethod) }),
  },
  {
    title: '分类',
    key: 'catCode',
    width: 150,
    render: (row) => row.catName || catNameByCode.value.get(row.catCode) || '—',
  },
  { title: '版本', key: 'apiVersion', width: 90, render: (row) => row.apiVersion || '—' },
  {
    title: '返回',
    key: 'resDataType',
    width: 80,
    render: (row) => resTypeText(row.resDataType),
  },
  {
    title: '状态',
    key: 'status',
    width: 100,
    render: (row) =>
      h(StatusTag, { label: statusText(row.status), tone: row.status === '1' ? 'success' : 'default' }),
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
    width: 270,
    fixed: 'right',
    render: (row) => {
      const buttons = [
        h(NButton, { size: 'tiny', quaternary: true, onClick: () => void openDetail(row) }, { default: () => '详情', icon: () => h(PhEye, { size: 14 }) }),
        h(NButton, { size: 'tiny', quaternary: true, onClick: () => void openEdit(row) }, { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) }),
        h(
          NButton,
          { size: 'tiny', quaternary: true, type: row.status === '1' ? 'warning' : 'primary', onClick: () => void toggleRelease(row) },
          { default: () => (row.status === '1' ? '下线' : '发布'), icon: () => h(row.status === '1' ? PhXCircle : PhCloudArrowUp, { size: 14 }) },
        ),
      ]
      buttons.push(
        h(
          NPopconfirm,
          { onPositiveClick: () => void removeApi(row), positiveText: '删除', negativeText: '取消' },
          {
            trigger: () => h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, { default: () => '删除', icon: () => h(PhTrash, { size: 14 }) }),
            default: () => `确认删除 API「${row.name}」？已发布的需要先下线。`,
          },
        ),
      )
      return h('div', { class: 'flex items-center gap-1' }, buttons)
    },
  },
])

onMounted(async () => {
  await Promise.all([loadCategories(), loadSources()])
  fetch()
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="API 管理"
      description="开发者的工作台：建 SQL 接口、解析参数、在线调试、发布上线；面向普通用户的目录在「数据服务」。"
      :count="pagination.itemCount"
    >
      <template #actions>
        <NSpace :size="8">
          <NButton quaternary @click="router.push('/ds/api')">返回服务目录</NButton>
          <NButton :loading="loading" @click="fetch">
            <template #icon><PhArrowsClockwise :size="15" /></template>
            刷新
          </NButton>
          <NButton secondary @click="catDrawer.show = true">管理类目</NButton>
          <NButton type="primary" @click="openCreate">
            <template #icon><PhPlus :size="15" /></template>
            新建 API
          </NButton>
        </NSpace>
      </template>
    </PageHeader>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="ds-name">API 名称</label>
          <NInput id="ds-name" v-model:value="filters.name" placeholder="名称 / 路径" clearable class="w-[200px]" @keydown.enter="search" />
        </div>
        <div class="flex flex-col gap-1">
          <span class="qd-caption">状态</span>
          <NSelect v-model:value="filters.status" :options="statusOptions" placeholder="全部" clearable class="w-[130px]" />
        </div>
        <div class="flex flex-col gap-1">
          <span class="qd-caption">分类</span>
          <NSelect v-model:value="filters.catCode" :options="catOptions" placeholder="全部" clearable class="w-[180px]" />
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
        :row-key="(row: DsApiItem) => row.id as number"
        :scroll-x="1240"
        :max-height="'calc(100vh - 340px)'"
        size="small"
      >
        <template #empty>
          <EmptyState title="还没有 API 服务" description="把一段查询 SQL 发布成接口，外部应用就能按密钥调用。" />
        </template>
      </NDataTable>
    </NCard>

    <CatManagerDrawer
      v-model:show="catDrawer.show"
      :api="apiCatApi"
      :perms="{ add: 'att:apiCat:add', edit: 'att:apiCat:edit', remove: 'att:apiCat:remove' }"
      title="数据服务类目"
      task-label="API"
      @changed="loadCategories"
    />

    <!-- 详情 -->
    <NDrawer v-model:show="detail.show" :width="760" placement="right">
      <NDrawerContent :title="detail.api?.name || 'API 详情'" closable>
        <NSpin :show="detail.loading">
          <div v-if="detail.api" class="flex flex-col gap-4">
            <div class="flex flex-wrap items-center gap-2">
              <NTag size="small" :bordered="false" :type="detail.api.reqMethod === '2' ? 'warning' : 'success'">
                {{ methodText(detail.api.reqMethod) }}
              </NTag>
              <span class="qd-mono text-[13px]">{{ detail.api.apiUrl }}</span>
              <StatusTag :label="statusText(detail.api.status)" :tone="detail.api.status === '1' ? 'success' : 'default'" />
              <NButton size="tiny" quaternary @click="copyGateway(detail.api)">
                <template #icon><PhCopy :size="13" /></template>
                复制地址
              </NButton>
            </div>

            <div class="grid grid-cols-3 gap-x-4 gap-y-3 text-[12px]">
              <div>
                <div class="qd-caption">分类</div>
                <div>{{ detail.api.catName || catNameByCode.get(detail.api.catCode || '') || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">版本</div>
                <div>{{ detail.api.apiVersion || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">返回类型</div>
                <div>{{ resTypeText(detail.api.resDataType) }}</div>
              </div>
              <div>
                <div class="qd-caption">数据源</div>
                <div>{{ sourceOptions.find((item) => item.value === Number(detail.config?.sourceId))?.label || detail.config?.sourceId || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">更新时间</div>
                <div class="qd-num">{{ formatDateTime(detail.api.updateTime || detail.api.createTime) }}</div>
              </div>
              <div>
                <div class="qd-caption">创建人</div>
                <div>{{ detail.api.createBy || '—' }}</div>
              </div>
            </div>

            <div v-if="detail.api.description" class="text-[13px]">
              <div class="qd-caption mb-1">说明</div>
              <div>{{ detail.api.description }}</div>
            </div>

            <div>
              <div class="qd-caption mb-1">网关地址</div>
              <div class="qd-mono break-all rounded-md px-3 py-2 text-[12px]" :style="{ background: 'var(--qd-bg-sunken)' }">
                {{ gatewayUrl(detail.api) }}
              </div>
            </div>

            <div>
              <div class="qd-caption mb-1">SQL</div>
              <pre class="qd-mono max-h-[240px] overflow-auto rounded-md p-3 text-[12px]" :style="{ background: 'var(--qd-bg-sunken)' }">{{ detail.config?.sqlText || '—' }}</pre>
            </div>

            <div class="grid grid-cols-2 gap-4">
              <div>
                <div class="qd-caption mb-2">请求参数（{{ detail.reqParams.length }}）</div>
                <div v-if="!detail.reqParams.length" class="qd-caption text-[12px]">无</div>
                <div v-for="param in detail.reqParams" :key="param.paramName" class="flex items-center justify-between border-b py-1 text-[12px]" :style="{ borderColor: 'var(--qd-border)' }">
                  <span class="qd-mono">{{ param.paramName }}</span>
                  <span class="qd-caption">{{ param.paramComment || '—' }}{{ param.nullable === '0' ? ' · 必填' : '' }}</span>
                </div>
              </div>
              <div>
                <div class="qd-caption mb-2">响应字段（{{ detail.resParams.length }}）</div>
                <div v-if="!detail.resParams.length" class="qd-caption text-[12px]">无</div>
                <div v-for="field in detail.resParams.slice(0, 12)" :key="field.fieldName" class="flex items-center justify-between border-b py-1 text-[12px]" :style="{ borderColor: 'var(--qd-border)' }">
                  <span class="qd-mono">{{ field.fieldName }}</span>
                  <span class="qd-caption">{{ field.dataType || '—' }}</span>
                </div>
                <div v-if="detail.resParams.length > 12" class="qd-caption mt-1 text-[12px]">还有 {{ detail.resParams.length - 12 }} 个字段…</div>
              </div>
            </div>
          </div>
        </NSpin>
        <template #footer>
          <div class="flex justify-end gap-2">
            <NButton @click="detail.show = false">关闭</NButton>
            <NButton v-if="detail.api" type="primary" @click="detail.show = false; void openEdit(detail.api as DsApiItem)">去编辑 / 调试</NButton>
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>

    <!-- 新建 / 编辑 -->
    <NDrawer v-model:show="editor.show" :width="880" placement="right">
      <NDrawerContent :title="editorTitle" closable>
        <div class="flex flex-col gap-4">
          <div>
            <div class="qd-caption mb-2">基本信息</div>
            <div class="grid grid-cols-2 gap-x-4 gap-y-3">
              <div class="col-span-2">
                <div class="qd-caption mb-1">API 名称</div>
                <NInput v-model:value="editor.name" placeholder="如：客户价值排行榜查询" />
              </div>
              <div>
                <div class="qd-caption mb-1">分类</div>
                <NSelect v-model:value="editor.catCode" :options="catOptions" placeholder="选择类目" />
              </div>
              <div>
                <div class="qd-caption mb-1">版本</div>
                <NInput v-model:value="editor.apiVersion" placeholder="v1.0.0" />
              </div>
              <div>
                <div class="qd-caption mb-1">请求方法</div>
                <NSelect v-model:value="editor.reqMethod" :options="methodOptions" />
              </div>
              <div>
                <div class="qd-caption mb-1">返回类型</div>
                <NSelect v-model:value="editor.resDataType" :options="resTypeOptions" />
              </div>
              <div class="col-span-2">
                <div class="qd-caption mb-1">API 路径</div>
                <NInput v-model:value="editor.apiUrl" placeholder="/customer/value-rank" />
              </div>
              <div class="col-span-2">
                <div class="qd-caption mb-1">说明</div>
                <NInput v-model:value="editor.description" type="textarea" :rows="2" placeholder="接口用途、调用方注意事项" />
              </div>
            </div>
          </div>

          <div class="qd-divider" />

          <div>
            <div class="flex items-center justify-between">
              <div class="qd-caption">数据源与 SQL</div>
              <NButton size="tiny" secondary :loading="editor.parsing" @click="parseParams">解析参数</NButton>
            </div>
            <div class="mt-2 grid grid-cols-2 gap-x-4 gap-y-3">
              <div class="col-span-2">
                <div class="qd-caption mb-1">数据源</div>
                <NSelect v-model:value="editor.sourceId" :options="sourceOptions" filterable placeholder="选择数据源" />
              </div>
              <div class="col-span-2">
                <div class="qd-caption mb-1">SQL（条件用 <span class="qd-mono">${ AND col = :col }</span> 包裹）</div>
                <NInput v-model:value="editor.sqlText" type="textarea" :rows="8" class="qd-mono" placeholder="SELECT ... FROM ... WHERE 1 = 1" />
              </div>
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between">
              <div class="qd-caption">请求参数（{{ editor.reqParams.length }}）</div>
              <NButton size="tiny" quaternary @click="addParam">+ 手动添加</NButton>
            </div>
            <div v-if="!editor.reqParams.length" class="qd-caption mt-1 text-[12px]">先写 SQL 再点「解析参数」，或用「手动添加」。</div>
            <div v-for="(param, index) in editor.reqParams" :key="`${param.paramName}-${index}`" class="mt-2 grid grid-cols-12 items-end gap-2">
              <div class="col-span-4">
                <div class="qd-caption mb-1">参数名</div>
                <NInput v-model:value="param.paramName" size="small" placeholder="customer_level" />
              </div>
              <div class="col-span-3">
                <div class="qd-caption mb-1">说明</div>
                <NInput v-model:value="param.paramComment" size="small" placeholder="可选" />
              </div>
              <div class="col-span-2">
                <div class="qd-caption mb-1">必填</div>
                <NSwitch :value="param.nullable === '0'" size="small" @update:value="(value: boolean) => (param.nullable = value ? '0' : '1')" />
              </div>
              <div class="col-span-2">
                <div class="qd-caption mb-1">示例值</div>
                <NInput v-model:value="param.exampleValue" size="small" placeholder="调试用" />
              </div>
              <div class="col-span-1 flex justify-end">
                <NButton size="tiny" quaternary type="error" @click="removeParam(index)">删</NButton>
              </div>
            </div>
          </div>

          <div>
            <div class="qd-caption mb-1">响应字段（{{ editor.resParams.length }}）</div>
            <div v-if="!editor.resParams.length" class="qd-caption text-[12px]">解析 SQL 后自动生成，无需手工维护。</div>
            <div v-else class="flex flex-wrap gap-1">
              <NTag v-for="field in editor.resParams" :key="field.fieldName" size="small" :bordered="false">
                {{ field.fieldName }}<span class="qd-caption"> · {{ field.dataType || '—' }}</span>
              </NTag>
            </div>
          </div>

          <div class="qd-divider" />

          <div>
            <div class="flex items-center justify-between">
              <div class="qd-caption">在线调试</div>
              <NButton size="tiny" type="primary" secondary :loading="editor.testing" @click="runTest">
                <template #icon><PhBug :size="14" /></template>
                执行测试
              </NButton>
            </div>
            <div v-if="editor.reqParams.length" class="mt-2 flex flex-wrap gap-2">
              <div v-for="param in editor.reqParams" :key="`test-${param.paramName}`" class="flex flex-col gap-1">
                <span class="qd-caption">{{ param.paramName }}</span>
                <NInput v-model:value="editor.testValues[param.paramName]" size="small" class="w-[150px]" placeholder="参数值" />
              </div>
            </div>
            <pre v-if="editor.testResult" class="qd-mono mt-2 max-h-[240px] overflow-auto rounded-md p-3 text-[12px]" :style="{ background: 'var(--qd-bg-sunken)' }">{{ editor.testResult }}</pre>
            <div v-else class="qd-caption mt-2 text-[12px]">填参数后点「执行测试」，直接用源库跑 SQL，不经过网关。</div>
          </div>
        </div>

        <template #footer>
          <div class="flex items-center justify-between">
            <span class="qd-caption text-[12px]">
              {{ editor.published ? '该 API 已发布，保存后保持在线并更新网关映射。' : '保存草稿不影响线上；发布后外部应用才能调用。' }}
            </span>
            <NSpace>
              <NButton @click="editor.show = false">取消</NButton>
              <template v-if="editor.published">
                <NButton type="primary" :loading="editor.saving" @click="save(false)">保存</NButton>
              </template>
              <template v-else>
                <NButton :loading="editor.saving" @click="save(false)">保存草稿</NButton>
                <NButton type="primary" :loading="editor.saving" @click="save(true)">保存并发布</NButton>
              </template>
            </NSpace>
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
