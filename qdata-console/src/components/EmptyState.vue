<script setup lang="ts">
import { PhTag } from '@phosphor-icons/vue'

defineProps<{
  title?: string
  description?: string
  /** hide the icon for dense table cells */
  compact?: boolean
}>()
</script>

<template>
  <div class="flex flex-col items-center justify-center px-4 py-12 text-center">
    <div
      v-if="!compact"
      class="grid h-11 w-11 place-items-center rounded-full"
      :style="{ background: 'var(--qd-bg-sunken)', color: 'var(--qd-text-disabled)' }"
    >
      <PhTag :size="20" />
    </div>
    <p class="mt-3 text-[14px] font-medium" :style="{ color: 'var(--qd-text-secondary)' }">
      {{ title || '暂无数据' }}
    </p>
    <p v-if="description" class="mt-1 max-w-[360px] text-[12px]" :style="{ color: 'var(--qd-text-tertiary)' }">
      {{ description }}
    </p>
    <div class="mt-4">
      <slot />
    </div>
  </div>
</template>
