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
  NTag,
  useMessage,
  type DataTableColumns,
  type SelectOption,
} from 'naive-ui'
import {
  PhPlus,
  PhPencilSimple,
  PhTrash,
  PhPlay,
  PhListMagnifyingGlass,
  PhMagnifyingGlass,
} from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import StatusTag from '@/components/StatusTag.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useTable } from '@/composables/useTable'
import { useAuthStore } from '@/stores/auth'
import { useDictStore } from '@/stores/dict'
import {
  addJob,
  changeJobStatus,
  cleanJobLog,
  deleteJob,
  deleteJobLog,
  getJob,
  listJob,
  listJobLog,
  runJobOnce,
  updateJob,
  type SysJob,
  type SysJobLog,
} from '@/api/monitor'
import { formatDateTime } from '@/utils/format'

const message = useMessage()
const auth = useAuthStore()
const dict = useDictStore()

const misfireOptions: SelectOption[] = [
  { label: '默认策略', value: '0' },
  { label: '立即触发执行', value: '1' },
  { label: '触发一次执行', value: '2' },
  { label: '不触发立即执行', value: '3' },
]

const filters = reactive({
  jobName: '',
  jobGroup: null as string | null,
  status: null as string | null,
})

const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<Record<string, unknown>>(
  (q) =>
    listJob(q as Parameters<typeof listJob>[0]) as unknown as Promise<{
      rows?: Record<string, unknown>[]
      total?: number
    }>,
  filters,
)

const groupOptions = computed<SelectOption[]>(() =>
  (dict.cache.get('sys_job_group') || []).map((item) => ({
    label: item.dictLabel || item.dictValue || '',
    value: item.dictValue || '',
  })),
)

const statusOptions = computed<SelectOption[]>(() =>
  (dict.cache.get('sys_job_status') || []).map((item) => ({
    label: item.dictLabel || item.dictValue || '',
    value: item.dictValue || '',
  })),
)

const rowKey = (row: Record<string, unknown>) => row.jobId as number

// ---------- 表单 ----------
const drawer = reactive({ show: false, isEdit: false, loading: false, saving: false })

const model = reactive<SysJob>({
  jobId: undefined,
  jobName: '',
  jobGroup: 'DEFAULT',
  invokeTarget: '',
  cronExpression: '',
  misfirePolicy: '1',
  concurrent: '1',
  status: '1',
  remark: '',
})

function openCreate() {
  drawer.isEdit = false
  Object.assign(model, {
    jobId: undefined,
    jobName: '',
    jobGroup: groupOptions.value[0]?.value ?? 'DEFAULT',
    invokeTarget: '',
    cronExpression: '',
    misfirePolicy: '1',
    concurrent: '1',
    status: '1',
    remark: '',
  })
  drawer.show = true
}

async function openEdit(row: Record<string, unknown>) {
  drawer.isEdit = true
  drawer.show = true
  drawer.loading = true
  try {
    const res = await getJob(row.jobId as number)
    Object.assign(model, res.data || row)
  } finally {
    drawer.loading = false
  }
}

async function submit() {
  if (!model.jobName?.trim() || !model.invokeTarget?.trim() || !model.cronExpression?.trim()) {
    message.warning('任务名称、调用目标与 cron 表达式均为必填')
    return
  }
  drawer.saving = true
  try {
    const payload: SysJob = { ...model, jobName: model.jobName.trim() }
    if (drawer.isEdit) await updateJob(payload)
    else await addJob(payload)
    message.success(drawer.isEdit ? '已保存' : '已创建任务')
    drawer.show = false
    fetch()
  } catch {
    /* 错误提示由请求层统一处理 */
  } finally {
    drawer.saving = false
  }
}

async function onToggleStatus(row: Record<string, unknown>) {
  const next = row.status === '0' ? '1' : '0'
  await changeJobStatus(row.jobId as number, next)
  row.status = next
  message.success(next === '0' ? '任务已恢复' : '任务已暂停')
}

async function onRunOnce(row: Record<string, unknown>) {
  await runJobOnce(row.jobId as number, (row.jobGroup as string) || 'DEFAULT')
  message.success('已触发一次执行，结果可在任务日志中查看')
}

async function remove(row: Record<string, unknown>) {
  await deleteJob(row.jobId as number)
  message.success('已删除')
  fetch()
}

// ---------- 任务日志 ----------
const logModal = reactive({ show: false, loading: false })
const logFilters = reactive({ jobName: '', status: null as string | null })
const logRows = ref<SysJobLog[]>([])
const logPagination = reactive({ page: 1, pageSize: 10, itemCount: 0 })

