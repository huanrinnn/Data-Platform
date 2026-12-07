<script setup lang="ts">
import AppSidebar from './components/AppSidebar.vue'
import AppTopbar from './components/AppTopbar.vue'
</script>

<template>
  <!--
    外框高度必须确定：这里写 h-full 依赖 html/body/#app 的百分比链，
    实测没有生效（行高退化成 auto），于是侧边栏 aside 的 100% 也只能是内容高度，
    视觉上就会出现"侧边栏到一半就断了"的分层。直接用 100vh 算死。
  -->
  <div
    class="flex w-full overflow-hidden"
    :style="{ height: '100vh', background: 'var(--qd-bg-page)' }"
  >
    <AppSidebar />
    <div class="flex min-w-0 flex-1 flex-col">
      <AppTopbar />
      <main class="min-h-0 flex-1 overflow-auto">
        <RouterView v-slot="{ Component, route }">
          <component :is="Component" :key="route.path" />
        </RouterView>
      </main>
    </div>
  </div>
</template>
