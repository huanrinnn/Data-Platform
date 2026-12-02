<script setup lang="ts">
import { describeCron } from '../task/components/cron-natural'
import { computed, h, onMounted, reactive, ref, watch } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NInput,
  NPopconfirm,
  NSpace,
  NSpin,
  NTag,
  useMessage,
  type DataTableColumns,
} from 'naive-ui'
import { PhPlay, PhPlus, PhTrash, PhPencilSimple, PhEye, PhCopySimple, PhArrowsClockwise } from '@phosphor-icons/vue'
import { useRouter } from 'vue-router'
import PageHeader from '@/components/PageHeader.vue'
import StatusTag from '@/components/StatusTag.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useTable } from '@/composables/useTable'
import { useAuthStore } from '@/stores/auth'
import { useProjectStore } from '@/stores/project'
import { dataDevCatApi } from '@/api/att/cat'
import {
  deleteEtlTask,
  copyEtlTask,
  executionStatusLabel,
  executionStatusTone,
  getEtlTask,
  listEtlTaskPage,
  releaseEtlTask,
  releaseStatusLabel,
  releaseStatusTone,
  triggerEtlTask,
  type DppEtlTask,
} from '@/api/dpp/task'
import { getTaskGraph } from '@/api/dpp/sync'
import { describeActionError } from '../shared/action-error'
import ProcessEditor from './ProcessEditor.vue'
import CatManagerDrawer from '@/components/cat/CatManagerDrawer.vue'

/**
 * 数据加工（任务管理组内，位于数据同步与数据开发之间）。
 *
 * 同步只负责把数据原样搬进来；加工负责在数仓内部做派生/清洗/映射，产出新的分层表。
 * 加工配置是**可视化**的（勾字段 + 选加工方式），SQL 由前端生成，用户不需要会写 SQL。
 * 底层仍走「SQL 任务」（本地 Quartz + JDBC，已验证可执行）。
 */
const message = useMessage()
const project = useProjectStore()
const router = useRouter()
const auth = useAuthStore()

/** 加工任务本质是数据开发任务（SQL），权限沿用开发任务的鉴权前缀 */
const PERM = 'dpp:developTask'

const PROCESS_CAT_NAME = '数据加工'

/** 数据加工与数据开发任务共用「数据开发类目」，入口就放在本页，不再去设置里找 */
const catDrawer = reactive({ show: false })
const catPerms = { add: 'att:dataDevCat:add', edit: 'att:dataDevCat:edit', remove: 'att:dataDevCat:remove' }
const processCatCode = ref('')

async function resolveProcessCategory() {
  try {
    const cats = (await dataDevCatApi.list()).data || []
    processCatCode.value = cats.find((c) => c.name === PROCESS_CAT_NAME)?.code || ''
  } catch {
    processCatCode.value = ''
  }
}

// ---------- 列表 ----------
const filters = reactive({ name: '' })

const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<DppEtlTask>(
  (q) =>
    listEtlTaskPage({
      ...(q as Parameters<typeof listEtlTaskPage>[0]),
      type: '3',
      catCode: processCatCode.value || undefined,
      projectId: project.currentId ?? undefined,
      projectCode: project.currentCode || undefined,
    }) as unknown as Promise<{ rows?: DppEtlTask[]; total?: number }>,
  filters,
)

const rowKey = (row: DppEtlTask) => row.id as number

const busyId = ref<number | null>(null)
async function onRun(row: DppEtlTask) {
  if (!row.id) return
  busyId.value = row.id
  try {
    await triggerEtlTask(row.id)
    message.success(`已触发「${row.name}」，可在任务实例里查看结果`)
    fetch()
  } catch (error) {
    message.error(describeActionError(error))
  } finally {
    busyId.value = null
  }
}

async function onDelete(row: DppEtlTask) {
  if (!row.id) return
  try {
    await deleteEtlTask(row.id)
    message.success('已删除')
    fetch()
  } catch (error) {
    message.error(describeActionError(error))
  }
}

/** 上线 / 下线（Quartz 本地调度，不依赖 DS） */
async function onToggleRelease(row: DppEtlTask) {
  if (!row.id) return
  const next = row.status === '1' ? '0' : '1'
  busyId.value = row.id
  try {
    await releaseEtlTask({
      id: row.id,
      code: row.code,
      releaseState: next as '0' | '1',
      projectCode: project.currentCode || undefined,
    })
    message.success(next === '1' ? '已提交上线' : '已提交下线')
    fetch()
  } catch (error) {
    message.error(describeActionError(error))
  } finally {
    busyId.value = null
  }
}

