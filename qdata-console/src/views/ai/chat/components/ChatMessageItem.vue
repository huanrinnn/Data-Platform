<script setup lang="ts">
import { computed } from 'vue'
import { NSpin } from 'naive-ui'
import { PhUser, PhSparkle, PhWarningCircle } from '@phosphor-icons/vue'
import SmartChart from './SmartChart.vue'
import { parseAnswerContent } from '@/api/ai/chat'

/**
 * 一条消息。用户消息是右对齐的浅色气泡；助手消息是左对齐的卡片，
 * 内容可能是：流式生成中的占位、纯文本、结构化图表、或错误。
 */
const props = defineProps<{
  role: 'user' | 'assistant'
  content: string
  streaming?: boolean
  error?: boolean
  canExport?: boolean
  exporting?: boolean
}>()

const emit = defineEmits<{ (e: 'export'): void }>()

const parsed = computed(() => parseAnswerContent(props.content))
const answer = computed(() => parsed.value.answer)

/** 流式过程中不展示半截 JSON，只展示进度 */
const streamingPlaceholder = computed(() => props.streaming && !answer.value)

const plainText = computed(() => {
  if (props.role === 'user') return props.content
  return parsed.value.text
})
</script>

<template>
  <div class="flex gap-3" :class="role === 'user' ? 'flex-row-reverse' : 'flex-row'">
    <div
      class="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full"
      :style="
        role === 'user'
          ? { background: 'var(--qd-bg-sunken)', color: 'var(--qd-text-tertiary)' }
          : { background: 'var(--qd-brand-50)', color: 'var(--qd-brand-600)' }
      "
    >
      <PhUser v-if="role === 'user'" :size="15" />
      <PhSparkle v-else :size="15" />
    </div>

    <div class="min-w-0 max-w-[min(760px,86%)]">
      <!-- 用户 -->
      <div
        v-if="role === 'user'"
        class="whitespace-pre-wrap break-words rounded-xl px-3.5 py-2.5 text-[13px] leading-6"
        :style="{ background: 'var(--qd-brand-50)', color: 'var(--qd-text-primary)' }"
      >
        {{ content }}
      </div>

      <!-- 助手 -->
      <div v-else class="qd-card px-3.5 py-3">
        <div
          v-if="error"
          class="flex items-start gap-2 text-[13px] leading-6"
          :style="{ color: 'var(--qd-danger)' }"
        >
          <PhWarningCircle :size="16" class="mt-1 shrink-0" />
          <span class="whitespace-pre-wrap break-words">{{ plainText || '问数失败，请重试' }}</span>
        </div>

        <div v-else-if="streamingPlaceholder" class="flex items-center gap-2 text-[13px]" :style="{ color: 'var(--qd-text-tertiary)' }">
          <NSpin :size="14" />
          正在理解问题、生成 SQL 并查询数据…
        </div>

        <template v-else>
          <SmartChart
            v-if="answer && (answer.chatData || answer.detailData)"
            :answer="answer"
            :can-export="canExport"
            :exporting="exporting"
            @export="emit('export')"
          />
          <p v-else class="m-0 whitespace-pre-wrap break-words text-[13px] leading-6" :style="{ color: 'var(--qd-text-secondary)' }">
            {{ plainText }}
          </p>
        </template>
      </div>
    </div>
  </div>
</template>
