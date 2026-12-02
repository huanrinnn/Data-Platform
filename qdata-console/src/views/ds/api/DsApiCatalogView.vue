<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NDatePicker,
  NDrawer,
  NDrawerContent,
  NDropdown,
  NInput,
  NModal,
  NPopconfirm,
  NSelect,
  NSpin,
  NTabPane,
  NTabs,
  NTag,
  useMessage,
  type DataTableColumns,
} from 'naive-ui'
import { useRouter } from 'vue-router'
import { PhArrowRight, PhArrowsClockwise, PhCopy, PhPlay, PhMagnifyingGlass, PhShieldCheck } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useAuthStore } from '@/stores/auth'
import { apiCatApi, type CatNode } from '@/api/att/cat'
import { formatDateTime, formatRelativeTime } from '@/utils/format'
import { listDsApis, trialDsApi, type DsApiItem, type DsExecuteConfig, type DsReqParam, type DsResParam } from '@/api/ds/api'
import { listDsApiLogs, type DsApiLogItem } from '@/api/ds/log'
import {
  applyDsApi,
  cancelDsApiApply,
  listMyDsApiApplies,
  type DsApiApplyItem,
} from '@/api/ds/apply'

/**
 * 数据服务 · 服务目录（普通用户入口）
 *
 * 旧页把 SQL、configJson、密钥都摊在用户面前；这里只回答三件事：
 *   1. 这个接口能取到什么数据（说明 / 参数 / 返回字段）
 *   2. 怎么调（网关地址 + curl 示例）
 *   3. 能不能先试一下（在线试用，不用先建应用）
 * SQL 编辑、发布、密钥、日志等能力收进「管理服务」，只对管理员开放。
 */
const message = useMessage()
const router = useRouter()
const auth = useAuthStore()

const canManage = computed(() => auth.hasPermi('da:asset:edit') || auth.hasPermi('ds:api:edit'))

const loading = ref(false)
const error = ref('')
const apis = ref<DsApiItem[]>([])
const categories = ref<CatNode[]>([])
const keyword = ref('')
const activeCat = ref<string | null>(null)

const manageOptions = [
  { label: '开通审批', key: '/ds/manage/applies' },
  { label: 'API 管理', key: '/ds/manage/apis' },
  { label: '应用与授权', key: '/ds/manage/clients' },
  { label: '调用日志', key: '/ds/manage/logs' },
  { label: '服务类目', key: '/ds/manage/categories' },
]

function goManage(key: string) {
  router.push(key)
}

const catOptions = computed(() => [
  { value: null, label: '全部' },
  ...categories.value
    .filter((cat) => !!cat.code)
    .map((cat) => ({ value: cat.code as string, label: cat.name || cat.code || '' })),
])

const catNameByCode = computed(() => new Map(categories.value.map((cat) => [cat.code, cat.name])))

const filtered = computed(() => {
  const word = keyword.value.trim().toLowerCase()
  return apis.value.filter((api) => {
    if (activeCat.value && api.catCode !== activeCat.value) return false
    if (!word) return true
    const haystack = [api.name, api.description, api.apiUrl, api.catName].map((item) => String(item || '').toLowerCase())
    return haystack.some((text) => text.includes(word))
  })
})

const methodText = (method?: string) => (method === '2' ? 'POST' : 'GET')
const gatewayUrl = (api?: DsApiItem) => {
  const path = String(api?.apiUrl || '').startsWith('/') ? api?.apiUrl : `/${api?.apiUrl || ''}`
  // 动态网关路径是 /services/{apiVersion}{apiUrl}，版本不能省
  const version = api?.apiVersion?.trim() || 'v1.0.0'
  return `${window.location.protocol}//${window.location.hostname}:8080/services/${version}${path}`
}

