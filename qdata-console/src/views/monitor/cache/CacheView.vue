<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { NButton, NCard, NProgress, NStatistic, NTag, useDialog, useMessage } from 'naive-ui'
import { PhArrowsClockwise, PhTrash, PhDatabase } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import { clearCacheAll, getCacheOverview, type CacheOverview } from '@/api/monitor'

const message = useMessage()
const dialog = useDialog()

const data = ref<CacheOverview | null>(null)
const loading = ref(false)
const errorText = ref('')

async function load() {
  loading.value = true
  errorText.value = ''
  try {
    const res = await getCacheOverview()
    data.value = res.data || null
  } catch (error) {
    errorText.value = (error as Error)?.message || '加载失败'
  } finally {
    loading.value = false
  }
}

/** `info` is the raw Redis INFO properties map. */
const info = computed<Record<string, string>>(() => data.value?.info || {})

const metrics = computed(() => [
  { label: 'Redis 版本', value: info.value.redis_version || '—' },
  { label: '运行天数', value: info.value.uptime_in_days ? `${info.value.uptime_in_days} 天` : '—' },
  { label: '客户端连接', value: info.value.connected_clients || '—' },
  { label: '内存占用', value: info.value.used_memory_human || '—' },
  { label: 'Key 总数', value: String(data.value?.dbSize ?? '—') },
  { label: '命中率', value: hitRate.value },
])

const hitRate = computed(() => {
  const hits = Number(info.value.keyspace_hits ?? NaN)
  const misses = Number(info.value.keyspace_misses ?? NaN)
  if (!Number.isFinite(hits) || !Number.isFinite(misses) || hits + misses === 0) return '—'
  return `${Math.round((hits / (hits + misses)) * 100)}%`
})

/** commandStats values are call counts as strings. */
const commands = computed(() => {
  const list = data.value?.commandStats || []
  const max = Math.max(...list.map((item) => Number(item.value) || 0), 1)
  return list
    .map((item) => ({
      name: item.name,
      count: Number(item.value) || 0,
      percent: Math.round(((Number(item.value) || 0) / max) * 100),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12)
})

function onClearAll() {
  dialog.error({
    title: '清空全部缓存',
    content:
      '该操作会删除 Redis 中所有 key（后端执行 keys("*") 后逐个删除），包括登录会话、字典与参数缓存，所有用户将被强制下线。',
    positiveText: '确认清空',
    negativeText: '取消',
    onPositiveClick: async () => {
      await clearCacheAll()
      message.success('缓存已清空，请重新登录后继续操作')
      load()
    },
  })
}

onMounted(load)
</script>

<template>
  <div class="qd-page">
    <PageHeader title="缓存监控" description="Redis 运行概况与命令调用分布。所有数字直接来自 Redis INFO，不做缓存。">
      <template #actions>
        <NButton secondary :loading="loading" @click="load">
          <template #icon><PhArrowsClockwise :size="16" /></template>
          刷新
        </NButton>
        <NButton v-permi="'monitor:cache:list'" type="error" secondary @click="onClearAll">
          <template #icon><PhTrash :size="16" /></template>
          清空全部
        </NButton>
      </template>
    </PageHeader>

    <div
      v-if="errorText"
      class="rounded-md px-3 py-2 text-[13px]"
      :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
    >
      {{ errorText }}
      <NButton text type="primary" size="tiny" class="ml-2" @click="load">重试</NButton>
    </div>

    <div class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <div v-for="metric in metrics" :key="metric.label" class="qd-card px-4 py-3">
        <div class="qd-caption">{{ metric.label }}</div>
        <div class="qd-num mt-1 truncate text-[17px] font-semibold" :style="{ color: 'var(--qd-text-primary)' }">
          {{ metric.value }}
        </div>
      </div>
    </div>

    <NCard size="small" class="min-h-0 flex-1">
      <template #header>
        <div class="flex items-center gap-2 text-[13px] font-semibold">
          <PhDatabase :size="16" /> 命令调用分布
        </div>
      </template>
      <template #header-extra>
        <NTag size="small" :bordered="false">取调用次数前 12</NTag>
      </template>

      <div v-if="!commands.length">
        <EmptyState compact title="暂无命令统计" description="Redis 尚未记录任何命令调用。" />
      </div>
      <div v-else class="flex flex-col gap-2.5">
        <div v-for="cmd in commands" :key="cmd.name" class="flex items-center gap-3">
          <span class="qd-mono w-[92px] shrink-0 truncate text-[12px]" :style="{ color: 'var(--qd-text-secondary)' }">
            {{ cmd.name }}
          </span>
          <NProgress
            type="line"
            :percentage="cmd.percent"
            :show-indicator="false"
            :height="8"
            color="#1E40AF"
            class="flex-1"
          />
          <span class="qd-num w-[80px] shrink-0 text-right text-[12px]" :style="{ color: 'var(--qd-text-tertiary)' }">
            {{ cmd.count.toLocaleString() }}
          </span>
        </div>
      </div>
    </NCard>
  </div>
</template>
