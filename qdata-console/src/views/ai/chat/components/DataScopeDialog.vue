<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NButton, NModal, NSelect, NSpin, useMessage } from 'naive-ui'
import type { SelectOption } from 'naive-ui'
import { createConversation, deleteConversation, listAiModels, type AiModel } from '@/api/ai/chat'
import type { DataSourceItem, DbTable } from '@/api/da/datasource'
import { listTables } from '@/api/da/datasource'

/**
 * 新建问数会话 = 先圈定"问数范围"。
 *
 * 后端把范围存在会话上（datasource_id / fact_table_name / dimension_table），
 * 并要求 join_condition_match_flag=true 才允许提问；维表关联由 LLM 自动推断，
 * 推断失败会返回 code=10001。这里给一条退路：自动降级为"仅事实表"，
 * 而不是把用户丢在一个永远问不出结果的会话里。
 */
const props = defineProps<{
  show: boolean
  datasources: DataSourceItem[]
  /** 默认选中的模型 */
  defaultModelId?: number | null
}>()

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void
  (e: 'created', conversationId: number): void
}>()

const message = useMessage()

const models = ref<AiModel[]>([])
const loadingModels = ref(false)
const datasourceId = ref<number | null>(null)
const factTable = ref<string | null>(null)
const dimensionTables = ref<string[]>([])
const modelId = ref<number | null>(props.defaultModelId ?? null)

const tables = ref<DbTable[]>([])
const loadingTables = ref(false)
const submitting = ref(false)

const datasourceOptions = computed<SelectOption[]>(() =>
  props.datasources
    .filter((item) => item.id)
    .map((item) => ({
      label: `${item.datasourceName || '未命名'}（${item.datasourceType || '-'}）`,
      value: item.id as number,
    })),
)
const tableOptions = computed<SelectOption[]>(() =>
  tables.value.map((table) => ({
    label: table.tableComment ? `${table.tableName}（${table.tableComment}）` : table.tableName,
    value: table.tableName,
  })),
)
const tableCommentOf = (name: string) => tables.value.find((table) => table.tableName === name)?.tableComment
const modelOptions = computed<SelectOption[]>(() =>
  models.value.map((item) => ({ label: `${item.name} · ${item.platform}`, value: item.id })),
)
const canSubmit = computed(
  () => !!datasourceId.value && !!factTable.value && !!modelId.value && !submitting.value,
)

async function loadModels() {
  if (models.value.length || loadingModels.value) return
  loadingModels.value = true
  try {
    models.value = await listAiModels()
    if (!modelId.value && models.value.length) modelId.value = models.value[0]?.id ?? null
  } catch (error) {
    message.error(error instanceof Error ? error.message : '加载模型失败')
  } finally {
    loadingModels.value = false
  }
}

async function loadTables() {
  factTable.value = null
  dimensionTables.value = []
  tables.value = []
  if (!datasourceId.value) return
  loadingTables.value = true
  try {
    const result = await listTables(datasourceId.value)
    // 后端返回 DbTable[]（{tableName, tableComment}）。这里同时兼容历史/其他实现
    // 直接返回字符串数组的情况，并过滤掉没有表名的脏数据，避免下拉出现空白项。
    const raw = (result?.data || []) as Array<DbTable | string>
    tables.value = raw
      .map((item) => (typeof item === 'string' ? { tableName: item } : item))
      .filter((item): item is DbTable => !!item?.tableName)
  } catch (error) {
    message.error(error instanceof Error ? error.message : '读取数据源表清单失败')
  } finally {
    loadingTables.value = false
  }
}

watch(
  () => props.show,
  (value) => {
    if (!value) return
    void loadModels()
    if (!datasourceId.value && props.datasources.length) {
      datasourceId.value = (props.datasources[0]?.id as number) ?? null
    }
  },
)

watch(datasourceId, () => void loadTables())

function close() {
  emit('update:show', false)
}

