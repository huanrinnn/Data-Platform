<script setup lang="ts">
import { computed, h, onMounted, reactive, ref, watch } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NForm,
  NFormItem,
  NInput,
  NPopconfirm,
  NRadio,
  NRadioGroup,
  NSelect,
  NSpace,
  NTag,
  useMessage,
  type DataTableColumns,
} from 'naive-ui'
import { PhArrowsClockwise, PhLightning, PhMagnifyingGlass, PhPencilSimple, PhPlus, PhTrash } from '@phosphor-icons/vue'
import { NSwitch } from 'naive-ui'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useTable } from '@/composables/useTable'
import {
  createMcTask,
  deleteMcTask,
  getMcTask,
  listMcTask,
  listMcTaskScopes,
  runMcTaskOnce,
  updateMcTask,
  updateMcTaskRelease,
  updateMcTaskScheduleRelease,
  type McTaskItem,
  type McTaskPayload,
  type McTaskScope,
} from '@/api/mc/task'
import { listDppDataSource, type DataSourceItem } from '@/api/da/datasource'
import { listSourceSystem, type SourceSystemItem } from '@/api/att/sourceSystem'
import { listUser, type SysUser } from '@/api/system/user'
import ScheduleEditor from '@/views/dpp/task/components/ScheduleEditor.vue'
import { formatDateTime } from '@/utils/format'
import { useProjectStore } from '@/stores/project'

/**
 * 采集任务（数据治理）
 *
 * 采集只读取数据源的库表结构，不改业务数据。
 * 链路：采集任务 → 采集实例（看结果）→ 元数据台账（补全/发布）→ 资产目录。
 */
const message = useMessage()
const project = useProjectStore()

const filters = reactive({ name: '', datasourceId: null as number | null })
const datasources = ref<DataSourceItem[]>([])
const sourceSystems = ref<SourceSystemItem[]>([])
const users = ref<SysUser[]>([])
const running = ref<number | null>(null)

const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<McTaskItem>(
  (query) =>
    listMcTask({
      ...(query as Parameters<typeof listMcTask>[0]),
      projectId: project.currentId ?? undefined,
      projectCode: project.currentCode || undefined,
    }) as never,
  filters,
)
watch(
  () => project.currentId,
  () => {
    void listDppDataSource({ pageNum: 1, pageSize: 200, projectCode: project.currentCode || undefined })
      .then((res) => (datasources.value = res.data?.rows || []))
      .catch(() => undefined)
    fetch()
  },
)

const modeOptions = [
  { label: '全量采集', value: '0' },
  { label: '增量采集', value: '1' },
]

// ---- 新建 / 编辑抽屉 ----
const drawer = reactive({ show: false, saving: false, editing: false })
const dbOptions = ref<Array<{ label: string; value: string }>>([])
const scopesLoading = ref(false)

const form = reactive({
  id: null as number | null,
  name: '',
  datasourceId: null as number | null,
  sourceSystemId: null as number | null,
  collectionMode: '0',
  // 默认「自定义库」：同一数据源只允许一个「全部库」任务，自定义库可多任务共存
  collectionScope: '1',
  collectType: '1',
  cronExpression: '0 0 2 * * ?',
  leaderPhone: '',
  leader: null,
  description: '',
  scopeKeys: [] as string[],
})

const datasourceOptions = computed(() =>
  datasources.value.map((item) => ({ label: item.datasourceName || String(item.id), value: item.id as number })),
)
const sourceSystemOptions = computed(() =>
  sourceSystems.value.map((item) => ({ label: item.name || String(item.id), value: item.id })),
)
const isCustomScope = computed(() => form.collectionScope === '1')

/** 负责人下拉：选人后自动带出电话（与同步/加工任务一致） */
const userOptions = computed(() =>
  users.value.map((item: SysUser) => ({
    label: item.nickName ? `${item.nickName}（${item.userName || ''}）` : (item.userName || String(item.userId)),
    value: item.userId as number,
  })),
)

function onLeaderChange(userId: number | null) {
  const user = users.value.find((item: SysUser) => item.userId === userId)
  form.leaderPhone = user?.phonenumber || ''
}

