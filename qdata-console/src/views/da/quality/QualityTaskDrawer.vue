<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import {
  NButton,
  NDrawer,
  NDrawerContent,
  NForm,
  NFormItem,
  NInput,
  NSelect,
  NSpace,
  NSpin,
  NStep,
  NSteps,
  NTag,
  useMessage,
} from 'naive-ui'
import { PhPlus, PhTrash } from '@phosphor-icons/vue'
import ScheduleEditor from '@/views/dpp/task/components/ScheduleEditor.vue'
import { useAuthStore } from '@/stores/auth'
import { useProjectStore } from '@/stores/project'
import { listAssetPage, listAssetColumns, type DaAsset } from '@/api/da/asset'
import { listAssetColumnRels, listDataElemRules } from '@/api/da/dataElem'
import { listUser } from '@/api/system/user'
import { qualityCatApi } from '@/api/att/cat'
import { useCategoryOptions } from '@/composables/useCategoryOptions'
import {
  QUALITY_RULE_TYPES,
  buildQualityRule,
  createQualityTask,
  getQualityTask,
  updateQualityTask,
  type QualityRuleCode,
  type QualityTaskRule,
} from '@/api/dpp/quality'

/**
 * 新建 / 编辑质量任务（按资产编排）
 *
 * 流程：选资产表 → 勾字段 → 每个字段选一种校验规则 → 设调度 → 保存。
 * 保存结构：任务 + dppQualityTaskObjSaveReqVO（1 个检测对象）+ dppQualityTaskEvaluateRespVOS（每个字段一条规则）。
 */
const props = defineProps<{ show: boolean; taskId?: number | null }>()

/** 质量任务类目：入口就在本抽屉里，保存后立即刷新下拉 */
const qualityCats = useCategoryOptions(qualityCatApi)
const qualityCatOptions = qualityCats.options
const emit = defineEmits<{ (e: 'update:show', v: boolean): void; (e: 'saved'): void }>()

const message = useMessage()
const project = useProjectStore()
const auth = useAuthStore()

const saving = ref(false)
/** 向导步骤：1 选择资产 → 2 配置规则 → 3 调度与保存（与同步任务向导一致） */
const step = ref(1)
const loading = ref(false)

interface RuleRow {
  key: string
  column: string | null
  ruleCode: QualityRuleCode
  minLength: string
  maxLength: string
  minValue: string
  maxValue: string
  enumValues: string
}

const form = reactive({
  taskName: '',
  catCode: '',
  contact: '',
  contactNumber: '',
  cycle: '0 0 2 * * ?',
  priority: 'medium',
  description: '',
  assetId: null as number | null,
  datasourceId: null as number | null,
  tableName: '',
})

/** 负责人候选：有 system:user:list 权限就列全部，没有就退化为本人（不阻塞新建） */
interface AssigneeUser {
  userId?: number
  label: string
  phone?: string
}
const assignees = ref<AssigneeUser[]>([])

async function loadAssignees() {
  try {
    const res = await listUser({ pageNum: 1, pageSize: 200, status: '0' })
    const rows = res.rows || []
    assignees.value = rows
      .filter((u) => u.userId != null)
      .map((u) => ({
        userId: Number(u.userId),
        label: `${u.nickName || u.userName || ''}${u.userName ? `（${u.userName}）` : ''}`,
        phone: u.phonenumber,
      }))
  } catch {
    assignees.value = []
  }
  if (!assignees.value.length && auth.userId) {
    assignees.value = [
      { userId: Number(auth.userId), label: `${auth.nickName || '本人'}（本人）` },
    ]
  }
}

const assigneeOptions = computed(() => assignees.value.map((u) => ({ label: u.label, value: u.userId as number })))
/** 直接记住选中的 userId，比用名字反查可靠 */
const assigneeId = ref<number | null>(null)

const assigneeValue = computed(() => {
  if (assigneeId.value) return assigneeId.value
  // 编辑回读时只有名字：按名字精确匹配一次
  const hit = assignees.value.find((u) => u.label === `${form.contact}（${u.label.match(/（(.+)）$/)?.[1] || ''}）` || u.label.startsWith(`${form.contact}（`))
  return hit?.userId ?? null
})

/** 选中负责人后自动填联系方式 */
function onAssigneeChange(userId: number | null) {
  assigneeId.value = userId
  const user = assignees.value.find((u) => u.userId === userId)
  form.contact = user ? user.label.split('（')[0] : ''
  form.contactNumber = user?.phone ? String(user.phone) : ''
}

