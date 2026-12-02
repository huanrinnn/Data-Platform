<script setup lang="ts">
import { computed, h, type Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NMenu, NScrollbar, type MenuOption } from 'naive-ui'
import { usePermissionStore, type NavNode } from '@/stores/permission'
import { useUiStore } from '@/stores/ui'
import { resolveIcon } from '@/utils/icon'

const route = useRoute()
const router = useRouter()
const permission = usePermissionStore()
const ui = useUiStore()

function toOptions(nodes: NavNode[]): MenuOption[] {
  return nodes
    .filter((node) => !node.hidden)
    .map((node) => {
      const icon = resolveIcon(node.icon) as Component
      // 重点页加一个轻量标记，帮助用户在冗长菜单里定位主入口
      const label = node.featured
        ? () =>
            h('span', { class: 'flex items-center gap-1.5' }, [
              h('span', null, node.title),
              h('span', {
                class: 'rounded px-1 text-[10px] font-medium',
                style: 'background: var(--qd-brand-50); color: var(--qd-brand-700)',
              }, '核心'),
            ])
        : node.title
      const base: MenuOption = {
        key: node.path,
        label,
        icon: () => h(icon, { size: 17 }),
      }
      if (node.children.length) {
        base.children = toOptions(node.children)
      }
      return base
    })
}

const options = computed(() => toOptions(permission.navTree))
const activeKey = computed(() => route.path)

function handleSelect(key: string) {
  if (key !== route.path) router.push(key)
}
</script>

<template>
  <aside
    class="flex h-full flex-col border-r transition-[width] duration-200 ease-standard"
    :style="{
      width: ui.sidebarCollapsed ? 'var(--qd-sidebar-w-collapsed)' : 'var(--qd-sidebar-w)',
      borderColor: 'var(--qd-border)',
      background: 'var(--qd-bg-card)',
    }"
  >
    <!-- Brand -->
    <div class="flex h-[52px] shrink-0 items-center gap-2 px-3">
      <div
        class="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[13px] font-bold text-white"
        style="background: var(--qd-brand-700)"
      >
        q
      </div>
      <div v-if="!ui.sidebarCollapsed" class="min-w-0">
        <div class="truncate text-[14px] font-semibold" style="color: var(--qd-text-primary)">
          qData Console
        </div>
        <div class="truncate text-[11px]" style="color: var(--qd-text-tertiary)">
          数据中台 · 新建前端
        </div>
      </div>
    </div>

    <div class="qd-divider mx-3 shrink-0" />

    <!-- Navigation tree: driven by the backend menu table -->
    <NScrollbar class="flex-1 py-2">
      <NMenu
        :options="options"
        :value="activeKey"
        :collapsed="ui.sidebarCollapsed"
        :collapsed-width="60"
        :collapsed-icon-size="18"
        :indent="16"
        :root-indent="14"
        accordion
        @update:value="handleSelect"
      />
      <div
        v-if="!permission.navTree.length"
        class="px-4 py-6 text-[12px]"
        style="color: var(--qd-text-tertiary)"
      >
        暂无可见菜单
      </div>
    </NScrollbar>

    <!-- Migration progress: keeps remaining work visible instead of hiding it -->
    <div
      v-if="!ui.sidebarCollapsed && permission.totalPages"
      class="shrink-0 border-t px-3 py-2 text-[11px]"
      :style="{ borderColor: 'var(--qd-border)', color: 'var(--qd-text-tertiary)' }"
    >
      已重设计
      <span class="qd-num font-semibold" style="color: var(--qd-brand-700)">
        {{ permission.migratedPages }}
      </span>
      / {{ permission.totalPages }} 个页面
    </div>
  </aside>
</template>
