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
  NInputNumber,
  NPopconfirm,
  NSelect,
  NSpace,
  NSpin,
  NSwitch,
  NTag,
  useMessage,
  type DataTableColumns,
  type SelectOption,
} from 'naive-ui'
import {
  PhPlus,
  PhPencilSimple,
  PhTrash,
  PhPlugs,
  PhMagnifyingGlass,
  PhArrowsClockwise,
} from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import StatusTag from '@/components/StatusTag.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useTable } from '@/composables/useTable'
import { useAuthStore } from '@/stores/auth'
import {
  DATASOURCE_TYPES,
  addDataSource,
  clientsTest,
  getDataSource,
  listDppDataSource,
  removeDppOrDa,
  changeDataSourceStatus,
  testConnection,
  updateDataSource,
  type DataSourceItem,
  type DatasourceConfig,
} from '@/api/da/datasource'
import { formatDateTime } from '@/utils/format'
import { listProject, type ProjectItem } from '@/api/att/project'
import { useProjectStore } from '@/stores/project'
import { describeDatasourceError } from './datasource-error'
import { watch } from 'vue'

const message = useMessage()
const auth = useAuthStore()
const project = useProjectStore()

const filters = reactive({ datasourceName: '', datasourceType: null as string | null })

/**
 * 后端 `getDaDatasourceDppPage` 在 projectCode 为空时直接返回空页，
 * 因此这里必须带上当前项目上下文。
 */
const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<DataSourceItem>(
  (q) =>
    listDppDataSource({
      ...(q as Parameters<typeof listDppDataSource>[0]),
      projectCode: project.currentCode,
    } as Parameters<typeof listDppDataSource>[0]),
  filters,
)

// 切换顶栏项目后重新取数
watch(
  () => project.currentId,
  () => fetch(),
)

const rowKey = (row: DataSourceItem) => row.id as number

/** 解析 datasourceConfig（后端存的是 JSON 字符串） */
function parseConfig(raw?: string): DatasourceConfig {
  if (!raw) return {}
  try {
    return JSON.parse(raw) as DatasourceConfig
  } catch {
    return {}
  }
}

// ---------- 表单 ----------
const drawer = reactive({ show: false, isEdit: false, loading: false, saving: false, testing: false })
const formRef = ref<InstanceType<typeof NForm> | null>(null)

const form = reactive({
  id: undefined as number | undefined,
  datasourceName: '',
  datasourceType: 'MySql' as string,
  ip: '',
  port: '3306',
  description: '',
  username: '',
  password: '',
  dbname: '',
  sid: '',
  projectIds: [] as number[],
  /** 创建后是否直接启用（停用的数据源不会被任务引用） */
  enabled: true,
  /** 连不上目标库时仍允许保存（保存为停用状态） */
  skipConnectionValidation: false,
})

/** 编辑时保留原密文密码：留空表示不修改，否则后端会因为缺 password 报"必须包含username、password" */
const originalConfig = ref<DatasourceConfig>({})

const projects = computed<ProjectItem[]>(() => project.list)
const projectOptions = computed<SelectOption[]>(() =>
  projects.value.map((item) => ({ label: item.name || String(item.id), value: item.id })),
)

const typeOptions: SelectOption[] = DATASOURCE_TYPES

/** 各类型的默认端口，切换类型时自动带出 */
const defaultPorts: Record<string, string> = {
  MySql: '3306',
  Oracle: '1521',
  SqlServer: '1433',
  DM8: '5236',
  PostgreSql: '5432',
  Hive: '10000',
  Hdfs: '8020',
  Kafka: '9092',
  Api: '80',
}

function onTypeChange(value: string) {
  if (!form.port || form.port === defaultPorts[form.datasourceType]) {
    form.port = defaultPorts[value] || ''
  }
  form.datasourceType = value
}

/** 组装后端需要的请求体：连接信息塞进 datasourceConfig 的 JSON 字符串 */
function buildPayload(): DataSourceItem {
  const config: DatasourceConfig = {
    username: form.username || undefined,
    // 编辑时用户没改密码则回传原密文，避免后端判定缺少 password
    password: form.password || (originalConfig.value.password as string) || undefined,
    dbname: form.dbname || undefined,
    sid: form.sid || undefined,
  }
  const portNumber = Number(form.port)
  return {
    id: form.id,
    datasourceName: form.datasourceName.trim(),
    datasourceType: form.datasourceType,
    datasourceConfig: JSON.stringify(config),
    ip: form.ip.trim(),
    // 后端 port 是 Long
    port: Number.isFinite(portNumber) ? portNumber : undefined,
    description: form.description,
    validFlag: form.enabled,
    skipConnectionValidation: form.skipConnectionValidation,
    // 必须给关联实体（projectId/projectCode/projectName/dppAssigned），否则研发侧列表查不到
    projectList: form.projectIds
      .map((id) => projects.value.find((item) => item.id === id))
      .filter((item): item is ProjectItem => !!item)
      .map((item) => ({
        projectId: item.id,
        projectCode: item.code,
        projectName: item.name,
        datasourceName: form.datasourceName.trim(),
        validFlag: true,
        dppAssigned: true,
      })),
  }
}