const assets = ref<DaAsset[]>([])
const columns = ref<string[]>([])
const rules = ref<RuleRow[]>([])
const columnsLoading = ref(false)

const editing = computed(() => Boolean(props.taskId))

const assetOptions = computed(() =>
  assets.value
    .filter((a) => a.datasourceId != null)
    .map((a) => ({
      label: `${a.name || a.tableName} （${a.tableName}）`,
      value: a.id as number,
    })),
)

const columnOptions = computed(() => columns.value.map((c) => ({ label: c, value: c })))

const ruleTypeOptions = QUALITY_RULE_TYPES.map((t) => ({ label: t.label, value: t.value }))

/** 按"已绑定数据元"批量加规则：读资产字段的数据元绑定 + 每个数据元预设规则 */
async function addRulesFromDataElem() {
  if (!form.assetId) {
    message.warning('请先选择资产表')
    return
  }
  try {
    const rels = await listAssetColumnRels(form.assetId)
    const rows = rels.data?.rows || []
    if (!rows.length) {
      message.info('该资产还没有字段绑定数据元')
      return
    }
    // 按数据元分组：一个数据元的规则要应用到它绑定的所有字段
    const byElem = new Map<number, string[]>()
    for (const rel of rows) {
      const elemId = Number(rel.dataElemId ?? 0)
      const col = String(rel.columnName || '')
      if (!elemId || !col) continue
      const list = byElem.get(elemId) || []
      list.push(col)
      byElem.set(elemId, list)
    }

    let added = 0
    const names: string[] = []
    for (const [elemId, columns] of byElem) {
      const res = await listDataElemRules(elemId).catch(() => null)
      const elemRules = res?.data?.rows || []
      for (const rule of elemRules) {
        const code = String(rule.ruleCode || '') as QualityRuleCode
        // 只加质量模块能算对的类型（其它类型执行器会写 -1 哨兵）
        if (!['NOT_NULL_VALIDATION', 'UNIQUE_VALIDATION', 'LENGTH_VALIDATION', 'NUM_VALIDATION', 'ENUM_VALIDATION'].includes(code)) continue
        for (const column of columns) {
          // 去重：同字段同规则不重复加
          const exists = rules.value.some((r) => r.column === column && r.ruleCode === code)
          if (exists) continue
          const row = newRule(column)
          row.ruleCode = code
          rules.value.push(row)
          added++
        }
        names.push(`${String(rule.ruleName || rule.ruleCode)}`)
      }
    }
    if (!added) {
      message.info('绑定的数据元上没有可用的校验规则')
      return
    }
    message.success(`已按数据元添加 ${added} 条规则${names.length ? '：' + [...new Set(names)].join('、') : ''}`)
  } catch (error) {
    message.error((error as Error)?.message || '按数据元添加规则失败')
  }
}

function newRule(column?: string): RuleRow {
  return {
    key: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    column: column || null,
    ruleCode: 'NOT_NULL_VALIDATION',
    minLength: '0',
    maxLength: '255',
    minValue: '',
    maxValue: '',
    enumValues: '',
  }
}

function addRule(column?: string) {
  rules.value.push(newRule(column))
}

function removeRule(key: string) {
  rules.value = rules.value.filter((r) => r.key !== key)
}

async function loadAssets() {
  try {
    const res = await listAssetPage({
      pageNum: 1,
      pageSize: 200,
      projectId: project.currentId ?? undefined,
      projectCode: project.currentCode || undefined,
    })
    assets.value = res.data?.rows || []
  } catch {
    assets.value = []
  }
}

async function onAssetChange(assetId: number | null) {
  const asset = assets.value.find((a) => a.id === assetId)
  form.assetId = (asset?.id as number) ?? null
  form.datasourceId = (asset?.datasourceId as number) ?? null
  form.tableName = String(asset?.tableName || '')
  columns.value = []
  if (!asset?.id) return
  columnsLoading.value = true
  try {
    const res = await listAssetColumns(asset.id)
    columns.value = (res.data || [])
      .map((c) => String(c.columnName || ''))
      .filter(Boolean)
  } catch {
    columns.value = []
  } finally {
    columnsLoading.value = false
  }
}