function parseJson<T>(text?: string, fallback?: T): T | undefined {
  if (!text) return fallback
  try {
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}
const reqParamsOf = (api: DsApiItem): DsReqParam[] => {
  const config = parseJson<DsExecuteConfig>(api.configJson)
  return parseJson<DsReqParam[]>(api.reqParams, config?.reqParams || []) || []
}
const resParamsOf = (api: DsApiItem): DsResParam[] => {
  const config = parseJson<DsExecuteConfig>(api.configJson)
  return parseJson<DsResParam[]>(api.resParams, config?.resParams || []) || []
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [apiRes, catRes] = await Promise.all([
      listDsApis({ pageNum: 1, pageSize: 100, status: '1' }),
      apiCatApi.list().catch(() => null),
    ])
    apis.value = apiRes.data?.rows || []
    categories.value = catRes?.data || []
  } catch (err) {
    apis.value = []
    error.value = (err as Error)?.message || '加载服务目录失败'
  } finally {
    loading.value = false
  }
}

function resetFilters() {
  keyword.value = ''
  activeCat.value = null
}

/* ---------------- 我的申请 / 我的调用 ---------------- */
const activeTab = ref<'catalog' | 'applies' | 'calls'>('catalog')
const applies = ref<DsApiApplyItem[]>([])
const appliesLoading = ref(false)
// 同一 API 可能有多条历史申请：列表按时间倒序，取第一条（最新）
const latestApplyByApi = computed(() => {
  const map = new Map<string, DsApiApplyItem>()
  for (const item of applies.value) {
    const key = String(item.apiId)
    if (!map.has(key)) map.set(key, item)
  }
  return map
})

const statusText = (status?: string) =>
  status === '0' ? '待审批' : status === '2' ? '已通过' : status === '3' ? '已拒绝' : status === '4' ? '已撤回' : '未申请'
const statusTone = (status?: string) =>
  status === '0' ? 'warning' : status === '2' ? 'success' : status === '3' ? 'error' : 'default'

async function loadApplies() {
  appliesLoading.value = true
  try {
    const res = await listMyDsApiApplies({ pageNum: 1, pageSize: 100 })
    applies.value = res.data?.rows || []
  } catch {
    applies.value = []
  } finally {
    appliesLoading.value = false
  }
}

const myCalls = ref<DsApiLogItem[]>([])
const callsLoading = ref(false)
async function loadMyCalls() {
  if (!auth.userId) return
  callsLoading.value = true
  try {
    const res = await listDsApiLogs({ pageNum: 1, pageSize: 50, callerId: String(auth.userId) })
    myCalls.value = res.data?.rows || []
  } catch {
    myCalls.value = []
  } finally {
    callsLoading.value = false
  }
}

function switchTab(name: string | number) {
  activeTab.value = name as 'catalog' | 'applies' | 'calls'
  if (name === 'applies') void loadApplies()
  if (name === 'calls') void loadMyCalls()
}

/* ---------------- 申请开通 ---------------- */
const applyModal = reactive({
  show: false,
  api: null as DsApiItem | null,
  reason: '',
  validType: '1',
  start: '',
  end: '',
  saving: false,
})

function openApply(api: DsApiItem) {
  applyModal.api = api
  applyModal.reason = ''
  applyModal.validType = '1'
  applyModal.start = ''
  applyModal.end = ''
  applyModal.show = true
}

async function submitApply() {
  if (!applyModal.api?.id) return
  if (applyModal.reason.trim().length < 5) return message.warning('请写清楚申请用途（至少 5 个字）')
  if (applyModal.validType === '2' && (!applyModal.start || !applyModal.end)) {
    return message.warning('请选择有效期开始/结束日期')
  }
  applyModal.saving = true
  try {
    await applyDsApi({
      apiId: String(applyModal.api.id),
      applyReason: applyModal.reason.trim(),
      validType: applyModal.validType,
      validStartTime: applyModal.validType === '2' ? applyModal.start : undefined,
      validEndTime: applyModal.validType === '2' ? applyModal.end : undefined,
    })
    message.success('申请已提交，等待管理员审批')
    applyModal.show = false
    await loadApplies()
  } catch (error) {
    message.error((error as Error)?.message || '提交申请失败')
  } finally {
    applyModal.saving = false
  }
}

async function cancelApply(row: DsApiApplyItem) {
  if (!row.id) return
  try {
    await cancelDsApiApply(row.id)
    message.success('已撤回申请')
    await loadApplies()
  } catch (error) {
    message.error((error as Error)?.message || '撤回失败')
  }
}