function openCreate() {
  drawer.isEdit = false
  originalConfig.value = {}
  Object.assign(form, {
    id: undefined,
    datasourceName: '',
    datasourceType: 'MySql',
    ip: '',
    port: defaultPorts.MySql,
    description: '',
    username: '',
    password: '',
    dbname: '',
    sid: '',
    // 默认归属当前项目，否则新建后不会出现在研发侧列表里
    projectIds: project.currentId ? [project.currentId] : [],
    enabled: true,
    skipConnectionValidation: false,
  })
  drawer.show = true
}

async function openEdit(row: DataSourceItem) {
  drawer.isEdit = true
  drawer.show = true
  drawer.loading = true
  try {
    const res = await getDataSource(row.id as number)
    const detail = res.data || row
    const config = parseConfig(detail.datasourceConfig)
    originalConfig.value = config
    Object.assign(form, {
      id: detail.id,
      datasourceName: detail.datasourceName || '',
      datasourceType: detail.datasourceType || 'MySql',
      ip: detail.ip || '',
      port: String(detail.port ?? ''),
      description: detail.description || '',
      username: (config.username as string) || '',
      // 密码是密文，留空表示不修改
      password: '',
      dbname: (config.dbname as string) || '',
      sid: (config.sid as string) || '',
      projectIds: (detail.projectList || []).map((item) => item.projectId),
      enabled: detail.validFlag !== false,
      skipConnectionValidation: false,
    })
  } finally {
    drawer.loading = false
  }
}

async function submit() {
  if (!form.datasourceName.trim()) {
    message.warning('请填写数据源名称')
    return
  }
  if (!form.ip.trim()) {
    message.warning('请填写连接地址')
    return
  }
  if (!Number.isFinite(Number(form.port)) || Number(form.port) <= 0) {
    message.warning('请填写有效端口')
    return
  }
  // Kafka / HDFS 等无账号体系，其余类型必须填账号
  const needsAccount = !['Kafka', 'Hdfs'].includes(form.datasourceType)
  if (needsAccount && !form.username.trim()) {
    message.warning('请填写数据库账号')
    return
  }
  // 实测后端规则：密码至少 2 位；不满足时报的是"必须包含username、password"这种误导文案
  if (needsAccount && !drawer.isEdit && form.password.trim().length < 2) {
    message.warning('密码至少 2 位')
    return
  }
  if (form.projectIds.length === 0) {
    message.warning('请至少绑定一个项目，否则数据研发侧看不到该数据源')
    return
  }

  drawer.saving = true
  try {
    const payload = buildPayload()
    if (drawer.isEdit) await updateDataSource(payload)
    else await addDataSource(payload)
    message.success(
      drawer.isEdit
        ? '已保存'
        : form.enabled
          ? '已创建并启用'
          : '已创建（停用状态，可稍后在列表里启用）',
    )
    drawer.show = false
    fetch()
  } catch (error) {
    // 保存失败的确切原因（重复连接信息 / 密码不合规 / 目标库连不上）在这里翻译成人话
    message.error(describeDatasourceError(error))
  } finally {
    drawer.saving = false
  }
}

async function onTestForm() {
  drawer.testing = true
  try {
    const res = await testConnection(buildPayload())
    // 后端老实现会返回 HTTP 200 + data=false，必须判断 data，不能只看请求成功
    if (res.data !== true) {
      message.error('连接失败：请检查库名、账号或密码是否正确')
      return
    }
    message.success('连接成功')
  } catch (error) {
    message.error(describeDatasourceError(error))
  } finally {
    drawer.testing = false
  }
}

async function onTestRow(row: DataSourceItem) {
  try {
    await clientsTest(row.id as number)
    message.success(`「${row.datasourceName}」连接正常`)
  } catch {
    /* 失败原因由请求层提示 */
  }
}

/**
 * 启用 / 停用。
 * `validFlag` 就是数据源的启用状态（实测 GET editDatasourceStatus/{id}/1 后 validFlag 变 true），
 * 停用的数据源不会被任务引用，所以这里必须给出一键启用的入口。
 */
