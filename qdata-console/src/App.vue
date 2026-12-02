<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { NConfigProvider, NDialogProvider, NMessageProvider, NNotificationProvider, zhCN, dateZhCN, darkTheme } from 'naive-ui'
import { themeOverrides } from '@/theme'
import { useUiStore } from '@/stores/ui'
import AppBootstrap from '@/components/AppBootstrap.vue'

const ui = useUiStore()
ui.init()

const activeTheme = computed(() => (ui.isDark ? darkTheme : null))
</script>

<template>
  <NConfigProvider
    :theme="activeTheme"
    :theme-overrides="themeOverrides"
    :locale="zhCN"
    :date-locale="dateZhCN"
  >
    <NDialogProvider>
      <NNotificationProvider :max="3">
        <NMessageProvider :max="4" placement="top">
          <AppBootstrap />
        </NMessageProvider>
      </NNotificationProvider>
    </NDialogProvider>
  </NConfigProvider>
</template>