async function loadScopeOptions(datasourceId: number | null) {
  dbOptions.value = []
  form.scopeKeys = []
  if (!datasourceId) return
  scopesLoading.value = true
  try {
    const res = await listMcTaskScopes(datasourceId)
    const list = res.data || []
    dbOptions.value = list.map((scope: McTaskScope) => {
      const key = scope.schemaName ? `${scope.dbName}.${scope.schemaName}` : (scope.dbName || '')
      return { label: key || '—', value: key }
    })
  } catch {
    dbOptions.value = []
    // 默认全选，用户可再裁剪
    form.scopeKeys = dbOptions.value.map((item) => item.value)
  } finally {
    scopesLoading.value = false
  }
}

function onDatasourceChange(value: number | null) {
  void loadScopeOptions(value)
}

function resetForm() {
  Object.assign(form, {
    id: null,
    name: '',
    datasourceId: null,
    sourceSystemId: null,
    collectionMode: '0',
    collectionScope: '1',
    collectType: '1',
    cronExpression: '0 0 2 * * ?',
    leaderPhone: '',
    leader: null,
    description: '',
    scopeKeys: [],
  })
  dbOptions.value = []
}

function openCreate() {
  resetForm()
  drawer.editing = false
  drawer.show = true
}

async function openEdit(row: McTaskItem) {
  resetForm()
  drawer.editing = true
  drawer.show = true
  Object.assign(form, {
    id: row.id,
    name: row.name || '',
    datasourceId: row.datasourceId ?? null,
    sourceSystemId: row.sourceSystemId ?? null,
    collectionMode: row.collectionMode || '0',
    collectionScope: row.collectionScope || '1',
    collectType: row.collectType || '1',
    leader: row.leader ?? null,
    leaderPhone: row.leaderPhone || '',
    description: row.description || '',
  })
  await loadScopeOptions(form.datasourceId)
  try {
    const detail = await getMcTask(row.id)
    const data = detail.data
    if (data?.scopeSaveReqVOS?.length) {
      form.scopeKeys = data.scopeSaveReqVOS
        .map((s) => (s.schemaName ? `${s.dbName}.${s.schemaName}` : (s.dbName || '')))
        .filter(Boolean)
    }
  } catch {
    /* 详情取不到时用列表行兜底 */
  }
}

async function submit() {
  if (!form.name.trim()) return message.warning('请填写任务名称')
  if (!form.datasourceId) return message.warning('请选择数据源')
  // mc_task.source_system_id 是后端 NOT NULL 字段
  if (!form.sourceSystemId) return message.warning('请选择来源系统')
  if (isCustomScope.value && !form.scopeKeys.length) return message.warning('采集范围为「自定义库」时，至少要选一个库')

  const sourceSystem = sourceSystems.value.find((item) => item.id === form.sourceSystemId)
  // db_type / source_system_id / source_system_name 都是后端 NOT NULL 字段
  const datasource = datasources.value.find((item) => item.id === form.datasourceId)
  const payload: McTaskPayload = {
    id: form.id ?? undefined,
    name: form.name.trim(),
    datasourceId: form.datasourceId,
    projectId: project.currentId ?? undefined,
    projectCode: project.currentCode || undefined,
    sourceSystemId: form.sourceSystemId ?? undefined,
    sourceSystemName: sourceSystem?.name || '',
    dbType: datasource?.datasourceType || 'MySql',
    collectionMode: form.collectionMode,
    collectionScope: form.collectionScope,
    collectType: form.collectType,
    // 本地调度用 Quartz（不依赖 DolphinScheduler）
    scheduler: 'QUARTZ',
    cronExpression: form.cronExpression,
    leader: form.leader ?? undefined,
    leaderPhone: form.leaderPhone || undefined,
    description: form.description || undefined,
    scopeSaveReqVOS: isCustomScope.value
      ? form.scopeKeys.map((key) => {
          const [dbName, schemaName] = key.split('.')
          return schemaName ? { dbName, schemaName } : { dbName }
        })
      : undefined,
  }
  drawer.saving = true
  try {
    if (drawer.editing && form.id) await updateMcTask(payload)
    else await createMcTask(payload)
    message.success(drawer.editing ? '已保存' : '已创建采集任务')
    drawer.show = false
    fetch()
  } catch {
    /* 错误提示由请求层统一处理 */
  } finally {
    drawer.saving = false
  }
}

const toggling = ref<number | null>(null)

