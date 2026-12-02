<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NAlert, NButton, NInput, NInputNumber, NRadioButton, NRadioGroup, NSelect, NSpace, NSwitch } from 'naive-ui'
import {
  buildCron,
  describeCron,
  formatNextRun,
  nextRunTimes,
  parseCron,
  type ScheduleConfig,
  type ScheduleMode,
} from './cron-natural'

/**
 * 调度编辑器（自然语言版）。
 *
 * 普通用户只需要选「多久跑一次 + 几点」，不用接触 Quartz cron；
 * 懂 cron 的人可以打开「高级」直接写表达式。
 */
const props = defineProps<{
  /** 当前 cron（v-model:cron） */
  cron: string
  label?: string
}>()
const emit = defineEmits<{ (e: 'update:cron', value: string): void }>()

const modeOptions: Array<{ label: string; value: ScheduleMode }> = [
  { label: '仅手动执行', value: 'manual' },
  { label: '每分钟', value: 'everyMinute' },
  { label: '每 N 分钟', value: 'everyNMinutes' },
  { label: '每小时', value: 'hourly' },
  { label: '每天', value: 'daily' },
  { label: '每周', value: 'weekly' },
  { label: '每月', value: 'monthly' },
  { label: '自定义 cron', value: 'custom' },
]

const config = ref<ScheduleConfig>({ mode: 'daily', hour: 2, minute: 0 })
const advanced = ref(false)
const customCron = ref('')

/** cron → 结构化（打开时回填一次，后续由界面驱动） */
watch(
  () => props.cron,
  (value) => {
    const parsed = parseCron(value)
    config.value = parsed
    if (parsed.mode === 'custom') {
      advanced.value = true
      customCron.value = parsed.cron || ''
    }
  },
  { immediate: true },
)

const hourOptions = Array.from({ length: 24 }, (_, i) => ({ label: `${String(i).padStart(2, '0')} 时`, value: i }))
const minuteOptions = Array.from({ length: 60 }, (_, i) => ({ label: `${String(i).padStart(2, '0')} 分`, value: i }))
const weekdayOptions = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map((label, index) => ({
  label,
  value: index + 1,
}))

/** 结构化配置 → cron，并回传给父组件 */
function syncCron() {
  const next = advanced.value ? customCron.value.trim() || '0 0 2 * * ?' : buildCron(config.value)
  emit('update:cron', next)
}

watch(
  config,
  () => {
    if (!advanced.value) syncCron()
  },
  { deep: true },
)

watch(advanced, (value) => {
  if (value) {
    customCron.value = props.cron || buildCron(config.value)
  } else {
    // 关掉高级模式时，尽量把已有 cron 反解成结构化配置
    config.value = parseCron(props.cron)
    syncCron()
  }
})

watch(customCron, () => {
  if (advanced.value) syncCron()
})

const currentCron = computed(() => (advanced.value ? customCron.value : buildCron(config.value)))
const humanText = computed(() => describeCron(currentCron.value))
const nextRuns = computed(() => nextRunTimes(currentCron.value, 3).map((d) => formatNextRun(d)))

const presets = [
  { label: '每天 02:00', cron: '0 0 2 * * ?' },
  { label: '每小时', cron: '0 0 * * * ?' },
  { label: '每 5 分钟', cron: '0 */5 * * * ?' },
  { label: '工作日 09:00', cron: '0 0 9 ? * 2,3,4,5,6' },
]
function applyPreset(cron: string) {
  const parsed = parseCron(cron)
  if (parsed.mode === 'custom') {
    advanced.value = true
    customCron.value = cron
  } else {
    advanced.value = false
    config.value = parsed
  }
  emit('update:cron', cron)
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="flex flex-wrap items-center gap-2">
      <NSelect
        v-if="!advanced"
        v-model:value="config.mode"
        :options="modeOptions.filter((o) => o.value !== 'custom')"
        class="w-[130px]"
        size="small"
      />

      <!-- 每 N 分钟 -->
      <template v-if="!advanced && config.mode === 'everyNMinutes'">
        <NInputNumber v-model:value="config.interval" :min="1" :max="59" size="small" class="w-[110px]">
          <template #suffix>分钟</template>
        </NInputNumber>
      </template>

      <!-- 每小时 -->
      <template v-if="!advanced && config.mode === 'hourly'">
        <NSelect v-model:value="config.minute" :options="minuteOptions" size="small" class="w-[110px]" />
        <span class="qd-caption">执行</span>
      </template>

      <!-- 每天 / 每周 / 每月 -->
      <template v-if="!advanced && ['daily', 'weekly', 'monthly'].includes(config.mode)">
        <NSelect
          v-if="config.mode === 'weekly'"
          v-model:value="config.weekdays"
          :options="weekdayOptions"
          multiple
          size="small"
          class="w-[220px]"
          placeholder="选星期"
        />
        <NInputNumber
          v-if="config.mode === 'monthly'"
          v-model:value="config.dayOfMonth"
          :min="1"
          :max="28"
          size="small"
          class="w-[120px]"
        >
          <template #suffix>号</template>
        </NInputNumber>
        <NSelect v-model:value="config.hour" :options="hourOptions" size="small" class="w-[100px]" />
        <NSelect v-model:value="config.minute" :options="minuteOptions" size="small" class="w-[100px]" />
      </template>

      <div class="ml-auto flex items-center gap-1">
        <span class="qd-caption">高级(cron)</span>
        <NSwitch v-model:value="advanced" size="small" />
      </div>
    </div>

    <NInput v-if="advanced" v-model:value="customCron" size="small" class="qd-mono" placeholder="0 0 2 * * ?" />

    <div v-if="!advanced" class="flex flex-wrap items-center gap-1">
      <span class="qd-caption">快捷：</span>
      <NButton v-for="item in presets" :key="item.cron" size="tiny" quaternary @click="applyPreset(item.cron)">
        {{ item.label }}
      </NButton>
    </div>

    <NAlert v-if="config.mode === 'manual' && !advanced" type="warning" :bordered="false" class="px-3 py-2">
      <div class="text-[13px]">
        <b>仅手动执行</b>：该任务不会按时间自动触发，只能在任务列表点「立即执行」运行。
        上线后也只在手动触发时才跑（调度里会挂一个 2099 年的占位时间，不会误跑）。
      </div>
    </NAlert>
    <NAlert v-else type="info" :bordered="false" class="px-3 py-2">
      <div class="text-[13px]">
        <b>{{ humanText }}</b>
        <span v-if="nextRuns.length" class="qd-caption ml-2">
          下次执行：{{ nextRuns.join(' · ') }}
        </span>
      </div>
      <div v-if="advanced" class="qd-caption qd-mono mt-1">cron：{{ currentCron }}</div>
    </NAlert>
  </div>
</template>
