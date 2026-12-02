<script setup lang="ts">
import { computed } from 'vue'
import { NDataTable, NTag } from 'naive-ui'
import { PhDownloadSimple, PhTable, PhCode } from '@phosphor-icons/vue'
import type { AiAnswerPayload } from '@/api/ai/chat'

/**
 * 智能图表卡片
 *
 * 后端返回的是"已经算好的数"：chatData 给出 x 轴标签与每个度量的取值序列，
 * detailData 给出明细行。这里不引图表库——问数的图形只有"类目 + 少数度量"这一种形态，
 * 用横向条形图（而不是纵向）能把长中文类目名完整显示，也省掉一个 ~1MB 的依赖。
 */
const props = defineProps<{
  answer: AiAnswerPayload
  /** 消息还没落库时不允许导出 */
  canExport?: boolean
  exporting?: boolean
}>()

const emit = defineEmits<{ (e: 'export'): void }>()

interface BarRow {
  label: string
  value: number
  raw: string
  percent: number
}

const labels = computed(() => props.answer.chatData?.xAxisData || [])
const series = computed(() => props.answer.chatData?.yAxisDataArr || [])
const measures = computed(() => {
  const value = props.answer.measure
  if (Array.isArray(value)) return value
  return value ? [value] : []
})

/** 多度量时每个度量一组颜色；当前后端基本只返回单个度量 */
const SERIES_COLORS = ['var(--qd-brand-500)', '#14b8a6', '#f59e0b', '#8b5cf6']

const bars = computed<BarRow[]>(() => {
  const values = series.value[0] || []
  const numbers = values.map((item) => Number(item) || 0)
  const max = Math.max(...numbers.map((n) => Math.abs(n)), 0)
  return labels.value.map((label, index) => {
    const value = numbers[index] ?? 0
    return {
      label: String(label),
      value,
      raw: formatNumber(value),
      percent: max > 0 ? Math.max((Math.abs(value) / max) * 100, 2) : 0,
    }
  })
})

const extraSeries = computed(() =>
  series.value.slice(1).map((values, index) => ({
    color: SERIES_COLORS[(index + 1) % SERIES_COLORS.length],
    name: measures.value[index + 1] || `度量 ${index + 2}`,
    rows: labels.value.map((label, i) => ({ label: String(label), value: Number(values[i]) || 0 })),
  })),
)

const detailRows = computed(() => props.answer.detailData?.list || [])

const detailColumns = computed(() => {
  const first = detailRows.value[0]
  if (!first) return []
  const descriptions = props.answer.detailData?.label || []
  return Object.keys(first).map((key, index) => ({
    title: descriptions[index] || key,
    key,
    ellipsis: { tooltip: true },
    render: (row: Record<string, unknown>) => {
      const value = row[key]
      return typeof value === 'number' ? formatNumber(value) : String(value ?? '')
    },
  }))
})

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '-'
  if (Number.isInteger(value)) return value.toLocaleString('zh-CN')
  return value.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <!-- 摘要 -->
    <p v-if="answer.msg" class="m-0 text-[13px] leading-6" :style="{ color: 'var(--qd-text-secondary)' }">
      {{ answer.msg }}
    </p>

    <!-- 条形图 -->
    <div
      v-if="bars.length"
      class="rounded-lg border p-3"
      :style="{ borderColor: 'var(--qd-border)', background: 'var(--qd-bg-page)' }"
    >
      <div class="mb-2 flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 text-[12px]" :style="{ color: 'var(--qd-text-tertiary)' }">
          <span>{{ answer.dimension || '维度' }}</span>
          <span>→</span>
          <span v-for="measure in measures" :key="measure" class="qd-mono">{{ measure }}</span>
        </div>
        <span class="qd-caption">{{ bars.length }} 条</span>
      </div>

      <ul class="m-0 flex list-none flex-col gap-2 p-0">
        <li v-for="row in bars" :key="row.label" class="grid grid-cols-[minmax(0,140px)_1fr_auto] items-center gap-2">
          <span class="truncate text-[12px]" :title="row.label" :style="{ color: 'var(--qd-text-secondary)' }">
            {{ row.label }}
          </span>
          <span class="h-2 overflow-hidden rounded-full" :style="{ background: 'var(--qd-bg-sunken)' }">
            <span
              class="block h-full rounded-full transition-[width] duration-500"
              :style="{ width: row.percent + '%', background: 'var(--qd-brand-500)' }"
            />
          </span>
          <span class="qd-num text-[12px] font-medium" :style="{ color: 'var(--qd-text-primary)' }">{{ row.raw }}</span>
        </li>
      </ul>

      <div v-if="extraSeries.length" class="mt-3 flex flex-wrap gap-3">
        <div v-for="item in extraSeries" :key="item.name" class="text-[12px]" :style="{ color: 'var(--qd-text-tertiary)' }">
          <span class="mr-1 inline-block h-2 w-2 rounded-full align-middle" :style="{ background: item.color }" />
          {{ item.name }}：{{ item.rows.map((row) => row.value).join(' / ') }}
        </div>
      </div>
    </div>

    <!-- 明细 -->
    <details v-if="detailRows.length" class="group rounded-lg border" :style="{ borderColor: 'var(--qd-border)' }">
      <summary
        class="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-[12px]"
        :style="{ color: 'var(--qd-text-secondary)' }"
      >
        <PhTable :size="14" />
        明细数据（{{ detailRows.length }} 行）
        <span class="ml-auto text-[11px]" :style="{ color: 'var(--qd-text-tertiary)' }">展开 / 收起</span>
      </summary>
      <div class="px-2 pb-2">
        <NDataTable
          :columns="detailColumns"
          :data="detailRows"
          size="small"
          :max-height="240"
          :bordered="false"
          :single-line="false"
        />
      </div>
    </details>

    <!-- SQL -->
    <details v-if="answer.sql" class="rounded-lg border" :style="{ borderColor: 'var(--qd-border)' }">
      <summary
        class="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-[12px]"
        :style="{ color: 'var(--qd-text-secondary)' }"
      >
        <PhCode :size="14" />
        生成的 SQL
        <NTag v-if="answer.timeGrain" size="small" :bordered="false">{{ answer.timeGrain }}</NTag>
      </summary>
      <pre
        class="qd-mono m-0 overflow-x-auto px-3 pb-3 text-[12px] leading-5"
        :style="{ color: 'var(--qd-text-tertiary)' }"
        >{{ answer.sql }}</pre
      >
    </details>

    <div v-if="bars.length || detailRows.length" class="flex items-center gap-2">
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[12px] transition-colors"
        :style="{ borderColor: 'var(--qd-border)', color: 'var(--qd-text-secondary)' }"
        :disabled="!canExport || exporting"
        @click="emit('export')"
      >
        <PhDownloadSimple :size="14" />
        {{ exporting ? '导出中…' : '导出明细' }}
      </button>
    </div>
  </div>
</template>