async function submit() {
  if (!canSubmit.value) return
  const dsId = datasourceId.value as number
  const table = factTable.value as string
  const dims = dimensionTables.value
    .filter((name) => name !== table)
    .map((name) => ({ tableName: name, tableComment: tableCommentOf(name) }))

  submitting.value = true
  try {
    const result = await createConversation({
      modelId: modelId.value as number,
      datasourceId: dsId,
      factTableName: table,
      factTableComment: tableCommentOf(table),
      dimensionTable: dims.length ? JSON.stringify(dims) : undefined,
    })

    let conversationId = result?.id
    if (result?.code === 10001 && conversationId) {
      // 维表关联没推断出来：删掉重建成"仅事实表"，保证能立刻提问
      await deleteConversation(conversationId).catch(() => undefined)
      const fallback = await createConversation({
        modelId: modelId.value as number,
        datasourceId: dsId,
        factTableName: table,
        factTableComment: tableCommentOf(table),
      })
      conversationId = fallback?.id
      message.warning('维表关联未能自动识别，已按「仅事实表」创建会话，可稍后再补充关联')
    }

    if (!conversationId) throw new Error('创建会话失败')
    message.success('已创建问数会话')
    emit('created', conversationId)
    close()
  } catch (error) {
    message.error(error instanceof Error ? error.message : '创建会话失败')
  } finally {
    submitting.value = false
  }
}

defineExpose({ reset })
function reset() {
  factTable.value = null
  dimensionTables.value = []
  tables.value = []
}
</script>

<template>
  <NModal
    :show="show"
    preset="card"
    title="新建问数"
    class="w-[560px]"
    :mask-closable="!submitting"
    :closable="!submitting"
    @update:show="(value: boolean) => emit('update:show', value)"
  >
    <div class="flex flex-col gap-4">
      <p class="m-0 text-[12px] leading-5" :style="{ color: 'var(--qd-text-tertiary)' }">
        先圈定问数范围：AI 只会在你选的事实表（和维表）上生成 SQL。范围一旦确定，会话内不可更改。
      </p>

      <div class="flex flex-col gap-1.5">
        <label class="qd-label">数据源</label>
        <NSelect
          v-model:value="datasourceId"
          :options="datasourceOptions"
          filterable
          placeholder="选择数据源"
          :disabled="submitting"
        />
        <span v-if="!datasourceOptions.length" class="text-[11px]" :style="{ color: 'var(--qd-warning)' }">
          当前项目下没有可用数据源，请先到「数据连接」创建并绑定到该项目。
        </span>
      </div>

      <div class="flex flex-col gap-1.5">
        <label class="qd-label">事实表（主表）</label>
        <NSelect
          v-model:value="factTable"
          :options="tableOptions"
          filterable
          clearable
          :loading="loadingTables"
          :disabled="!datasourceId || submitting"
          placeholder="选择事实表"
        />
        <span
          v-if="datasourceId && !loadingTables && !tables.length"
          class="text-[11px]"
          :style="{ color: 'var(--qd-warning)' }"
        >
          没有读到表：确认该数据源连接可用，且账号对目标库有查询权限。
        </span>
      </div>

      <div class="flex flex-col gap-1.5">
        <label class="qd-label">
          维表（可选，用于关联补充维度字段）
        </label>
        <NSelect
          v-model:value="dimensionTables"
          :options="tableOptions"
          multiple
          filterable
          clearable
          :loading="loadingTables"
          :disabled="!datasourceId || submitting"
          placeholder="选择维表，可多选"
        />
        <span class="text-[11px]" :style="{ color: 'var(--qd-text-tertiary)' }">
          选择维表后由大模型自动推断关联字段；推断失败会自动降级为仅事实表。
        </span>
      </div>

      <div class="flex flex-col gap-1.5">
        <label class="qd-label">模型</label>
        <NSelect
          v-model:value="modelId"
          :options="modelOptions"
          :loading="loadingModels"
          :disabled="submitting"
          placeholder="选择大模型"
        />
        <span v-if="!loadingModels && !modelOptions.length" class="text-[11px]" :style="{ color: 'var(--qd-warning)' }">
          还没有可用模型，请先到「模型管理」配置一个。
        </span>
      </div>
    </div>

    <template #footer>
      <div class="flex items-center justify-end gap-2">
        <NButton :disabled="submitting" @click="close">取消</NButton>
        <NButton type="primary" :disabled="!canSubmit" @click="submit">
          <template #icon><NSpin v-if="submitting" :size="14" /></template>
          {{ submitting ? '创建中…' : '开始问数' }}
        </NButton>
      </div>
    </template>
  </NModal>
</template>