const applyColumns = computed<DataTableColumns<DsApiApplyItem>>(() => [
  {
    title: '服务',
    key: 'apiName',
    minWidth: 220,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium' }, row.apiName || `#${row.apiId}`),
        h('span', { class: 'qd-mono text-[11px]' }, row.apiUrl || ''),
      ]),
  },
  {
    title: '状态',
    key: 'status',
    width: 100,
    render: (row) =>
      h(NTag, { size: 'small', bordered: false, type: statusTone(row.status) }, { default: () => statusText(row.status) }),
  },
  {
    title: '申请时间',
    key: 'applyTime',
    width: 168,
    render: (row) => formatDateTime(row.applyTime || row.createTime),
  },
  {
    title: '申请理由',
    key: 'applyReason',
    minWidth: 200,
    ellipsis: { tooltip: true },
    render: (row) => row.applyReason || '—',
  },
  {
    title: '审批意见',
    key: 'approvalReason',
    minWidth: 180,
    ellipsis: { tooltip: true },
    render: (row) => row.approvalReason || (row.status === '0' ? '等待审批' : '—'),
  },
  {
    title: '操作',
    key: '__actions',
    width: 90,
    fixed: 'right',
    render: (row) =>
      row.status === '0'
        ? h(
            NPopconfirm,
            { onPositiveClick: () => void cancelApply(row), positiveText: '撤回', negativeText: '取消' },
            {
              trigger: () => h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, { default: () => '撤回' }),
              default: () => '撤回后需要重新申请，确认？',
            },
          )
        : '—',
  },
])

const myCallColumns = computed<DataTableColumns<DsApiLogItem>>(() => [
  { title: 'API', key: 'apiName', minWidth: 200, render: (row) => row.apiName || '—' },
  {
    title: '结果',
    key: 'status',
    width: 90,
    render: (row) =>
      h(NTag, { size: 'small', bordered: false, type: row.status === 1 ? 'success' : 'error' }, { default: () => (row.status === 1 ? '成功' : '失败') }),
  },
  { title: '耗时', key: 'callerTime', width: 100, render: (row) => (row.callerTime != null ? `${row.callerTime} ms` : '—') },
  {
    title: '调用时间',
    key: 'callerStartDate',
    width: 168,
    render: (row) => formatDateTime(row.callerStartDate || row.createTime),
  },
  { title: '错误信息', key: 'msg', minWidth: 200, ellipsis: { tooltip: true }, render: (row) => row.msg || '—' },
])

/* ---------------- 文档 + 在线试用 ---------------- */
const doc = reactive({
  show: false,
  api: null as DsApiItem | null,
  config: null as DsExecuteConfig | null,
  reqParams: [] as DsReqParam[],
  resParams: [] as DsResParam[],
  values: {} as Record<string, string>,
  testing: false,
  result: '',
  resultRows: [] as Array<Record<string, unknown>>,
  resultError: '',
  showCurl: false,
})

const docApply = computed(() => (doc.api ? latestApplyByApi.value.get(String(doc.api.id)) : undefined))

function openDoc(api: DsApiItem) {
  doc.api = api
  doc.config = parseJson<DsExecuteConfig>(api.configJson) || null
  doc.reqParams = reqParamsOf(api)
  doc.resParams = resParamsOf(api)
  const values: Record<string, string> = {}
  doc.reqParams.forEach((param) => {
    values[param.paramName] = String(param.exampleValue ?? param.defaultValue ?? '')
  })
  doc.values = values
  doc.result = ''
  doc.resultRows = []
  doc.resultError = ''
  doc.showCurl = false
  doc.show = true
}

async function runTest() {
  if (!doc.api?.id) return
  doc.testing = true
  doc.result = ''
  doc.resultRows = []
  doc.resultError = ''
  try {
    // 普通用户走 /trial：后端从库里取该 API 的 SQL，客户端不能伪造 SQL
    const res = await trialDsApi(Number(doc.api.id), doc.values)
    const data = res.data
    if (Array.isArray(data)) {
      doc.resultRows = data as Array<Record<string, unknown>>
      doc.result = JSON.stringify(data, null, 2)
    } else {
      doc.result = JSON.stringify(data ?? res, null, 2)
    }
    message.success('试用成功')
  } catch (error) {
    doc.resultError = (error as Error)?.message || '试用失败'
    message.error(doc.resultError)
  } finally {
    doc.testing = false
  }
}