async function loadLogs() {
  logModal.loading = true
  try {
    const res = await listJobLog({
      pageNum: logPagination.page,
      pageSize: logPagination.pageSize,
      jobName: logFilters.jobName || undefined,
      status: logFilters.status || undefined,
    })
    logRows.value = res.rows || []
    logPagination.itemCount = Number(res.total ?? 0)
  } finally {
    logModal.loading = false
  }
}

async function openLogs(row?: Record<string, unknown>) {
  logFilters.jobName = (row?.jobName as string) || ''
  logFilters.status = null
  logPagination.page = 1
  logModal.show = true
  await loadLogs()
}

async function onCleanLogs() {
  await cleanJobLog()
  message.success('任务日志已清空')
  loadLogs()
}

async function onDeleteLog(row: SysJobLog) {
  await deleteJobLog(row.jobLogId as number)
  message.success('日志已删除')
  loadLogs()
}

const logColumns: DataTableColumns<SysJobLog> = [
  { title: '任务名称', key: 'jobName', width: 150, render: (row) => row.jobName || '—' },
  { title: '任务组', key: 'jobGroup', width: 100, render: (row) => row.jobGroup || '—' },
  {
    title: '结果',
    key: 'status',
    width: 90,
    render: (row) =>
      h(StatusTag, { label: row.status === '0' ? '成功' : '失败', tone: row.status === '0' ? 'success' : 'error' }),
  },
  {
    title: '执行信息',
    key: 'jobMessage',
    minWidth: 220,
    ellipsis: { tooltip: true },
    render: (row) => row.jobMessage || '—',
  },
  {
    title: '开始时间',
    key: 'startTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.startTime)),
  },
  {
    title: '结束时间',
    key: 'stopTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.stopTime)),
  },
  {
    title: '操作',
    key: '__op',
    width: 90,
    render: (row) =>
      h(
        NPopconfirm,
        { onPositiveClick: () => onDeleteLog(row), positiveText: '删除', negativeText: '取消' },
        {
          trigger: () => h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, { default: () => '删除' }),
          default: () => '确认删除这条任务日志？',
        },
      ),
  },
]

const columns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  {
    title: '任务名称',
    key: 'jobName',
    minWidth: 160,
    render: (row) => h('span', { class: 'font-medium' }, (row.jobName as string) || '—'),
  },
  {
    title: '任务组',
    key: 'jobGroup',
    width: 110,
    render: (row) => h(NTag, { size: 'small', bordered: false }, { default: () => (row.jobGroup as string) || '—' }),
  },
  {
    title: '调用目标',
    key: 'invokeTarget',
    minWidth: 220,
    ellipsis: { tooltip: true },
    render: (row) => h('span', { class: 'qd-mono text-[12px]' }, (row.invokeTarget as string) || '—'),
  },
  {
    title: 'Cron',
    key: 'cronExpression',
    width: 150,
    render: (row) => h('span', { class: 'qd-mono text-[12px]' }, (row.cronExpression as string) || '—'),
  },
  {
    title: '状态',
    key: 'status',
    width: 96,
    render: (row) =>
      h(StatusTag, {
        label: row.status === '0' ? '运行中' : '已暂停',
        tone: row.status === '0' ? 'success' : 'warning',
      }),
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
    width: 260,
    fixed: 'right',
    render: (row) => {
      const buttons = []
      if (auth.hasPermi('monitor:job:changeStatus')) {
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => onToggleStatus(row) },
            { default: () => (row.status === '0' ? '暂停' : '恢复') },
          ),
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => onRunOnce(row) },
            { default: () => '执行一次', icon: () => h(PhPlay, { size: 14 }) },
          ),
        )
      }
      if (auth.hasPermi('monitor:job:edit')) {
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openEdit(row) },
            { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) },
          ),
        )
      }
      if (auth.hasPermi('monitor:job:list')) {
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => openLogs(row) },
            { default: () => '日志', icon: () => h(PhListMagnifyingGlass, { size: 14 }) },
          ),
        )
      }
      if (auth.hasPermi('monitor:job:remove')) {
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
              default: () => `确认删除任务「${row.jobName}」？`,
            },
          ),
        )
      }
      return h('div', { class: 'flex items-center gap-1' }, buttons)
    },
  },
])

