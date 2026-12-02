<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NButton, NInput, NModal, NSelect, NSpace, NTag, useMessage } from 'naive-ui'
import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'

/**
 * 清洗配方（数据加工 SQL 节点的辅助面板）
 *
 * 规则来自「基础配置 → 规则管理 → 清洗规则」（scope=field），
 * 选字段 + 加若干规则（按 paramSchema 填参数）→ 调 /att/cleanRule/compile 得到 SQL 表达式，
 * 插入到 SQL 编辑器里使用。规则是数据，新增规则这里自动出现。
 */
interface CleanRule {
  code?: string
  name?: string
  sqlTemplate?: string
  paramSchema?: string
  scope?: string
  description?: string
}

interface Step {
  code: string
  name: string
  params: Record<string, string>
  schema: Array<{ key: string; label?: string; type?: string; default?: unknown; options?: string[] }>
}

const props = defineProps<{ show: boolean; defaultColumn?: string }>()
const emit = defineEmits<{ 'update:show': [boolean]; insert: [string, Array<{ code: string; params: Record<string, string> }>] }>()

const message = useMessage()
const rules = ref<CleanRule[]>([])
const loading = ref(false)
const column = ref('')
const steps = ref<Step[]>([])
const compiled = ref('')

const ruleOptions = computed(() =>
  rules.value
    .filter((r) => (r.scope || 'field') === 'field')
    .map((r) => ({
      label: r.name || r.code || '',
      value: String(r.code || ''),
    })),
)

const pickedCode = ref<string | null>(null)

watch(
  () => props.show,
  async (open) => {
    if (!open) return
    column.value = props.defaultColumn || column.value
    if (!rules.value.length) await load()
    await compile()
  },
)

async function load() {
  loading.value = true
  try {
    const res = await request.get<AjaxResult<{ rows?: CleanRule[] }>>('/att/cleanRule/list', {
      pageNum: 1,
      pageSize: 300,
    })
    rules.value = res.data?.rows || []
  } catch (error) {
    message.error((error as Error)?.message || '读取清洗规则失败')
  } finally {
    loading.value = false
  }
}

function addStep() {
  const code = pickedCode.value
  if (!code) return message.warning('请先选择一条规则')
  const rule = rules.value.find((r) => r.code === code)
  if (!rule) return
  let schema: Step['schema'] = []
  try {
    schema = JSON.parse(String(rule.paramSchema || '[]')) as Step['schema']
  } catch {
    schema = []
  }
  const params: Record<string, string> = {}
  for (const p of schema) params[p.key] = p.default == null ? '' : String(p.default)
  steps.value.push({ code, name: String(rule.name || code), params, schema })
  pickedCode.value = null
  void compile()
}

function removeStep(index: number) {
  steps.value.splice(index, 1)
  void compile()
}

async function compile() {
  if (!column.value.trim()) {
    compiled.value = ''
    return
  }
  try {
    const res = await request.post<AjaxResult<string>>('/att/cleanRule/compile', {
      column: column.value.trim(),
      steps: steps.value.map((s) => ({ code: s.code, params: s.params })),
    })
    compiled.value = String(res.data || '')
  } catch (error) {
    compiled.value = ''
  }
}

function insert() {
  // 一条规则都没加时，编译结果就是原字段名 —— 插进去等于没配置，必须拦住
  if (!steps.value.length) {
    message.warning('请先添加至少一条清洗规则，否则配方不会生效')
    return
  }
  if (!compiled.value || compiled.value === column.value.trim()) {
    message.warning('配方未生效（生成的表达式与源字段相同）')
    return
  }
  emit('insert', compiled.value, steps.value.map((s) => ({ code: s.code, params: { ...s.params } })))
  emit('update:show', false)
  message.success('已插入到 SQL 编辑器')
}

function reset() {
  steps.value = []
  compiled.value = ''
}
</script>

<template>
  <NModal
    :show="show"
    preset="card"
    style="width: 720px"
    title="清洗配方"
    :bordered="false"
    @update:show="(v: boolean) => emit('update:show', v)"
  >
    <div class="flex flex-col gap-3 text-[13px]">
      <div class="flex items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption">源字段（或已有表达式）</label>
          <NInput v-model:value="column" placeholder="如 phone" class="w-[260px]" @blur="compile" />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-caption">添加规则</label>
          <NSelect
            v-model:value="pickedCode"
            :options="ruleOptions"
            :loading="loading"
            filterable
            placeholder="选择清洗规则"
            class="w-[240px]"
          />
        </div>
        <NButton type="primary" secondary @click="addStep">添加</NButton>
        <NButton quaternary @click="reset">清空</NButton>
      </div>

      <div v-if="!steps.length" class="qd-caption py-4 text-center">
        还没有添加规则。选好源字段后，逐条添加清洗规则即可生成表达式。
      </div>

      <div v-else class="flex flex-col gap-2">
        <div
          v-for="(step, index) in steps"
          :key="`${step.code}-${index}`"
          class="rounded-md border px-3 py-2"
          :style="{ borderColor: 'var(--qd-border)' }"
        >
          <div class="mb-1 flex items-center justify-between">
            <div class="flex items-center gap-2">
              <NTag size="small" :bordered="false">{{ index + 1 }}</NTag>
              <span class="font-medium">{{ step.name }}</span>
              <span class="qd-mono text-[11px]" :style="{ color: 'var(--qd-text-tertiary)' }">{{ step.code }}</span>
            </div>
            <NButton text type="error" size="tiny" @click="removeStep(index)">移除</NButton>
          </div>
          <div v-if="step.schema.length" class="grid grid-cols-2 gap-2">
            <div v-for="p in step.schema" :key="p.key" class="flex flex-col gap-1">
              <label class="qd-caption">{{ p.label || p.key }}</label>
              <NInput
                v-model:value="step.params[p.key]"
                size="small"
                :placeholder="p.key"
                @blur="compile"
              />
            </div>
          </div>
          <div v-else class="qd-caption">该规则无需参数</div>
        </div>
      </div>

      <div class="rounded-md px-3 py-2" :style="{ background: 'var(--qd-bg-muted)' }">
        <div class="qd-caption mb-1">生成的 SQL 表达式</div>
        <div class="qd-mono text-[12px] break-all">{{ compiled || '—' }}</div>
      </div>
    </div>

    <template #footer>
      <NSpace justify="end">
        <NButton @click="emit('update:show', false)">关闭</NButton>
        <NButton type="primary" :disabled="!compiled || !steps.length" @click="insert">插入到 SQL</NButton>
      </NSpace>
    </template>
  </NModal>
</template>