const resultColumns = computed<DataTableColumns<Record<string, unknown>>>(() => {
  const first = doc.resultRows[0]
  if (!first) return []
  return Object.keys(first).map((key) => ({
    title: key,
    key,
    minWidth: 120,
    ellipsis: { tooltip: true },
    render: (row: Record<string, unknown>) => String(row[key] ?? '—'),
  }))
})

const curlSnippet = computed(() => {
  if (!doc.api) return ''
  const url = gatewayUrl(doc.api)
  const origin = new URL(url).origin
  const tokenCmd = `TOKEN=$(curl -s -X POST "${origin}/oauth2/client_token" \\\n  -d "grant_type=client_credentials&client_id=<应用ID>&client_secret=<应用密钥>" | jq -r .client_token)`
  if (methodText(doc.api.reqMethod) === 'GET') {
    const query = Object.entries(doc.values)
      .filter(([, value]) => value !== '')
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
      .join('&')
    const sep = query ? '&' : '?'
    return `${tokenCmd}\ncurl "${url}${query ? `?${query}` : ''}${sep}client_token=$TOKEN"`
  }
  return `${tokenCmd}\ncurl -X POST "${url}?client_token=$TOKEN" \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(doc.values)}'`
})

async function copy(text: string, tip = '已复制') {
  try {
    await navigator.clipboard.writeText(text)
    message.success(tip)
  } catch {
    message.warning('复制失败，请手动选择')
  }
}