/** 编辑时回读：后端把对象和规则放在同一个响应里 */
async function loadForEdit(id: number) {
  loading.value = true
  try {
    const res = await getQualityTask(id)
    const data = res.data
    if (!data) return
    form.taskName = String(data.taskName || '')
    form.catCode = data.catCode && data.catCode !== '-1' ? String(data.catCode) : ''
    form.contact = String(data.contact || '')
  assigneeId.value = null
    form.contactNumber = String(data.contactNumber || '')
    form.cycle = String(data.cycle || '0 0 2 * * ?')
    form.priority = String(data.priority || 'medium')
    form.description = String(data.description || '')

    const obj = data.dppQualityTaskObjSaveReqVO?.[0]
    if (obj) {
      form.datasourceId = (obj.datasourceId as number) ?? null
      form.tableName = String(obj.tableName || '')
      const asset = assets.value.find((a) => String(a.tableName) === form.tableName)
      if (asset?.id) {
        await onAssetChange(asset.id)
      }
    }

    const rulesRaw = data.dppQualityTaskEvaluateSaveReqVO || []
    rules.value = (rulesRaw as QualityTaskRule[]).map((r: QualityTaskRule) => {
      const row = newRule(String(r.evaColumn || ''))
      row.ruleCode = (r.ruleCode as QualityRuleCode) || 'NOT_NULL_VALIDATION'
      try {
        const parsed = JSON.parse(String(r.rule || '{}')) as Record<string, unknown>
        row.minLength = String(parsed.minLength ?? '0')
        row.maxLength = String(parsed.maxLength ?? '255')
        row.minValue = String(parsed.minValue ?? '')
        row.maxValue = String(parsed.maxValue ?? '')
        const values = parsed.validValues as unknown
        row.enumValues = Array.isArray(values) ? values.join(',') : ''
      } catch {
        /* rule 不是 JSON 就按默认值 */
      }
      return row
    })
  } catch (error) {
    message.error((error as Error)?.message || '读取任务失败')
  } finally {
    loading.value = false
  }
}

function reset() {
  step.value = 1
  form.taskName = ''
  form.catCode = ''

  form.contact = auth.nickName || ''
  assigneeId.value = null
  form.contactNumber = ''
  form.cycle = '0 0 2 * * ?'
  form.priority = 'medium'
  form.description = ''
  form.datasourceId = null
  form.tableName = ''
  columns.value = []
  rules.value = []
}

watch(
  () => props.show,
  async (show) => {
    if (!show) return
    reset()
    void qualityCats.reload()
    await Promise.all([loadAssets(), loadAssignees()])
    if (props.taskId) await loadForEdit(props.taskId)
  },
)

function nextStep() {
  if (step.value === 1) {
    if (!form.taskName.trim()) {
      message.warning('请填写任务名称')
      return
    }
    if (!form.tableName) {
      message.warning('请选择校验的资产表')
      return
    }
  }
  if (step.value === 2 && !rules.value.filter((r) => r.column).length) {
    message.warning('至少配置一条校验规则')
    return
  }
  step.value = Math.min(3, step.value + 1)
}

async function submit() {
  if (!project.currentId) {
    message.warning('请先在顶栏选择项目，质量任务会归属到当前项目')
    return
  }
  if (!form.taskName.trim()) {
    message.warning('请填写任务名称')
    return
  }
  if (!form.tableName) {
    message.warning('请先选择要校验的资产表')
    return
  }
  const validRules = rules.value.filter((r) => r.column)
  if (!validRules.length) {
    message.warning('至少配置一条校验规则')
    return
  }

  const payload = {
    id: props.taskId ?? undefined,
    taskName: form.taskName.trim(),
    catCode: form.catCode || '-1',
    projectId: project.currentId ?? undefined,
    projectCode: project.currentCode || undefined,
    contact: form.contact || auth.nickName || undefined,
    contactNumber: form.contactNumber || undefined,
    status: '0',
    description: form.description || undefined,
    priority: form.priority,
    workerGroup: 'default',
    strategy: 'PARALLEL',
    cycle: form.cycle,
    dppQualityTaskObjSaveReqVO: [
      {
        name: `资产质量_${form.tableName}`,
        datasourceId: form.datasourceId ?? undefined,
        tableName: form.tableName,
      },
    ],
    // 保存接口认的是 ...SaveReqVO（Rx 里 ...RespVOS 是回读时的名字）
    dppQualityTaskEvaluateSaveReqVO: validRules.map((r) => {
      const type = QUALITY_RULE_TYPES.find((t) => t.value === r.ruleCode)
      return {
        name: `${r.column}_${type?.label || r.ruleCode}`,
        ruleCode: r.ruleCode,
        ruleName: type?.label || r.ruleCode,
        ruleType: type?.ruleType,
        dimensionType: type?.dimensionType,
        warningLevel: '2',
        status: '1',
        evaColumn: r.column ?? undefined,
        objName: `资产质量_${form.tableName}`,
        tableName: form.tableName,
        datasourceId: form.datasourceId ?? undefined,
        rule: buildQualityRule(r.ruleCode, columns.value, {
          minLength: r.minLength,
          maxLength: r.maxLength,
          minValue: r.minValue,
          maxValue: r.maxValue,
          enumValues: r.enumValues,
        }),
      }
    }),
  }

  saving.value = true
  try {
    if (props.taskId) {
      await updateQualityTask(payload)
      message.success('已保存')
    } else {
      await createQualityTask(payload)
      message.success('已创建质量任务')
    }
    emit('saved')
    emit('update:show', false)
  } catch (error) {
    message.error((error as Error)?.message || '保存失败')
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void qualityCats.reload()
  if (props.show) void Promise.all([loadAssets(), loadAssignees()])
})
</script>