/** 启用/停用任务：停用前先把调度停掉（后端要求调度在线时不能直接停用任务） */
async function toggleStatus(row: McTaskItem, next: boolean) {
  toggling.value = row.id
  try {
    if (!next) await updateMcTaskScheduleRelease(row.id, '0')
    await updateMcTaskRelease(row.id, next ? '1' : '0')
    message.success(next ? '已启用' : '已停用')
    fetch()
  } catch {
    /* 错误提示由请求层统一处理 */
  } finally {
    toggling.value = null
  }
}

async function remove(row: McTaskItem) {
  try {
    await deleteMcTask(row.id)
    message.success('已删除')
    fetch()
  } catch {
    /* 错误提示由请求层统一处理 */
  }
}

async function runOnce(row: McTaskItem) {
  running.value = row.id
  try {
    await runMcTaskOnce(row.id)
    message.success('已触发采集，稍后到「采集实例」查看结果')
    fetch()
  } catch {
    /* 错误提示由请求层统一处理 */
  } finally {
    running.value = null
  }
}

const columns = computed<DataTableColumns<McTaskItem>>(() => [
  {
    title: '任务名称',
    key: 'name',
    minWidth: 180,
    render: (row) => h('span', { class: 'font-medium' }, row.name || '—'),
  },
  { title: '来源系统', key: 'sourceSystemName', width: 150, render: (row) => row.sourceSystemName || '—' },
  {
    title: '数据源',
    key: 'datasourceId',
    width: 170,
    render: (row) => datasources.value.find((d) => d.id === row.datasourceId)?.datasourceName || `#${row.datasourceId ?? '—'}`,
  },
  {
    title: '采集模式',
    key: 'collectionMode',
    width: 110,
    render: (row) => (row.collectionMode === '1' ? '增量' : row.collectionMode === '0' ? '全量' : '—'),
  },
  {
    title: '采集范围',
    key: 'collectionScope',
    width: 110,
    render: (row) => (row.collectionScope === '1' ? '自定义库' : row.collectionScope === '2' ? '全部库' : '—'),
  },
  {
    title: '状态',
    key: 'status',
    width: 110,
    render: (row) =>
      h(NSwitch, {
        size: 'small',
        value: row.status === '1',
        loading: toggling.value === row.id,
        'onUpdate:value': (value: boolean) => toggleStatus(row, value),
      }),
  },
  {
    title: '创建时间',
    key: 'createTime',
    width: 165,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.createTime)),
  },
  {
    title: '操作',
    key: '__actions',
    width: 230,
    fixed: 'right',
    render: (row) =>
      h('div', { class: 'flex items-center gap-1' }, [
        h(
          NButton,
          { size: 'tiny', quaternary: true, type: 'primary', loading: running.value === row.id, onClick: () => runOnce(row) },
          { default: () => '立即采集', icon: () => h(PhLightning, { size: 14 }) },
        ),
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => openEdit(row) },
          { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) },
        ),
        h(
          NPopconfirm,
          { onPositiveClick: () => remove(row) },
          {
            trigger: () =>
              h(
                NButton,
                { size: 'tiny', quaternary: true, type: 'error' },
                { default: () => '删除', icon: () => h(PhTrash, { size: 14 }) },
              ),
            default: () => '删除后该任务的采集记录仍会保留，确认删除？',
          },
        ),
      ]),
  },
])