const statusBusyId = ref<number | null>(null)
async function onToggleStatus(row: DataSourceItem) {
  if (!row.id) return
  const next = row.validFlag === false ? 1 : 0
  statusBusyId.value = row.id
  try {
    await changeDataSourceStatus(row.id, next as 0 | 1)
    row.validFlag = next === 1
    message.success(next === 1 ? `已启用「${row.datasourceName}」` : `已停用「${row.datasourceName}」`)
    fetch()
  } catch (error) {
    message.error((error as Error)?.message || '状态切换失败')
  } finally {
    statusBusyId.value = null
  }
}

async function remove(row: DataSourceItem) {
  try {
    await removeDppOrDa(row.id as number, 1)
    message.success('已删除')
    fetch()
  } catch {
    /* 错误提示由请求层统一处理 */
  }
}

const columns = computed<DataTableColumns<DataSourceItem>>(() => [
  {
    title: '数据源名称',
    key: 'datasourceName',
    minWidth: 180,
    render: (row) => h('span', { class: 'font-medium' }, row.datasourceName || '—'),
  },
  {
    title: '类型',
    key: 'datasourceType',
    width: 120,
    render: (row) =>
      h(NTag, { size: 'small', bordered: false, type: 'info' }, { default: () => row.datasourceType || '—' }),
  },
  {
    title: '连接地址',
    key: 'ip',
    width: 200,
    render: (row) => h('span', { class: 'qd-mono text-[13px]' }, `${row.ip || '—'}${row.port ? ':' + row.port : ''}`),
  },
  {
    title: '库 / SID',
    key: 'dbname',
    width: 150,
    render: (row) => {
      const config = parseConfig(row.datasourceConfig)
      return h('span', { class: 'qd-mono text-[13px]' }, (config.dbname as string) || (config.sid as string) || '—')
    },
  },
  {
    title: '关联项目',
    key: 'projectName',
    width: 160,
    ellipsis: { tooltip: true },
    render: (row) => {
      const names = (row.projectList || []).map((item) => item.projectName).filter(Boolean)
      return names.length ? names.join('、') : row.projectName || '—'
    },
  },
  {
    title: '状态',
    key: 'validFlag',
    width: 100,
    render: (row) =>
      h(StatusTag, {
        label: row.validFlag === false ? '已停用' : '已启用',
        tone: row.validFlag === false ? 'warning' : 'success',
      }),
  },
  {
    title: '创建时间',
    key: 'createTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.createTime)),
  },
  {
    title: '操作',
    key: '__actions',
    width: 210,
    fixed: 'right',
    render: (row) => {
      const buttons = []
      if (auth.hasPermi('da:datasource:edit')) {
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openEdit(row) },
            { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) },
          ),
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => onTestRow(row) },
            { default: () => '试连', icon: () => h(PhPlugs, { size: 14 }) },
          ),
          // 停用的数据源不能被任务引用，必须给出一键启用入口
          h(
            NButton,
            {
              size: 'tiny',
              quaternary: true,
              type: row.validFlag === false ? 'primary' : 'default',
              loading: statusBusyId.value === row.id,
              onClick: () => onToggleStatus(row),
            },
            { default: () => (row.validFlag === false ? '启用' : '停用') },
          ),
        )
      }
      if (auth.hasPermi('da:datasource:remove')) {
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
              default: () => `确认删除数据源「${row.datasourceName}」？已引用它的任务会失效。`,
            },
          ),
        )
      }
      return h('div', { class: 'flex items-center gap-1' }, buttons)
    },
  },
])