<template>
  <NDrawer :show="show" :width="900" placement="right" @update:show="(v: boolean) => emit('update:show', v)">
    <NDrawerContent :title="editing ? '编辑质量任务' : '新建质量任务'" closable>
      <NSpin :show="loading">
        <NSteps :current="step" size="small" class="mb-4">
          <NStep title="选择资产" description="要校验哪张表" />
          <NStep title="配置规则" description="字段 + 校验方式" />
          <NStep title="调度与保存" description="多久跑一次" />
        </NSteps>

        <!-- 第 1 步：任务名与资产表 -->
        <div v-if="step === 1" class="flex flex-col gap-3">
          <NForm label-placement="top" size="small">
            <div class="grid grid-cols-2 gap-x-4">
              <NFormItem label="任务名称" required>
                <NInput v-model:value="form.taskName" placeholder="如：ODS-客户 质量校验" />
              </NFormItem>
              <NFormItem label="任务类目">
                <NSelect
                  v-model:value="form.catCode"
                  :options="qualityCatOptions"
                  placeholder="未分类"
                  clearable
                />
              </NFormItem>
            </div>
            <NFormItem label="校验对象（资产表）" required>
              <NSelect
                :value="null"
                :options="assetOptions"
                filterable
                placeholder="选择要校验的资产表"
                @update:value="onAssetChange"
              />
            </NFormItem>
          </NForm>

          <div class="flex items-center gap-2">
            <NTag v-if="form.tableName" size="small" :bordered="false">{{ form.tableName }}</NTag>
            <span v-if="columnsLoading" class="qd-caption">读取字段中…</span>
            <span v-else-if="columns.length" class="qd-caption">共 {{ columns.length }} 个字段</span>
            <span v-else class="qd-caption">请选择一张资产表</span>
          </div>

          <div v-if="columns.length" class="rounded-md px-3 py-2 text-[12px]" :style="{ background: 'var(--qd-bg-sunken)' }">
            字段：{{ columns.join('、') }}
          </div>
        </div>

        <!-- 第 2 步：规则 -->
        <div v-else-if="step === 2" class="flex flex-col gap-3">
          <div class="flex items-center justify-between">
            <span class="text-[13px] font-semibold">校验规则（{{ rules.length }}）</span>
            <NSpace :size="8">
              <NButton size="small" :disabled="!form.assetId" @click="addRulesFromDataElem">
                <template #icon><PhPlus :size="14" /></template>
                按数据元添加
              </NButton>
              <NButton size="small" :disabled="!columns.length" @click="addRule()">
                <template #icon><PhPlus :size="14" /></template>
                手动添加
              </NButton>
            </NSpace>
          </div>

          <div v-if="!rules.length" class="qd-caption py-8 text-center">
            还没有规则：点「添加规则」，为字段挑一种校验（非空 / 唯一 / 长度 / 数值范围 / 枚举）。
          </div>

          <!-- 规则列表：表格化，列铺满宽度（原来是每条占一整条灰底长条，右边全空） -->
          <div v-else class="flex flex-col">
            <div
              class="grid grid-cols-[1fr_150px_1fr_60px] items-center gap-2 border-b pb-1 qd-caption"
              :style="{ borderColor: 'var(--qd-border)' }"
            >
              <span>字段</span>
              <span>校验方式</span>
              <span>参数</span>
              <span class="text-right">操作</span>
            </div>

            <div
              v-for="rule in rules"
              :key="rule.key"
              class="grid grid-cols-[1fr_150px_1fr_60px] items-center gap-2 border-b py-1.5"
              :style="{ borderColor: 'var(--qd-border)' }"
            >
              <NSelect
                v-model:value="rule.column"
                :options="columnOptions"
                size="small"
                filterable
                placeholder="选择字段"
              />
              <NSelect v-model:value="rule.ruleCode" :options="ruleTypeOptions" size="small" />

              <div class="flex min-w-0 items-center gap-1">
                <template v-if="rule.ruleCode === 'LENGTH_VALIDATION'">
                  <NInput v-model:value="rule.minLength" size="small" class="w-[74px]" placeholder="最小" />
                  <span class="qd-caption shrink-0">~</span>
                  <NInput v-model:value="rule.maxLength" size="small" class="w-[74px]" placeholder="最大" />
                  <span class="qd-caption ml-1 shrink-0">位</span>
                </template>
                <template v-else-if="rule.ruleCode === 'NUM_VALIDATION'">
                  <NInput v-model:value="rule.minValue" size="small" class="w-[90px]" placeholder="最小值" />
                  <span class="qd-caption shrink-0">~</span>
                  <NInput v-model:value="rule.maxValue" size="small" class="w-[90px]" placeholder="最大值" />
                </template>
                <template v-else-if="rule.ruleCode === 'ENUM_VALIDATION'">
                  <NInput v-model:value="rule.enumValues" size="small" placeholder="允许值，逗号分隔：ACTIVE,INACTIVE" />
                </template>
                <span v-else class="qd-caption">无需额外参数</span>
              </div>

              <div class="text-right">
                <NButton size="tiny" quaternary type="error" @click="removeRule(rule.key)">
                  <template #icon><PhTrash :size="14" /></template>
                </NButton>
              </div>
            </div>
          </div>
        </div>
        <!-- 第 3 步：调度与保存 -->
        <div v-else class="flex flex-col gap-3">
          <NForm label-placement="top" size="small">
            <div class="grid grid-cols-3 gap-x-4">
              <NFormItem label="负责人">
                <NSelect
                  :value="assigneeValue"
                  :options="assigneeOptions"
                  filterable
                  clearable
                  placeholder="选择负责人（自动带出手机号）"
                  @update:value="onAssigneeChange"
                />
              </NFormItem>
              <NFormItem label="联系方式">
                <NInput v-model:value="form.contactNumber" placeholder="可选" />
              </NFormItem>
              <NFormItem label="优先级">
                <NSelect
                  v-model:value="form.priority"
                  :options="[
                    { label: '高', value: 'high' },
                    { label: '中', value: 'medium' },
                    { label: '低', value: 'low' },
                  ]"
                />
              </NFormItem>
            </div>
            <NFormItem label="调度">
              <ScheduleEditor v-model:cron="form.cycle" />
            </NFormItem>
            <NFormItem label="描述">
              <NInput v-model:value="form.description" type="textarea" :rows="2" placeholder="可选" />
            </NFormItem>
          </NForm>

          <div class="rounded-md px-3 py-2 text-[12px]" :style="{ background: 'var(--qd-bg-sunken)' }">
            将创建：任务「{{ form.taskName || '未命名' }}」，校验表
            <b>{{ form.tableName || '未选择' }}</b>，规则 <b>{{ rules.filter((r) => r.column).length }}</b> 条，
            调度 <b>{{ form.cycle }}</b>
          </div>
        </div>
      </NSpin>

      <template #footer>
        <NSpace justify="space-between" class="w-full">
          <NButton v-if="step > 1" @click="step -= 1">上一步</NButton>
          <span v-else />
          <NSpace>
            <NButton @click="emit('update:show', false)">取消</NButton>
            <NButton v-if="step < 3" type="primary" @click="nextStep">下一步</NButton>
            <NButton v-else type="primary" :loading="saving" @click="submit">
              {{ editing ? '保存' : '创建' }}
            </NButton>
          </NSpace>
        </NSpace>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>