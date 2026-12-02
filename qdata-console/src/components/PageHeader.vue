<script setup lang="ts">
defineProps<{
  title: string
  description?: string
  /** right-aligned action strip */
  count?: number
}>()
</script>

<template>
  <div class="flex flex-wrap items-start justify-between gap-3">
    <div class="min-w-0">
      <div class="flex items-center gap-2">
        <h1 class="qd-title-lg m-0 truncate" :style="{ color: 'var(--qd-text-primary)' }">{{ title }}</h1>
        <span
          v-if="count !== undefined"
          class="qd-num rounded-full px-2 py-0.5 text-[11px] font-medium"
          :style="{ background: 'var(--qd-bg-sunken)', color: 'var(--qd-text-tertiary)' }"
        >
          {{ count }}
        </span>
      </div>
      <p v-if="description" class="mt-1 text-[13px]" :style="{ color: 'var(--qd-text-tertiary)' }">
        {{ description }}
      </p>
    </div>
    <div class="flex shrink-0 items-center gap-2">
      <slot name="actions" />
    </div>
  </div>
</template>
