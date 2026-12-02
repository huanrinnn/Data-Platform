<script setup lang="ts">
import { computed, h, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NBreadcrumb, NBreadcrumbItem, NButton, NDropdown, NSelect, NTooltip, useMessage, useDialog } from 'naive-ui'
import { PhList, PhMoon, PhSun, PhCaretDown, PhUserCircle, PhSignOut, PhFolderSimple } from '@phosphor-icons/vue'
import { useAuthStore } from '@/stores/auth'
import { usePermissionStore } from '@/stores/permission'
import { useProjectStore } from '@/stores/project'
import { useUiStore } from '@/stores/ui'
import { resetDynamicRoutes } from '@/router'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const permission = usePermissionStore()
const project = useProjectStore()
const ui = useUiStore()
const dialog = useDialog()
const message = useMessage()

/**
 * 项目上下文切换器。
 * 数据研发（dpp）的列表接口都按 projectCode 过滤，没有上下文就查不到数据，
 * 所以把它放在顶栏、全局可见（与旧壳 Navbar 的做法一致）。
 */
const projectOptions = computed(() =>
  project.list.map((item) => ({ label: item.name || String(item.id), value: item.id })),
)

function onProjectChange(id: number) {
  if (id === project.currentId) return
  project.select(id)
  message.success(`已切换到项目「${project.current?.name || id}」`)
  // 各页面 watch 项目 store 自行重新取数，不改 URL（避免污染可分享链接）
}

/** Breadcrumb derives from the backend menu tree, not from route nesting. */
const trail = computed(() => permission.findTrail(route.path))
const crumbs = computed(() =>
  trail.value.length
    ? trail.value.map((node) => node.title)
    : [(route.meta.title as string) || '首页'],
)

const userMenuOpen = ref(false)

const userOptions = [
  { label: '个人中心', key: 'profile', icon: () => h(PhUserCircle, { size: 16 }) },
  { type: 'divider', key: 'd1' },
  { label: '退出登录', key: 'logout', icon: () => h(PhSignOut, { size: 16 }) },
]

function onUserSelect(key: string) {
  userMenuOpen.value = false
  if (key === 'profile') {
    router.push('/profile')
    return
  }
  if (key === 'logout') {
    dialog.warning({
      title: '退出登录',
      content: '确认退出当前账号？',
      positiveText: '退出',
      negativeText: '取消',
      onPositiveClick: async () => {
        await auth.logout()
        permission.reset()
        resetDynamicRoutes()
      },
    })
  }
}
</script>

<template>
  <header
    class="flex shrink-0 items-center gap-2 border-b px-4"
    :style="{
      height: 'var(--qd-topbar-h)',
      borderColor: 'var(--qd-border)',
      background: 'var(--qd-bg-card)',
    }"
  >
    <NTooltip placement="bottom">
      <template #trigger>
        <NButton quaternary size="small" :aria-label="ui.sidebarCollapsed ? '展开侧边栏' : '收起侧边栏'" @click="ui.toggleSidebar()">
          <template #icon><PhList :size="17" /></template>
        </NButton>
      </template>
      {{ ui.sidebarCollapsed ? '展开侧边栏' : '收起侧边栏' }}
    </NTooltip>

    <NBreadcrumb :separator="'/'">
      <NBreadcrumbItem v-for="(item, index) in crumbs" :key="index">
        <span :style="{ color: index === crumbs.length - 1 ? 'var(--qd-text-primary)' : 'var(--qd-text-tertiary)' }">
          {{ item }}
        </span>
      </NBreadcrumbItem>
    </NBreadcrumb>

    <div class="ml-auto flex items-center gap-1">
      <!-- 项目上下文：dpp 列表按 projectCode 过滤，缺它就没数据 -->
      <div
        v-if="project.list.length"
        class="flex items-center gap-1 rounded-md px-1"
        :style="{ background: 'var(--qd-bg-sunken)' }"
        :title="`当前项目：${project.current?.name || ''}（${project.currentCode || '无编码'}）`"
      >
        <PhFolderSimple :size="14" :style="{ color: 'var(--qd-text-tertiary)' }" />
        <NSelect
          :value="project.currentId"
          :options="projectOptions"
          size="small"
          class="w-[170px]"
          :bordered="false"
          :consistent-menu-width="false"
          @update:value="onProjectChange"
        />
      </div>
      <NTooltip v-else-if="project.loaded" placement="bottom">
        <template #trigger>
          <span class="qd-caption px-1">无可用项目</span>
        </template>
        当前账号没有任何项目，数据研发相关页面将查不到数据
      </NTooltip>

      <NTooltip placement="bottom">
        <template #trigger>
          <NButton quaternary size="small" :aria-label="ui.isDark ? '切换到浅色模式' : '切换到深色模式'" @click="ui.toggleDark()">
            <template #icon>
              <PhSun v-if="ui.isDark" :size="17" />
              <PhMoon v-else :size="17" />
            </template>
          </NButton>
        </template>
        {{ ui.isDark ? '浅色模式' : '深色模式' }}
      </NTooltip>

      <NDropdown
        v-model:show="userMenuOpen"
        :options="userOptions"
        placement="bottom-end"
        trigger="click"
        @select="onUserSelect"
      >
        <button
          type="button"
          class="flex items-center gap-2 rounded-md px-2 py-1 text-[13px] transition-colors hover:bg-[var(--qd-bg-hover)]"
        >
          <span
            class="grid h-6 w-6 place-items-center rounded-full text-[11px] font-semibold text-white"
            style="background: var(--qd-brand-600)"
          >
            {{ auth.displayName.slice(0, 1) }}
          </span>
          <span :style="{ color: 'var(--qd-text-secondary)' }">{{ auth.displayName }}</span>
          <PhCaretDown :size="12" :style="{ color: 'var(--qd-text-tertiary)' }" />
        </button>
      </NDropdown>
    </div>
  </header>
</template>