/** 复制依赖 DS 的 batchCopy，Quartz 部署下禁用（与数据开发保持一致） */
function usesDs(row: DppEtlTask): boolean {
  return String(row.scheduler || '').toUpperCase() === 'DS'
}

async function onCopy(row: DppEtlTask) {
  if (!row.id) return
  busyId.value = row.id
  try {
    await copyEtlTask({ id: row.id, name: `${row.name || '任务'}-副本` })
    message.success('已复制任务')
    fetch()
  } catch (error) {
    message.error(describeActionError(error))
  } finally {
    busyId.value = null
  }
}

function goInstances(row: DppEtlTask) {
  router.push({ path: '/dpp/instance/integratioTask', query: { taskName: row.name || '' } })
}

const columns = computed<DataTableColumns<DppEtlTask>>(() => [
  {
    title: '任务名称',
    key: 'name',
    minWidth: 220,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium', style: 'color: var(--qd-text-primary)' }, row.name || '—'),
        row.code
          ? h('span', { class: 'qd-mono text-[11px]', style: 'color: var(--qd-text-tertiary)' }, row.code)
          : null,
      ]),
  },
  {
    title: '调度',
    key: 'cronExpression',
    width: 160,
    render: (row) =>
      h('span', { class: 'qd-mono text-[12px]', style: 'color: var(--qd-text-secondary)' }, row.cronExpression ? describeCron(row.cronExpression) : '—'),
  },
  {
    title: '执行器',
    key: 'actuator',
    width: 110,
    render: (row) => h(NTag, { size: 'small', bordered: false }, { default: () => row.actuator || 'JDBC' }),
  },
  {
    title: '任务状态',
    key: 'status',
    width: 110,
    render: (row) => h(StatusTag, { label: releaseStatusLabel(row.status), tone: releaseStatusTone(row.status) }),
  },
  {
    title: '最近执行',
    key: 'lastExecuteTime',
    width: 190,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h(
          'span',
          { class: 'qd-num text-[12px]', style: 'color: var(--qd-text-secondary)' },
          row.lastExecuteTime || '—',
        ),
        row.lastExecuteStatus !== undefined && row.lastExecuteStatus !== null
          ? h(StatusTag, {
              label: executionStatusLabel(row.lastExecuteStatus),
              tone: executionStatusTone(row.lastExecuteStatus),
            })
          : null,
      ]),
  },
  {
    title: '负责人',
    key: 'personChargeName',
    width: 120,
    render: (row) => row.personChargeName || '—',
  },
  {
    title: '操作',
    key: '__actions',
    width: 320,
    fixed: 'right',
    render: (row) => {
      // 与「数据同步 / 数据开发」保持同一套操作：详情 → 编辑 → 立即执行 → 上线/下线 → 复制 → 实例 → 删除
      const buttons = []
      if (auth.hasPermi(`${PERM}:query`)) {
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => openDetail(row) },
            { default: () => '详情', icon: () => h(PhEye, { size: 14 }) },
          ),
        )
      }
      if (auth.hasPermi(`${PERM}:edit`)) {
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => openEditor(row) },
            { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) },
          ),
        )
        buttons.push(
          h(
            NButton,
            {
              size: 'tiny',
              quaternary: true,
              type: 'primary',
              loading: busyId.value === row.id,
              onClick: () => onRun(row),
            },
            { default: () => '立即执行', icon: () => h(PhPlay, { size: 14 }) },
          ),
        )
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => onToggleRelease(row) },
            { default: () => (row.status === '1' ? '下线' : '上线') },
          ),
        )
        buttons.push(
          h(
            'span',
            {
              title: usesDs(row)
                ? ''
                : '当前部署为 Quartz 本地调度，后端复制接口依赖 DolphinScheduler；可改用「新建加工任务」重建一个',
            },
            [
              h(
                NButton,
                { size: 'tiny', quaternary: true, disabled: !usesDs(row), onClick: () => onCopy(row) },
                { default: () => '复制', icon: () => h(PhCopySimple, { size: 14 }) },
              ),
            ],
          ),
        )
      }
      buttons.push(
        h(NButton, { size: 'tiny', quaternary: true, onClick: () => goInstances(row) }, { default: () => '实例' }),
      )
      if (auth.hasPermi(`${PERM}:remove`)) {
        buttons.push(
          h(
            NPopconfirm,
            { onPositiveClick: () => onDelete(row), positiveText: '删除', negativeText: '取消' },
            {
              trigger: () =>
                h(
                  NButton,
                  { size: 'tiny', quaternary: true, type: 'error' },
                  { default: () => '删除', icon: () => h(PhTrash, { size: 14 }) },
                ),
              default: () => `确认删除任务「${row.name}」？已上线的任务需先下线。`,
            },
          ),
        )
      }
      return h('div', { class: 'flex flex-wrap items-center gap-1' }, buttons)
    },
  },
])

