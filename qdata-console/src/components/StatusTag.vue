<script setup lang="ts">
import { computed } from 'vue'

type Tone = 'default' | 'success' | 'warning' | 'error' | 'info'

const props = defineProps<{
  label: string
  tone?: Tone
}>()

const palette: Record<Tone, { fg: string; bg: string; dot: string }> = {
  default: { fg: 'var(--qd-text-secondary)', bg: 'var(--qd-bg-sunken)', dot: 'var(--qd-text-disabled)' },
  success: { fg: 'var(--qd-success)', bg: 'var(--qd-success-bg)', dot: 'var(--qd-success)' },
  warning: { fg: 'var(--qd-warning)', bg: 'var(--qd-warning-bg)', dot: 'var(--qd-warning)' },
  error: { fg: 'var(--qd-danger)', bg: 'var(--qd-danger-bg)', dot: 'var(--qd-danger)' },
  info: { fg: 'var(--qd-info)', bg: 'var(--qd-info-bg)', dot: 'var(--qd-info)' },
}

/** Status is never communicated by colour alone: a dot plus the label text. */
const style = computed(() => palette[props.tone || 'default'])
</script>

<template>
  <span
    class="inline-flex items-center gap-1.5 rounded-full px-2 py-[1px] text-[12px] font-medium leading-[18px]"
    :style="{ background: style.bg, color: style.fg }"
  >
    <span class="h-1.5 w-1.5 shrink-0 rounded-full" :style="{ background: style.dot }" aria-hidden="true" />
    {{ label }}
  </span>
</template>