onMounted(() => Promise.all([dict.load('sys_job_group'), dict.load('sys_job_status')]))
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="定时任务"
      description="Quartz 调度任务。调用目标格式为 beanName.method(params)，cron 使用 6 位秒级表达式。"
      :count="pagination.itemCount"
    >
      <template #actions>
        <NButton secondary @click="openLogs()">
          <template #icon><PhListMagnifyingGlass :size="16" /></template>
          任务日志
        </NButton>
        <NButton v-permi="'monitor:job:add'" type="primary" @click="openCreate">
          <template #icon><PhPlus :size="16" /></template>
          新增任务
        </NButton>
      </template>
    </PageHeader>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="j-name">任务名称</label>
          <NInput id="j-name" v-model:value="filters.jobName" placeholder="任务名称" clearable class="w-[180px]" @keydown.enter="search" />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="j-group">任务组</label>
          <NSelect id="j-group" v-model:value="filters.jobGroup" :options="groupOptions" placeholder="全部" clearable class="w-[140px]" />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="j-status">状态</label>
          <NSelect id="j-status" v-model:value="filters.status" :options="statusOptions" placeholder="全部" clearable class="w-[130px]" />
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
        :scroll-x="1280"
        :max-height="'calc(100vh - 320px)'"
        size="small"
      >
        <template #empty>
          <EmptyState title="暂无定时任务" description="新增任务后可在此启停、立即执行并查看执行日志。" />
        </template>
      </NDataTable>
    </NCard>

    <!-- 表单 -->
    <NDrawer v-model:show="drawer.show" :width="520" placement="right">
      <NDrawerContent :title="drawer.isEdit ? '编辑任务' : '新增任务'" closable>
        <NSpin :show="drawer.loading">
          <NForm :model="model" label-placement="top">
            <div class="grid grid-cols-2 gap-x-4">
              <NFormItem label="任务名称" class="col-span-2">
                <NInput v-model:value="model.jobName as string" placeholder="如：元数据采集任务" />
              </NFormItem>
              <NFormItem label="任务组">
                <NSelect v-model:value="model.jobGroup as string" :options="groupOptions" />
              </NFormItem>
              <NFormItem label="状态">
                <NSelect
                  v-model:value="model.status as string"
                  :options="[
                    { label: '运行中', value: '0' },
                    { label: '暂停', value: '1' },
                  ]"
                />
              </NFormItem>
              <NFormItem label="调用目标" class="col-span-2">
                <NInput v-model:value="model.invokeTarget as string" placeholder="如 mcTaskExecutorJob.runExecuteTask(1L)" />
              </NFormItem>
              <NFormItem label="Cron 表达式" class="col-span-2">
                <NInput v-model:value="model.cronExpression as string" placeholder="如 0 0/5 * * * ?" />
              </NFormItem>
              <NFormItem label="计划策略">
                <NSelect v-model:value="model.misfirePolicy as string" :options="misfireOptions" />
              </NFormItem>
              <NFormItem label="并发执行">
                <NSelect
                  v-model:value="model.concurrent as string"
                  :options="[
                    { label: '允许', value: '0' },
                    { label: '禁止', value: '1' },
                  ]"
                />
              </NFormItem>
              <NFormItem label="备注" class="col-span-2">
                <NInput v-model:value="model.remark as string" type="textarea" :rows="2" />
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

    <!-- 任务日志 -->
    <NModal v-model:show="logModal.show" preset="card" class="w-[900px]" :bordered="false">
      <template #header>
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-[15px] font-semibold">任务日志</span>
          <NInput v-model:value="logFilters.jobName" placeholder="任务名称" clearable size="small" class="w-[160px]" @keydown.enter="loadLogs" />
          <NButton size="small" secondary @click="loadLogs">查询</NButton>
          <NButton size="small" type="error" secondary class="ml-auto" @click="onCleanLogs">清空日志</NButton>
        </div>
      </template>
      <NDataTable
        remote
        :columns="logColumns"
        :data="logRows"
        :loading="logModal.loading"
        :row-key="(row: SysJobLog) => row.jobLogId as number"
        :pagination="{
          page: logPagination.page,
          pageSize: logPagination.pageSize,
          itemCount: logPagination.itemCount,
          onChange: (page: number) => {
            logPagination.page = page
            loadLogs()
          },
        }"
        :scroll-x="900"
        size="small"
        :max-height="420"
      >
        <template #empty>
          <EmptyState compact title="暂无执行记录" description="任务执行一次后会在这里留下记录。" />
        </template>
      </NDataTable>
    </NModal>
  </div>
</template>