onMounted(async () => {
  await load()
  void loadApplies()
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="数据服务"
      description="像找应用一样找数据接口：看懂说明、填参数试一下、复制调用方式；开通授权后即可接入。"
      :count="filtered.length"
    >
      <template #actions>
        <NButton :loading="loading" @click="load">
          <template #icon><PhArrowsClockwise :size="15" /></template>
          刷新
        </NButton>
        <NDropdown v-if="canManage" :options="manageOptions" @select="goManage">
          <NButton secondary>管理服务</NButton>
        </NDropdown>
      </template>
    </PageHeader>

    <NCard size="small">
      <NTabs :value="activeTab" type="line" size="small" @update:value="switchTab">
        <NTabPane name="catalog">
          <template #tab>服务目录（{{ filtered.length }}）</template>
        </NTabPane>
        <NTabPane name="applies">
          <template #tab>我的申请（{{ applies.length }}）</template>
        </NTabPane>
        <NTabPane name="calls">
          <template #tab>我的调用</template>
        </NTabPane>
      </NTabs>
    </NCard>

    <template v-if="activeTab === 'catalog'">
    <!-- 搜索 + 分类：普通用户按业务词找，不按技术字段找 -->
    <NCard size="small">
      <div class="flex flex-col gap-3">
        <NInput v-model:value="keyword" size="large" clearable placeholder="搜索：客户、订单、手机号…" @keydown.enter.prevent>
          <template #prefix><PhMagnifyingGlass :size="16" /></template>
        </NInput>
        <div class="flex flex-wrap items-center gap-2">
          <NButton
            v-for="option in catOptions"
            :key="String(option.value)"
            size="small"
            :type="activeCat === option.value ? 'primary' : 'default'"
            :secondary="activeCat === option.value"
            @click="activeCat = option.value as string | null"
          >
            {{ option.label }}
          </NButton>
          <NButton v-if="keyword || activeCat" size="small" quaternary @click="resetFilters">清空筛选</NButton>
        </div>
      </div>
    </NCard>

    <div v-if="error" class="rounded-md px-3 py-2 text-[13px]" :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }">
      {{ error }}
      <NButton text type="primary" size="tiny" class="ml-2" @click="load">重试</NButton>
    </div>

    <NSpin :show="loading">
      <div v-if="!filtered.length && !loading" class="py-10">
        <EmptyState
          title="没有匹配的数据服务"
          description="换个业务词试试，或清空分类筛选；接口由数据管理员发布后才能在这里看到。"
        />
      </div>

      <div v-else class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        <NCard
          v-for="api in filtered"
          :key="api.id"
          size="small"
          class="group cursor-pointer transition-shadow hover:shadow-md"
          @click="openDoc(api)"
        >
          <div class="flex h-full flex-col gap-2">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="truncate text-[14px] font-semibold" :style="{ color: 'var(--qd-text-primary)' }">
                  {{ api.name }}
                </div>
                <div class="qd-caption mt-0.5">{{ catNameByCode.get(api.catCode || '') || api.catName || '未分类' }}</div>
              </div>
              <NTag size="small" :bordered="false" :type="api.reqMethod === '2' ? 'warning' : 'success'">
                {{ methodText(api.reqMethod) }}
              </NTag>
            </div>

            <div class="line-clamp-2 min-h-[36px] text-[12px]" :style="{ color: 'var(--qd-text-secondary)' }">
              {{ api.description || '该服务暂无说明，点开查看参数与返回字段。' }}
            </div>

            <div class="mt-auto flex items-center justify-between border-t pt-2 text-[12px]" :style="{ borderColor: 'var(--qd-border)' }">
              <span class="qd-mono truncate">{{ api.apiUrl }}</span>
              <span class="flex shrink-0 items-center gap-1" :style="{ color: 'var(--qd-brand-700)' }">
                查看文档
                <PhArrowRight :size="13" />
              </span>
            </div>
          </div>
        </NCard>
      </div>
    </NSpin>
    </template>

    <template v-else-if="activeTab === 'applies'">
      <NCard size="small">
        <NSpin :show="appliesLoading">
          <NDataTable
            v-if="applies.length"
            :columns="applyColumns"
            :data="applies"
            size="small"
            :row-key="(row: DsApiApplyItem) => row.id as number"
            :scroll-x="1000"
            :max-height="'calc(100vh - 320px)'"
          />
          <EmptyState
            v-else
            title="还没有申请记录"
            description="到「服务目录」打开一个服务，点「申请开通」提交用途；通过后管理员会为你的应用完成授权。"
          />
        </NSpin>
      </NCard>
    </template>

    <template v-else-if="activeTab === 'calls'">
      <NCard size="small">
        <div class="mb-2 flex items-center justify-between">
          <span class="qd-caption">只显示当前账号发起的调用（最近 50 条）</span>
          <NButton size="tiny" quaternary :loading="callsLoading" @click="loadMyCalls">刷新</NButton>
        </div>
        <NSpin :show="callsLoading">
          <NDataTable
            v-if="myCalls.length"
            :columns="myCallColumns"
            :data="myCalls"
            size="small"
            :row-key="(row: DsApiLogItem) => row.id as number"
            :scroll-x="900"
            :max-height="'calc(100vh - 340px)'"
          />
          <EmptyState
            v-else
            title="还没有调用记录"
            description="开通服务后，用应用凭据调用；这里会显示你自己的调用结果和错误信息。"
          />
        </NSpin>
      </NCard>
    </template>

    <!-- 服务文档 + 在线试用 -->
    <NDrawer v-model:show="doc.show" :width="760" placement="right">
      <NDrawerContent :title="doc.api?.name || '服务文档'" closable>
        <div v-if="doc.api" class="flex flex-col gap-4 text-[13px]">
          <div class="text-[13px]" :style="{ color: 'var(--qd-text-secondary)' }">
            {{ doc.api.description || '该服务暂无详细说明。' }}
          </div>

          <div class="flex flex-wrap items-center gap-2 text-[12px]">
            <NTag size="small" :bordered="false" :type="doc.api.reqMethod === '2' ? 'warning' : 'success'">
              {{ methodText(doc.api.reqMethod) }}
            </NTag>
            <span class="qd-mono">{{ gatewayUrl(doc.api) }}</span>
            <NButton size="tiny" quaternary @click="copy(gatewayUrl(doc.api), '地址已复制')">
              <template #icon><PhCopy :size="13" /></template>
              复制
            </NButton>
          </div>

          <div class="grid grid-cols-3 gap-3 text-[12px]">
            <div>
              <div class="qd-caption">分类</div>
              <div>{{ catNameByCode.get(doc.api.catCode || '') || doc.api.catName || '未分类' }}</div>
            </div>
            <div>
              <div class="qd-caption">版本</div>
              <div>{{ doc.api.apiVersion || '—' }}</div>
            </div>
            <div>
              <div class="qd-caption">更新</div>
              <div>{{ formatRelativeTime(doc.api.updateTime || doc.api.createTime) }}</div>
            </div>
          </div>

          <div v-if="doc.reqParams.length">
            <div class="qd-caption mb-2">请求参数</div>
            <div class="overflow-hidden rounded-md border" :style="{ borderColor: 'var(--qd-border)' }">
              <table class="w-full text-[12px]">
                <thead :style="{ background: 'var(--qd-bg-sunken)' }">
                  <tr>
                    <th class="px-3 py-1.5 text-left font-medium">参数</th>
                    <th class="px-3 py-1.5 text-left font-medium">说明</th>
                    <th class="w-[70px] px-3 py-1.5 text-left font-medium">必填</th>
                    <th class="px-3 py-1.5 text-left font-medium">示例</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="param in doc.reqParams" :key="param.paramName" class="border-t" :style="{ borderColor: 'var(--qd-border)' }">
                    <td class="qd-mono px-3 py-1.5">{{ param.paramName }}</td>
                    <td class="px-3 py-1.5">{{ param.paramComment || '—' }}</td>
                    <td class="px-3 py-1.5">{{ param.nullable === '0' ? '是' : '否' }}</td>
                    <td class="qd-mono px-3 py-1.5">{{ param.exampleValue || '—' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <div class="qd-caption mb-2">返回字段（{{ doc.resParams.length }}）</div>
            <div v-if="!doc.resParams.length" class="qd-caption text-[12px]">该服务未声明返回字段，以试用结果为准。</div>
            <div v-else class="flex flex-wrap gap-1">
              <NTag v-for="field in doc.resParams.slice(0, 24)" :key="field.fieldName" size="small" :bordered="false">
                {{ field.fieldName }}<span class="qd-caption"> · {{ field.dataType || '—' }}</span>
              </NTag>
              <span v-if="doc.resParams.length > 24" class="qd-caption">等 {{ doc.resParams.length }} 个字段</span>
            </div>
          </div>

          <div class="qd-divider" />

          <!-- 试用：普通用户不需要先建应用 -->
          <div>
            <div class="flex items-center justify-between">
              <div>
                <div class="text-[13px] font-medium">在线试用</div>
                <div class="qd-caption">用示例值直接查一次，不会产生调用日志、不需要密钥。</div>
              </div>
              <NButton type="primary" :loading="doc.testing" @click="runTest">
                <template #icon><PhPlay :size="14" /></template>
                运行
              </NButton>
            </div>
            <div v-if="doc.reqParams.length" class="mt-2 flex flex-wrap gap-2">
              <div v-for="param in doc.reqParams" :key="`try-${param.paramName}`" class="flex flex-col gap-1">
                <span class="qd-caption">{{ param.paramComment || param.paramName }}</span>
                <NInput v-model:value="doc.values[param.paramName]" size="small" class="w-[160px]" :placeholder="param.exampleValue || '参数值'" />
              </div>
            </div>
            <div v-if="doc.resultError" class="mt-2 rounded-md px-3 py-2 text-[12px]" :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }">
              {{ doc.resultError }}
            </div>
            <div v-else-if="doc.resultRows.length" class="mt-2 max-h-[280px] overflow-auto">
              <NDataTable :columns="resultColumns" :data="doc.resultRows.slice(0, 50)" size="small" :scroll-x="640" :max-height="260" />
              <div class="qd-caption mt-1">返回 {{ doc.resultRows.length }} 行（最多展示 50 行）</div>
            </div>
            <pre v-else-if="doc.result" class="qd-mono mt-2 max-h-[240px] overflow-auto rounded-md p-3 text-[12px]" :style="{ background: 'var(--qd-bg-sunken)' }">{{ doc.result }}</pre>
          </div>

          <div class="qd-divider" />

          <div>
            <div class="flex items-center justify-between">
              <div class="text-[13px] font-medium">调用示例</div>
              <NButton size="tiny" quaternary @click="copy(curlSnippet, '调用示例已复制')">
                <template #icon><PhCopy :size="13" /></template>
                复制
              </NButton>
            </div>
            <pre class="qd-mono mt-2 overflow-auto rounded-md p-3 text-[12px]" :style="{ background: 'var(--qd-bg-sunken)' }">{{ curlSnippet }}</pre>
            <div class="qd-caption mt-1">把 &lt;你的应用ID&gt; / &lt;你的应用密钥&gt; 换成应用管理里分配的凭据。</div>
          </div>

          <div class="rounded-md px-3 py-3" :style="{ background: 'var(--qd-bg-sunken)' }">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2 text-[13px] font-medium">
                <PhShieldCheck :size="16" />
                开通状态
              </div>
              <NTag size="small" :bordered="false" :type="statusTone(docApply?.status)">
                {{ docApply ? statusText(docApply.status) : '未申请' }}
              </NTag>
            </div>

            <div v-if="docApply?.status === '2'" class="qd-caption mt-1">
              已开通。可用应用凭据直接调用；审批通过时已自动授权你名下的应用。
            </div>
            <div v-else-if="docApply?.status === '0'" class="qd-caption mt-1">
              申请已提交，等待管理员审批；结果会显示在「我的申请」。
            </div>
            <div v-else-if="docApply?.status === '3'" class="qd-caption mt-1">
              申请被拒绝{{ docApply.approvalReason ? `：${docApply.approvalReason}` : '' }}；可以修改用途后重新申请。
            </div>
            <div v-else class="qd-caption mt-1">
              该服务需要开通：提交用途后由管理员审批，通过后自动授权你名下的应用。
            </div>

            <div class="mt-2 flex items-center gap-2">
              <NButton
                v-if="!docApply || docApply.status === '3' || docApply.status === '4'"
                type="primary"
                size="small"
                @click="openApply(doc.api as DsApiItem)"
              >
                申请开通
              </NButton>
              <NButton v-else-if="docApply.status === '2'" size="small" @click="activeTab = 'calls'; switchTab('calls')">
                查看我的调用
              </NButton>
              <span v-else class="qd-caption">等待管理员处理</span>
            </div>
          </div>
        </div>
      </NDrawerContent>
    </NDrawer>

    <NModal v-model:show="applyModal.show" :mask-closable="false">
      <NCard size="small" class="w-[540px]" title="申请开通服务">
        <div class="flex flex-col gap-3">
          <div class="rounded-md px-3 py-2 text-[13px]" :style="{ background: 'var(--qd-bg-sunken)' }">
            {{ applyModal.api?.name }}（{{ methodText(applyModal.api?.reqMethod) }} {{ applyModal.api?.apiUrl }}）
          </div>
          <div>
            <div class="qd-caption mb-1">申请用途</div>
            <NInput
              v-model:value="applyModal.reason"
              type="textarea"
              :rows="3"
              placeholder="如：客户运营看板需要按城市查询客户价值分层"
            />
          </div>
          <div>
            <div class="qd-caption mb-1">有效期</div>
            <NSelect
              v-model:value="applyModal.validType"
              :options="[
                { label: '长期有效', value: '1' },
                { label: '指定时间段', value: '2' },
              ]"
            />
          </div>
          <div v-if="applyModal.validType === '2'" class="grid grid-cols-2 gap-3">
            <div>
              <div class="qd-caption mb-1">开始日期</div>
              <NDatePicker v-model:formatted-value="applyModal.start" value-format="yyyy-MM-dd" type="date" clearable class="w-full" />
            </div>
            <div>
              <div class="qd-caption mb-1">结束日期</div>
              <NDatePicker v-model:formatted-value="applyModal.end" value-format="yyyy-MM-dd" type="date" clearable class="w-full" />
            </div>
          </div>
          <div class="qd-caption">提交后由数据管理员审批；通过后会自动授权你名下的应用。</div>
        </div>
        <template #footer>
          <div class="flex justify-end gap-2">
            <NButton @click="applyModal.show = false">取消</NButton>
            <NButton type="primary" :loading="applyModal.saving" @click="submitApply">提交申请</NButton>
          </div>
        </template>
      </NCard>
    </NModal>
  </div>
</template>