onMounted(async () => {
  // 顶栏切换器与路由守卫已准备过上下文，这里只兜底
  await project.load()
  fetch()
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="数据源"
      description="数据研发任务的取数与写入目标。连接信息加密存储，编辑时密码留空表示不修改。"
      :count="pagination.itemCount"
    >
      <template #actions>
        <NButton secondary :loading="loading" @click="fetch">
          <template #icon><PhArrowsClockwise :size="16" /></template>
          刷新
        </NButton>
        <NButton v-permi="'da:datasource:add'" type="primary" @click="openCreate">
          <template #icon><PhPlus :size="16" /></template>
          新增数据源
        </NButton>
      </template>
    </PageHeader>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="ds-name">名称</label>
          <NInput id="ds-name" v-model:value="filters.datasourceName" placeholder="数据源名称" clearable class="w-[190px]" @keydown.enter="search" />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="ds-type">类型</label>
          <NSelect id="ds-type" v-model:value="filters.datasourceType" :options="typeOptions" placeholder="全部" clearable class="w-[150px]" />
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

    <!-- 数据源按项目隔离：当前项目没有时，明确告知并指向顶栏切换 -->
    <div
      v-if="!loading && !errorText && !rows.length && project.currentCode"
      class="flex flex-wrap items-center gap-2 rounded-md px-3 py-2 text-[13px]"
      :style="{ background: 'var(--qd-info-bg)', color: 'var(--qd-info)' }"
    >
      <span>
        当前项目「{{ project.current?.name || project.currentId }}」在数据研发侧还没有数据源。
        数据源按项目隔离，可在顶栏切换项目查看，或直接新增一个。
      </span>
      <NButton size="tiny" secondary @click="openCreate">新增数据源</NButton>
    </div>

    <NCard size="small">
      <NDataTable
        remote
        :columns="columns"
        :data="rows"
        :loading="loading"
        :pagination="pagination"
        :row-key="rowKey"
        :scroll-x="1120"
        :max-height="'calc(100vh - 320px)'"
        size="small"
      >
        <template #empty>
          <EmptyState title="还没有数据源" description="数据研发任务需要先至少配置一个可用的数据源。">
            <NButton v-if="auth.hasPermi('da:datasource:add')" size="small" type="primary" @click="openCreate">
              <template #icon><PhPlus :size="14" /></template>
              新增数据源
            </NButton>
          </EmptyState>
        </template>
      </NDataTable>
    </NCard>

    <NDrawer v-model:show="drawer.show" :width="520" placement="right">
      <NDrawerContent :title="drawer.isEdit ? '编辑数据源' : '新增数据源'" closable>
        <NSpin :show="drawer.loading">
          <NForm :model="form" label-placement="top">
            <div class="grid grid-cols-2 gap-x-4">
              <NFormItem label="数据源名称" class="col-span-2">
                <NInput v-model:value="form.datasourceName" placeholder="如：订单库（生产）" />
              </NFormItem>
              <NFormItem label="类型">
                <NSelect :value="form.datasourceType" :options="typeOptions" @update:value="onTypeChange" />
              </NFormItem>
              <NFormItem label="端口">
                <NInput v-model:value="form.port" placeholder="按类型自动带出" />
              </NFormItem>
              <NFormItem label="连接地址" class="col-span-2">
                <NInput v-model:value="form.ip" placeholder="IP 或域名" />
              </NFormItem>
              <NFormItem label="用户名">
                <NInput v-model:value="form.username" placeholder="数据库账号" />
              </NFormItem>
              <NFormItem label="密码">
                <NInput
                  v-model:value="form.password"
                  type="password"
                  show-password-on="click"
                  :placeholder="drawer.isEdit ? '留空表示不修改' : '数据库密码'"
                />
              </NFormItem>
              <NFormItem label="库名">
                <NInput v-model:value="form.dbname" placeholder="如 qdata_virtual_app" />
              </NFormItem>
              <NFormItem label="SID">
                <NInput v-model:value="form.sid" placeholder="Oracle 等类型可选" />
              </NFormItem>
              <NFormItem label="绑定项目" class="col-span-2">
                <NSelect
                  v-model:value="form.projectIds"
                  multiple
                  :options="projectOptions"
                  placeholder="选择该数据源归属的项目（数据研发页按项目过滤）"
                  :max-tag-count="3"
                  clearable
                />
              </NFormItem>
              <NFormItem label="描述" class="col-span-2">
                <NInput v-model:value="form.description" type="textarea" :rows="2" placeholder="可选" />
              </NFormItem>
              <NFormItem label="保存后立即启用" class="col-span-2">
                <div class="flex flex-col gap-1">
                  <NSwitch v-model:value="form.enabled" />
                  <span class="qd-caption">
                    停用的数据源不会出现在任务的数据源下拉里，但会保留在列表中（可随时启用）。
                  </span>
                </div>
              </NFormItem>
              <NFormItem label="跳过连接校验" class="col-span-2">
                <div class="flex flex-col gap-1">
                  <NSwitch v-model:value="form.skipConnectionValidation" />
                  <span class="qd-caption">
                    开启后即使目标库当前连不上也能保存（建议同时关闭「立即启用」），等网络通了再启用。
                  </span>
                </div>
              </NFormItem>
            </div>
          </NForm>

          <div
            class="rounded-md px-3 py-2 text-[12px] leading-relaxed"
            :style="{ background: 'var(--qd-bg-sunken)', color: 'var(--qd-text-tertiary)' }"
          >
            连接信息会以 JSON 写入
            <code class="qd-mono">datasourceConfig</code>
            字段并由后端加密存储；建议先「测试连接」再保存。
          </div>
        </NSpin>

        <template #footer>
          <NSpace justify="end">
            <NButton :loading="drawer.testing" @click="onTestForm">
              <template #icon><PhPlugs :size="16" /></template>
              测试连接
            </NButton>
            <NButton @click="drawer.show = false">取消</NButton>
            <NButton type="primary" :loading="drawer.saving" @click="submit">保存</NButton>
          </NSpace>
        </template>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
