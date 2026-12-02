<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { NButton, NProgress } from 'naive-ui'
import { PhArrowRight, PhCheckCircle } from '@phosphor-icons/vue'
import { useAuthStore } from '@/stores/auth'
import { usePermissionStore } from '@/stores/permission'
import { resolveIcon } from '@/utils/icon'

const router = useRouter()
const auth = useAuthStore()
const permission = usePermissionStore()

/** Top-level modules the current account can actually open. */
const modules = computed(() => permission.navTree.filter((node) => !node.hidden))

const firstLeafPath = (children: typeof modules.value): string => {
  for (const child of children) {
    if (child.path && !child.children.length) return child.path
    if (child.children.length) {
      const nested = firstLeafPath(child.children)
      if (nested) return nested
    }
  }
  return ''
}

const progressPercent = computed(() =>
  permission.totalPages ? Math.round((permission.migratedPages / permission.totalPages) * 100) : 0,
)

/**
 * Real menu paths are backend-defined (`/sys/user`, not `/system/user`), so never
 * hard-code them: look the page up by its backend component string.
 */
function pathOfComponent(component: string): string {
  let found = ''
  const walk = (nodes: typeof permission.navTree) => {
    for (const node of nodes) {
      if (found) return
      if (node.component === component && !node.children.length) {
        found = node.path
        return
      }
      if (node.children.length) walk(node.children)
    }
  }
  walk(permission.navTree)
  return found
}

const userPagePath = computed(() => pathOfComponent('sys/system/user/index'))

const hour = new Date().getHours()
const greeting = hour < 6 ? '凌晨好' : hour < 12 ? '上午好' : hour < 18 ? '下午好' : '晚上好'
</script>

<template>
  <div class="qd-page">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="qd-title-lg m-0" :style="{ color: 'var(--qd-text-primary)' }">
          {{ greeting }}，{{ auth.displayName }}
        </h1>
        <p class="mt-1 text-[13px]" :style="{ color: 'var(--qd-text-tertiary)' }">
          这里是按接口层重新设计的 qData 工作台。左侧菜单由后端
          <code class="qd-mono">/getRouters</code> 驱动，权限与现网一致。
        </p>
      </div>
      <div class="flex items-center gap-2 text-[12px]" :style="{ color: 'var(--qd-text-tertiary)' }">
        <PhCheckCircle :size="15" :style="{ color: 'var(--qd-success)' }" />
        后端已连接，接口契约按
        <code class="qd-mono">AjaxResult / TableDataInfo</code>
        对齐
      </div>
    </div>

    <!-- Redesign progress: transparency instead of pretending everything works -->
    <div class="qd-card p-5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div class="qd-title">界面重设计进度</div>
          <p class="qd-caption mt-0.5">
            已重设计 <span class="qd-num font-semibold" :style="{ color: 'var(--qd-brand-700)' }">{{ permission.migratedPages }}</span>
            / {{ permission.totalPages }} 个菜单页面，其余页面进入后可见明确的迁移提示。
          </p>
        </div>
        <span class="qd-num text-[20px] font-semibold" :style="{ color: 'var(--qd-brand-700)' }">
          {{ progressPercent }}%
        </span>
      </div>
      <NProgress
        class="mt-3"
        type="line"
        :percentage="progressPercent"
        :show-indicator="false"
        :height="6"
        :border-radius="3"
        color="#1E40AF"
      />
    </div>

    <!-- Module shortcuts -->
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <button
        v-for="node in modules"
        :key="node.key"
        type="button"
        class="qd-card group flex items-start gap-3 p-4 text-left transition-shadow hover:shadow-[var(--qd-shadow-raised)]"
        @click="firstLeafPath([node]) && router.push(firstLeafPath([node]))"
      >
        <span
          class="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg"
          :style="{ background: 'var(--qd-brand-50)', color: 'var(--qd-brand-700)' }"
        >
          <component :is="resolveIcon(node.icon)" :size="18" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block text-[14px] font-medium" :style="{ color: 'var(--qd-text-primary)' }">
            {{ node.title }}
          </span>
          <span class="mt-0.5 block truncate text-[12px]" :style="{ color: 'var(--qd-text-tertiary)' }">
            {{ node.children.length ? `${node.children.length} 个页面` : '点击进入' }}
          </span>
        </span>
        <PhArrowRight
          :size="15"
          class="mt-1 shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
          :style="{ color: 'var(--qd-brand-700)' }"
        />
      </button>
    </div>

    <div class="qd-card p-5">
      <div class="qd-title">接入说明</div>
      <ul class="mt-2 space-y-1.5 text-[13px]" :style="{ color: 'var(--qd-text-secondary)' }">
        <li>· 所有请求走 <code class="qd-mono">/api</code> 前缀，Vite 代理转发到 <code class="qd-mono">localhost:8080</code>。</li>
        <li>· 401 会清理本地会话并回到登录页；按钮级权限由 <code class="qd-mono">v-permi</code> 控制。</li>
        <li>· 新增页面只需在 <code class="qd-mono">src/router/view-registry.ts</code> 增加一行映射。</li>
      </ul>
      <NButton v-if="userPagePath" class="mt-4" secondary size="small" @click="router.push(userPagePath)">
        先看用户管理
        <template #icon><PhArrowRight :size="15" /></template>
      </NButton>
    </div>
  </div>
</template>
