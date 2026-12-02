<script setup lang="ts">
import ScheduleEditor from './ScheduleEditor.vue'
import { computed, reactive, ref, watch } from 'vue'
import {
  NAlert,
  NButton,
  NDrawer,
  NDrawerContent,
  NForm,
  NFormItem,
  NInput,
  NSelect,
  NSpace,
  NSpin,
  useMessage,
  type SelectOption,
} from 'naive-ui'
import { PhCheck } from '@phosphor-icons/vue'
import { useAuthStore } from '@/stores/auth'
import { useProjectStore } from '@/stores/project'
import { listDppDataSource, type DataSourceItem } from '@/api/da/datasource'
import { listUser } from '@/api/system/user'
import { dataDevCatApi, type CatNode } from '@/api/att/cat'
import { createEtlTaskFront, deleteEtlTask, getEtlTask } from '@/api/dpp/task'
import { getTaskGraph, submitSyncTask, updateDevTask } from '@/api/dpp/sync'
import { updateEtlTaskCrontab } from '@/api/dpp/task'
import { buildDevTaskNode } from './build-dev-node'
import { describeActionError } from '../../shared/action-error'

/**
 * 新建 / 编辑「数据开发任务」。
 *
 * 开发任务 = 单个 SQL 节点（componentType=1 / taskParams.componentType=51），
 * 由本地 Quartz 到点触发、JDBC 执行；不涉及 DataX 读写组件，也不依赖 DS。
 */
const props = defineProps<{ show: boolean; taskId?: number | null }>()
const emit = defineEmits<{
  (e: 'update:show', v: boolean): void
  (e: 'created'): void
  (e: 'saved'): void
}>()

const message = useMessage()
const auth = useAuthStore()
const project = useProjectStore()

const saving = ref(false)
const loading = ref(false)
const editingId = ref<number | null>(null)

const form = reactive({
  name: '',
  catCode: null as string | null,
  datasourceId: null as number | null,
  sql: '',
  crontab: '0 0 2 * * ?',
  personCharge: '',
  contactNumber: '',
  description: '',
  executionType: 'PARALLEL',
})

const datasources = ref<DataSourceItem[]>([])
const users = ref<Array<{ userId?: number; nickName?: string; userName?: string; phonenumber?: string }>>([])
const catOptions = ref<SelectOption[]>([])

const dsOptions = computed<SelectOption[]>(() =>
  datasources.value.map((d) => ({
    label: `${d.datasourceName}（${d.datasourceType} ${d.ip}:${d.port}）${d.validFlag === false ? ' · 已停用' : ''}`,
    value: d.id as number,
    disabled: d.validFlag === false,
  })),
)
const userOptions = computed<SelectOption[]>(() =>
  users.value
    .filter((u) => u.userId != null)
    .map((u) => ({
      label: `${u.nickName || u.userName}${u.userName && u.nickName ? `（${u.userName}）` : ''}`,
      value: String(u.userId),
    })),
)
const executionTypeOptions: SelectOption[] = [
  { label: '并行', value: 'PARALLEL' },
  { label: '串行', value: 'SERIAL' },
]

function onPersonChargeChange(value: string | null) {
  const user = users.value.find((u) => String(u.userId) === String(value))
  if (user?.phonenumber) form.contactNumber = user.phonenumber
}

async function loadRefs() {
  const [dsRes, catRes, userRes] = await Promise.all([
    listDppDataSource({ pageNum: 1, pageSize: 200, projectCode: project.currentCode || undefined }).catch(() => null),
    dataDevCatApi.list().catch(() => null),
    listUser({ pageNum: 1, pageSize: 200, status: '0' }).catch(() => null),
  ])
  datasources.value = dsRes?.data?.rows || []
  // 数据加工任务由加工页自动挂到「数据加工」类目；开发任务的类目下拉要把它排除，
  // 否则开发任务挂到加工类目下，就会出现在数据加工页面里（两个页面互相串）
  catOptions.value = (catRes?.data || [])
    .filter((item: CatNode) => String(item.name || '') !== '数据加工')
    .map((item: CatNode) => ({
      label: item.name || String(item.id),
      value: item.code || '',
    }))
  users.value = userRes?.rows || []
  // 没有用户列表权限时降级为当前登录人，避免「负责人」下拉为空导致无法保存
  if (!users.value.length && auth.userId) {
    users.value = [{ userId: Number(auth.userId), nickName: auth.nickName || '当前用户' }]
  }
}