onMounted(async () => {
  await Promise.all([
    listDppDataSource({ pageNum: 1, pageSize: 200, projectCode: project.currentCode || undefined })
      .then((res) => (datasources.value = res.data?.rows || []))
      .catch(() => undefined),
    listSourceSystem({ pageNum: 1, pageSize: 200 })
      .then((res) => (sourceSystems.value = res.data?.rows || []))
      .catch(() => undefined),
    listUser({ pageNum: 1, pageSize: 200 } as Parameters<typeof listUser>[0])
      .then((res) => {
        const page = res as unknown as { rows?: SysUser[]; data?: { rows?: SysUser[] } }
        users.value = page.rows || page.data?.rows || []
      })
      .catch(() => undefined),
  ])
  if (project.currentId) await fetch()
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="采集任务"
      description="采集只读取数据源的库表结构，不改业务数据；执行结果到「采集实例」看，采到的表到「元数据台账」治理发布。"
      :count="pagination.itemCount"
    >
      <template #actions>
        <NButton secondary :loading="loading" @click="fetch">
          <template #icon><PhArrowsClockwise :size="16" /></template>
          刷新
        </NButton>
        <NButton type="primary" @click="openCreate">
          <template #icon><PhPlus :size="16" /></template>
          新增采集任务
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
          <label class="qd-caption" for="mc-task-name">任务名称</label>
          <NInput id="mc-task-name" v-model:value="filters.name" placeholder="按名称搜索" clearable class="w-[200px]" @keydown.enter="search">
            <template #prefix><PhMagnifyingGlass :size="14" /></template>
          </NInput>
        </div>
        <div class="flex flex-col gap-1">
          <span class="qd-caption">数据源</span>
          <NSelect v-model:value="filters.datasourceId" :options="datasourceOptions" clearable class="w-[200px]" />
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
        :row-key="(row: McTaskItem) => row.id"
        :scroll-x="1180"
        size="small"
      >
        <template #empty>
          <EmptyState title="还没有采集任务" description="点右上角「新增采集任务」，选好数据源和采集范围即可。">
            <NButton size="small" type="primary" @click="openCreate">新增采集任务</NButton>
          </EmptyState>
        </template>
      </NDataTable>
    </NCard>

    <NDrawer v-model:show="drawer.show" :width="520" placement="right">
      <NDrawerContent :title="drawer.editing ? '编辑采集任务' : '新增采集任务'" closable>
        <NForm :model="form" label-placement="top">
          <NFormItem label="任务名称" required>
            <NInput v-model:value="form.name" placeholder="如：平台库采集" />
          </NFormItem>
          <NFormItem label="数据源" required>
            <NSelect
              v-model:value="form.datasourceId"
              :options="datasourceOptions"
              placeholder="选择要采集的数据源"
              filterable
              @update:value="onDatasourceChange"
            />
          </NFormItem>
          <NFormItem label="来源系统" required>
            <NSelect v-model:value="form.sourceSystemId" :options="sourceSystemOptions" placeholder="选择来源系统" filterable />
          </NFormItem>
          <div class="grid grid-cols-2 gap-x-4">
            <NFormItem label="采集模式">
              <NSelect v-model:value="form.collectionMode" :options="modeOptions" />
            </NFormItem>
            <NFormItem label="采集类型">
              <NSelect
                v-model:value="form.collectType"
                :options="[
                  { label: '采集（表结构）', value: '1' },
                  { label: 'DDL 变更', value: '2' },
                ]"
              />
            </NFormItem>
          </div>
          <NFormItem label="采集范围">
            <NRadioGroup v-model:value="form.collectionScope">
              <NRadio value="2">全部库</NRadio>
              <NRadio value="1">自定义库</NRadio>
            </NRadioGroup>
          </NFormItem>
          <NFormItem v-if="isCustomScope" label="选择库" required>
            <NSelect
              v-model:value="form.scopeKeys"
              :options="dbOptions"
              :loading="scopesLoading"
              multiple
              filterable
              placeholder="先选数据源，再选择要采集的库"
            />
          </NFormItem>
          <NFormItem label="调度">
            <div class="w-full">
              <div class="qd-caption mb-1">Quartz（本地调度），与数据同步/加工任务的调度配置方式一致</div>
              <ScheduleEditor v-model:cron="form.cronExpression" />
            </div>
          </NFormItem>
          <div class="grid grid-cols-2 gap-x-4">
            <NFormItem label="负责人">
              <NSelect
                v-model:value="form.leader"
                :options="userOptions"
                placeholder="选择负责人"
                clearable
                filterable
                @update:value="onLeaderChange"
              />
            </NFormItem>
            <NFormItem label="负责人电话">
              <NInput v-model:value="form.leaderPhone" placeholder="选负责人后自动填充，可修改" />
            </NFormItem>
          </div>
          <NFormItem label="描述">
            <NInput v-model:value="form.description" type="textarea" :rows="2" placeholder="可选" />
          </NFormItem>
        </NForm>
        <template #footer>
          <div class="flex justify-end gap-2">
            <NButton @click="drawer.show = false">取消</NButton>
            <NButton type="primary" :loading="drawer.saving" @click="submit">保存</NButton>
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
