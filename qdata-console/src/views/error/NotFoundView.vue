<script setup lang="ts">
import { useRouter } from 'vue-router'
import { NButton } from 'naive-ui'
import { PhMagnifyingGlass, PhArrowLeft } from '@phosphor-icons/vue'
const router = useRouter()
</script>

<template>
  <div class="grid min-h-screen place-items-center" :style="{ background: 'var(--qd-bg-page)' }">
    <div class="text-center">
      <PhMagnifyingGlass :size="44" :style="{ color: 'var(--qd-text-disabled)' }" class="mx-auto" />
      <h1 class="mt-4 text-[20px] font-semibold" :style="{ color: 'var(--qd-text-primary)' }">页面不存在</h1>
      <p class="mt-2 text-[13px]" :style="{ color: 'var(--qd-text-tertiary)' }">
        该地址未在菜单中注册，或对应的页面尚未重设计。
      </p>
      <NButton class="mt-6" secondary @click="router.replace('/')">
        <template #icon><PhArrowLeft :size="16" /></template>
        返回首页
      </NButton>
    </div>
  </div>
</template>