watch(
  () => props.show,
  async (show) => {
    if (!show) return
    reset()
    await loadRefs()
    if (props.taskId) await loadForEdit(props.taskId)
    else {
      form.personCharge = auth.userId ? String(auth.userId) : ''
      if (form.personCharge) onPersonChargeChange(form.personCharge)
      if (!form.catCode) form.catCode = (catOptions.value[0]?.value as string) ?? null
    }
  },
)

function reset() {
  editingId.value = null
  Object.assign(form, {
    name: '',
    catCode: null,
    datasourceId: null,
    sql: '',
    crontab: '0 0 2 * * ?',
    personCharge: '',
    contactNumber: '',
    description: '',
    executionType: 'PARALLEL',
  })
}

/** 编辑时保留任务的 code / version（提交节点关系要用） */
const loadedMeta = reactive({ code: '' as string, version: 1 })

/**
 * 编辑：把已有 SQL 任务回填（节点参数里就有 sql 与数据源）
 */
async function loadForEdit(taskId: number) {
  loading.value = true
  try {
    const graph = (await getTaskGraph(taskId)).data
    const node = (graph?.taskDefinitionList || [])[0]
    const params = (node?.taskParams || {}) as Record<string, unknown>
    const ds = (params.datasources || {}) as Record<string, unknown>
    editingId.value = taskId
    loadedMeta.code = String(graph?.code || '')
    loadedMeta.version = Number(graph?.version) || 1
    Object.assign(form, {
      name: graph?.name || '',
      catCode: graph?.catCode ? String(graph.catCode) : null,
      datasourceId: Number(params.datasourceId ?? ds.datasourceId ?? 0) || null,
      sql: String(params.sql || ''),
      crontab: graph?.crontab || graph?.cronExpression || '0 0 2 * * ?',
      personCharge: graph?.personCharge ? String(graph.personCharge) : '',
      contactNumber: graph?.contactNumber || '',
      description: graph?.description || '',
      executionType: graph?.executionType || 'PARALLEL',
    })
  } catch (error) {
    message.error(describeActionError(error))
    emit('update:show', false)
  } finally {
    loading.value = false
  }
}

const dsById = (id: number | null) => datasources.value.find((d) => d.id === id)

async function submit() {
  if (!form.name.trim()) {
    message.warning('请填写任务名称')
    return
  }
  if (!form.catCode) {
    message.warning('请选择任务类目')
    return
  }
  if (!form.datasourceId) {
    message.warning('请选择执行 SQL 的数据源')
    return
  }
  if (!form.sql.trim()) {
    message.warning('请填写要执行的 SQL')
    return
  }
  if (!form.crontab.trim()) {
    message.warning('请填写调度 cron')
    return
  }

  const ds = dsById(form.datasourceId)
  const cfg = (() => {
    try {
      return ds?.datasourceConfig ? JSON.parse(ds.datasourceConfig) : {}
    } catch {
      return {}
    }
  })()

  saving.value = true
  let taskId: number | null = editingId.value
  /** 开发任务路径需要把草稿的 code / version 一起提交（写任务日志与节点关系要用） */
  let taskCode: string | undefined
  try {
    if (!taskId) {
      const draft = await createEtlTaskFront({
        name: form.name.trim(),
        type: '3',
        catCode: form.catCode,
        projectId: project.currentId ?? undefined,
        projectCode: project.currentCode ? Number(project.currentCode) : undefined,
        personCharge: form.personCharge || undefined,
        contactNumber: form.contactNumber || undefined,
        description: form.description || undefined,
        executionType: form.executionType,
        crontab: form.crontab.trim(),
        scheduler: 'QUARTZ',
        actuator: 'JDBC',
        draftJson: '{}',
      })
      taskId = draft.data?.id ?? null
      taskCode = draft.data?.code
      if (!taskId) throw new Error('创建草稿任务失败：未返回任务 id')
    }

    const { nodes, relations, locations } = buildDevTaskNode({
      name: form.name.trim(),
      sql: form.sql,
      datasource: {
        datasourceId: form.datasourceId,
        datasourceType: ds?.datasourceType,
        datasourceConfig: ds?.datasourceConfig,
        ip: ds?.ip,
        port: Number(ds?.port) || undefined,
        dbname: cfg.dbname,
      },
      projectId: project.currentId ?? undefined,
      projectCode: project.currentCode || undefined,
    })

    const payload = {
      id: String(taskId),
      // 开发任务路径必需：任务编码（写日志）与版本（写节点关系）
      code: taskCode || loadedMeta.code || undefined,
      version: loadedMeta.version || 1,
      projectId: project.currentId ?? undefined,
      projectCode: project.currentCode ? Number(project.currentCode) : undefined,
      name: form.name.trim(),
      type: '3' as const,
      catCode: form.catCode,
      personCharge: form.personCharge || undefined,
      contactNumber: form.contactNumber || undefined,
      description: form.description || undefined,
      executionType: form.executionType,
      crontab: form.crontab.trim(),
      scheduler: 'QUARTZ' as const,
      actuator: 'JDBC',
      releaseState: editingId.value ? undefined : '0',
      locations,
      taskRelationJson: JSON.stringify(relations),
      taskDefinitionList: JSON.stringify(nodes),
    }

    if (editingId.value) {
      // 开发任务更新必须走 updateProcessDefinition（updateEtlTask 是集成任务路径，SQL 不会生效）
      await updateDevTask(payload)
      // 调度 cron 由独立接口维护
      await updateEtlTaskCrontab({
        id: editingId.value,
        crontab: form.crontab.trim(),
        projectCode: project.currentCode || undefined,
      })
      message.success(`已保存「${form.name}」的 SQL 与调度`)
      emit('saved')
    } else {
      await submitSyncTask(payload)
      message.success(`已创建开发任务「${form.name}」，可立即执行校验 SQL`)
      emit('created')
    }
    emit('update:show', false)
  } catch (error) {
    // 新建失败时回滚草稿，避免留下空任务
    if (!editingId.value && taskId) {
      try {
        await deleteEtlTask(taskId)
      } catch {
        /* 忽略回滚失败 */
      }
    }
    message.error(`保存开发任务失败：${describeActionError(error)}`)
  } finally {
    saving.value = false
  }
}

