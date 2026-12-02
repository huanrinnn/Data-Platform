<script setup lang="ts">
import { useRouter } from 'vue-router'
import { NButton } from 'naive-ui'
import { PhProhibit, PhArrowLeft } from '@phosphor-icons/vue'
const router = useRouter()
</script>

<template>
  <div class="grid min-h-screen place-items-center" :style="{ background: 'var(--qd-bg-page)' }">
    <div class="text-center">
      <PhProhibit :size="44" :style="{ color: 'var(--qd-text-disabled)' }" class="mx-auto" />
      <h1 class="mt-4 text-[20px] font-semibold" :style="{ color: 'var(--qd-text-primary)' }">无访问权限</h1>
      <p class="mt-2 text-[13px]" :style="{ color: 'var(--qd-text-tertiary)' }">
        当前账号没有该页面的权限，请联系管理员分配角色。
      </p>
      <NButton class="mt-6" secondary @click="router.replace('/')">
        <template #icon><PhArrowLeft :size="16" /></template>
        返回首页
      </NButton>
    </div>
  </div>
</template>
