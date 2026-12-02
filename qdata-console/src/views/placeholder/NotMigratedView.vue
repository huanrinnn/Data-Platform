<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NButton, NTag } from 'naive-ui'
import { PhHourglassMedium, PhArrowLeft } from '@phosphor-icons/vue'
import { usePermissionStore } from '@/stores/permission'

/**
 * Honest placeholder for pages that still live in the legacy shell.
 * It names the exact legacy component path so the remaining migration work is
 * auditable from the running UI, and never fakes functionality.
 */
const route = useRoute()
const router = useRouter()
const permission = usePermissionStore()

const legacyComponent = computed(() => (route.meta.legacyComponent as string) || '未知')
const title = computed(() => (route.meta.title as string) || '未命名页面')
const trail = computed(() => permission.findTrail(route.path))
</script>

<template>
  <div class="qd-page">
    <div class="qd-card flex flex-col items-start gap-5 p-8">
      <div class="flex items-center gap-3">
        <div
          class="grid h-10 w-10 place-items-center rounded-lg"
          :style="{ background: 'var(--qd-warning-bg)', color: 'var(--qd-warning)' }"
        >
          <PhHourglassMedium :size="21" />
        </div>
        <div>
          <h2 class="qd-title-lg" :style="{ color: 'var(--qd-text-primary)' }">{{ title }}</h2>
          <p class="text-[13px]" :style="{ color: 'var(--qd-text-tertiary)' }">
            此页面尚未按新交互方案重设计
          </p>
        </div>
      </div>

      <div class="qd-divider w-full" />

      <dl class="grid w-full grid-cols-1 gap-3 text-[13px] sm:grid-cols-2">
        <div>
          <dt class="qd-caption">路由地址</dt>
          <dd class="qd-mono mt-0.5" :style="{ color: 'var(--qd-text-secondary)' }">{{ route.path }}</dd>
        </div>
        <div>
          <dt class="qd-caption">后端菜单组件路径</dt>
          <dd class="qd-mono mt-0.5 break-all" :style="{ color: 'var(--qd-text-secondary)' }">
            {{ legacyComponent }}
          </dd>
        </div>
        <div v-if="trail.length > 1" class="sm:col-span-2">
          <dt class="qd-caption">菜单位置</dt>
          <dd class="mt-0.5" :style="{ color: 'var(--qd-text-secondary)' }">
            {{ trail.map((n) => n.title).join(' / ') }}
          </dd>
        </div>
      </dl>

      <div
        class="w-full rounded-md px-3 py-2.5 text-[12px] leading-relaxed"
        :style="{ background: 'var(--qd-bg-sunken)', color: 'var(--qd-text-tertiary)' }"
      >
        迁移方式：在
        <code class="qd-mono">src/router/view-registry.ts</code>
        中把该组件路径指向新的视图组件即可，无需改动后端菜单或权限配置。
      </div>

      <div class="flex items-center gap-2">
        <NTag size="small" :bordered="false">后端接口已就绪</NTag>
        <NTag size="small" :bordered="false">等待前端重设计</NTag>
      </div>

      <NButton secondary @click="router.back()">
        <template #icon><PhArrowLeft :size="16" /></template>
        返回上一页
      </NButton>
    </div>
  </div>
</template>