// 供详情里复用：读取单个开发任务（暂未使用，保留以便后续扩展）
void getEtlTask

</script>

<template>
  <NDrawer :show="show" :width="720" placement="right" @update:show="(v: boolean) => emit('update:show', v)">
    <NDrawerContent :title="editingId ? '编辑数据开发任务' : '新建数据开发任务'" closable>
      <NSpin :show="loading">
        <NForm label-placement="top">
          <div class="grid grid-cols-2 gap-x-4">
            <NFormItem label="任务名称" class="col-span-2">
              <NInput v-model:value="form.name" placeholder="如：每日汇总 dws_customer_order_summary" />
            </NFormItem>
            <NFormItem label="任务类目">
              <NSelect v-model:value="form.catCode" :options="catOptions" placeholder="选择数据开发类目" />
            </NFormItem>
            <NFormItem label="执行数据源">
              <NSelect
                v-model:value="form.datasourceId"
                :options="dsOptions"
                filterable
                placeholder="SQL 在哪个库上执行"
              />
            </NFormItem>
            <NFormItem label="负责人">
              <NSelect
                v-model:value="form.personCharge"
                :options="userOptions"
                filterable
                placeholder="选择负责人"
                @update:value="onPersonChargeChange"
              />
            </NFormItem>
            <NFormItem label="联系方式">
              <NInput v-model:value="form.contactNumber" placeholder="选择负责人后自动填入，可修改" />
            </NFormItem>
            <NFormItem label="调度 cron">
              <ScheduleEditor v-model:cron="form.crontab" />
            </NFormItem>
            <NFormItem label="执行方式">
              <NSelect v-model:value="form.executionType" :options="executionTypeOptions" />
            </NFormItem>
            <NFormItem label="SQL 语句" class="col-span-2">
              <NInput
                v-model:value="form.sql"
                type="textarea"
                :rows="12"
                class="qd-mono"
                placeholder="支持多语句，例如：&#10;DROP TABLE IF EXISTS tmp_x;&#10;CREATE TABLE tmp_x AS SELECT ...;&#10;INSERT INTO dws_x SELECT ...;"
              />
            </NFormItem>
            <NFormItem label="描述" class="col-span-2">
              <NInput v-model:value="form.description" type="textarea" :rows="2" placeholder="可选" />
            </NFormItem>
          </div>
        </NForm>

        <NAlert type="info" :bordered="false">
          开发任务只有 1 个 SQL 节点，由本地 Quartz 到点触发、JDBC 直接执行，不依赖 DolphinScheduler。
          支持多条语句（按分号分隔），执行日志会记录每条语句的结果。
        </NAlert>
      </NSpin>

      <template #footer>
        <NSpace justify="end">
          <NButton @click="emit('update:show', false)">取消</NButton>
          <NButton type="primary" :loading="saving" @click="submit">
            <template #icon><PhCheck :size="15" /></template>
            {{ editingId ? '保存修改' : '创建任务' }}
          </NButton>
        </NSpace>
      </template>
    </NDrawerContent>

  </NDrawer>
</template>