// ---------- 详情 ----------
const detail = reactive({ show: false, loading: false, task: null as DppEtlTask | null, sql: '' })

async function openDetail(row: DppEtlTask) {
  detail.show = true
  detail.loading = true
  detail.task = null
  detail.sql = ''
  try {
    const [basic, graph] = await Promise.all([
      getEtlTask(row.id as number).catch(() => null),
      getTaskGraph(row.id as number).catch(() => null),
    ])
    detail.task = (basic?.data as DppEtlTask) || row
    const node = (graph?.data?.taskDefinitionList || [])[0]
    detail.sql = String((node?.taskParams as Record<string, unknown>)?.sql || '')
  } finally {
    detail.loading = false
  }
}

// ---------- 编辑器 ----------
const editor = reactive({ show: false, taskId: null as number | null })

function openEditor(row?: DppEtlTask) {
  editor.taskId = row?.id ?? null
  editor.show = true
}

watch(
  () => editor.show,
  (show) => {
    if (!show) editor.taskId = null
  },
)

onMounted(async () => {
  await resolveProcessCategory()
  fetch()
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="数据加工"
      description="在数仓内部做派生、清洗、映射，产出新的分层表（ods → dwd → dws → ads）。选字段、选加工方式即可，不用写 SQL。"
      :count="pagination.itemCount"
    >
      <template #actions>
        <NButton secondary :loading="loading" @click="fetch">
          <template #icon><PhArrowsClockwise :size="16" /></template>
          刷新
        </NButton>
        <NButton secondary @click="catDrawer.show = true">管理任务类目</NButton>
        <NButton type="primary" @click="openEditor()">
          <template #icon><PhPlus :size="16" /></template>
          新建加工任务
        </NButton>
      </template>
    </PageHeader>

    <CatManagerDrawer
      v-model:show="catDrawer.show"
      :api="dataDevCatApi"
      :perms="catPerms"
      title="任务类目"
      task-label="加工任务"
      :scope="() => ({ projectId: project.currentId ?? undefined, projectCode: project.currentCode || undefined })"
      @changed="resolveProcessCategory"
    />

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="p-name">任务名称</label>
          <NInput
            id="p-name"
            v-model:value="filters.name"
            placeholder="按名称搜索"
            clearable
            class="w-[200px]"
            @keydown.enter="search"
          />
        </div>
        <NSpace>
          <NButton type="primary" secondary @click="search">查询</NButton>
          <NButton @click="reset">重置</NButton>
        </NSpace>
        <span class="qd-caption ml-auto">加工任务归档在类目「{{ PROCESS_CAT_NAME }}」</span>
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
        :scroll-x="1100"
        :max-height="'calc(100vh - 320px)'"
        size="small"
      >
        <template #empty>
          <EmptyState
            title="还没有加工任务"
            description="点右上角「新建加工任务」：选数仓里的源表，勾选字段、选加工方式，产出 dwd/dws 新表。"
          />
        </template>
      </NDataTable>
    </NCard>

    <ProcessEditor v-model:show="editor.show" :task-id="editor.taskId" @saved="fetch" />

    <!-- 详情 -->
    <NDrawer v-model:show="detail.show" :width="720" placement="right">
      <NDrawerContent :title="detail.task?.name || '加工任务详情'" closable>
        <NSpin :show="detail.loading">
          <div v-if="detail.task" class="flex flex-col gap-4">
            <div class="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
              <div>
                <div class="qd-caption">任务编码</div>
                <div class="qd-mono">{{ detail.task.code || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">状态</div>
                <StatusTag
                  :label="releaseStatusLabel(detail.task.status)"
                  :tone="releaseStatusTone(detail.task.status)"
                />
              </div>
              <div>
                <div class="qd-caption">调度</div>
                <div class="qd-mono">{{ detail.task.cronExpression || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">负责人</div>
                <div>{{ detail.task.personChargeName || detail.task.personCharge || '—' }}</div>
              </div>
            </div>
            <div class="qd-divider" />
            <div class="text-[13px] font-semibold">执行的 SQL</div>
            <pre
              class="qd-mono max-h-[360px] overflow-auto whitespace-pre-wrap rounded-md p-3 text-[12px] leading-relaxed"
              :style="{ background: 'var(--qd-bg-sunken)', color: 'var(--qd-text-secondary)' }"
              >{{ detail.sql || '（未读到 SQL）' }}</pre
            >
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
