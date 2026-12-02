<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { NButton, NCard, NPopconfirm, NScrollbar, NSpin, NTag, useMessage } from 'naive-ui'
import { PhArrowsClockwise, PhKey, PhTrash } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import {
  clearCacheKey,
  clearCacheName,
  getCacheValue,
  listCacheKeys,
  listCacheNames,
  type SysCache,
} from '@/api/monitor'

const message = useMessage()

const names = ref<SysCache[]>([])
const keys = ref<string[]>([])
const currentName = ref('')
const currentNameRemark = computed(
  () => names.value.find((item) => item.cacheName === currentName.value)?.remark || '',
)
const currentKey = ref('')
const value = ref('')
const loadingNames = ref(false)
const loadingKeys = ref(false)
const loadingValue = ref(false)
const errorText = ref('')

async function loadNames() {
  loadingNames.value = true
  errorText.value = ''
  try {
    const res = await listCacheNames()
    names.value = res.data || []
  } catch (error) {
    errorText.value = (error as Error)?.message || '加载缓存分类失败'
  } finally {
    loadingNames.value = false
  }
}

async function selectName(name: string) {
  currentName.value = name
  currentKey.value = ''
  value.value = ''
  keys.value = []
  loadingKeys.value = true
  try {
    const res = await listCacheKeys(name)
    keys.value = res.data || []
  } catch {
    keys.value = []
  } finally {
    loadingKeys.value = false
  }
}

async function selectKey(key: string) {
  currentKey.value = key
  loadingValue.value = true
  value.value = ''
  try {
    // cacheKey must be the FULL key (exactly what getKeys returned)
    const res = await getCacheValue(currentName.value, key)
    value.value = res.data?.cacheValue ?? ''
  } finally {
    loadingValue.value = false
  }
}

async function removeKey() {
  if (!currentKey.value) return
  await clearCacheKey(currentKey.value)
  message.success('已删除该 key')
  value.value = ''
  selectName(currentName.value)
}

async function removeName() {
  if (!currentName.value) return
  await clearCacheName(currentName.value)
  message.success('已清空该分类')
  keys.value = []
  currentKey.value = ''
  value.value = ''
  selectName(currentName.value)
}

onMounted(loadNames)
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="缓存列表"
      description="按缓存分类逐层下钻到单个 key。删除 key 只会影响该项缓存，系统会按需重建。"
    >
      <template #actions>
        <NButton secondary :loading="loadingNames" @click="loadNames">
          <template #icon><PhArrowsClockwise :size="16" /></template>
          刷新分类
        </NButton>
      </template>
    </PageHeader>

    <div
      v-if="errorText"
      class="rounded-md px-3 py-2 text-[13px]"
      :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
    >
      {{ errorText }}
    </div>

    <div class="flex min-h-0 flex-1 gap-3">
      <!-- Level 1: categories -->
      <NCard size="small" class="w-[240px] shrink-0">
        <template #header><span class="text-[13px] font-semibold">缓存分类</span></template>
        <NSpin :show="loadingNames">
          <NScrollbar style="max-height: 520px">
            <button
              v-for="item in names"
              :key="item.cacheName"
              type="button"
              class="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-[13px] transition-colors"
              :style="{
                background: currentName === item.cacheName ? 'var(--qd-brand-50)' : 'transparent',
                color: currentName === item.cacheName ? 'var(--qd-brand-700)' : 'var(--qd-text-secondary)',
              }"
              @click="selectName(item.cacheName || '')"
            >
              <span class="truncate">{{ item.remark || item.cacheName }}</span>
              <PhKey :size="14" class="shrink-0 opacity-60" />
            </button>
          </NScrollbar>
          <EmptyState v-if="!loadingNames && !names.length" compact title="没有缓存分类" />
        </NSpin>
      </NCard>

      <!-- Level 2: keys -->
      <NCard size="small" class="w-[320px] shrink-0">
        <template #header>
          <div class="flex items-center justify-between gap-2">
            <span class="truncate text-[13px] font-semibold">
              {{ currentName ? currentNameRemark || currentName : '选择左侧分类' }}
            </span>
            <NPopconfirm
              v-if="currentName && keys.length"
              @positive-click="removeName"
              positive-text="清空"
              negative-text="取消"
            >
              <template #trigger>
                <NButton size="tiny" quaternary type="error" aria-label="清空该分类">
                  <template #icon><PhTrash :size="14" /></template>
                </NButton>
              </template>
              清空「{{ currentNameRemark || currentName }}」下的全部 key？
            </NPopconfirm>
          </div>
        </template>
        <NSpin :show="loadingKeys">
          <NScrollbar style="max-height: 520px">
            <button
              v-for="key in keys"
              :key="key"
              type="button"
              class="block w-full truncate rounded-md px-2 py-1.5 text-left text-[12px] transition-colors"
              :style="{
                background: currentKey === key ? 'var(--qd-bg-sunken)' : 'transparent',
                color: currentKey === key ? 'var(--qd-text-primary)' : 'var(--qd-text-tertiary)',
              }"
              :title="key"
              @click="selectKey(key)"
            >
              {{ key }}
            </button>
          </NScrollbar>
          <EmptyState
            v-if="!loadingKeys && currentName && !keys.length"
            compact
            title="该分类下没有 key"
            description="缓存会在业务真正使用时写入。"
          />
          <EmptyState v-if="!currentName" compact title="尚未选择分类" />
        </NSpin>
      </NCard>

      <!-- Level 3: value -->
      <NCard size="small" class="min-w-0 flex-1">
        <template #header>
          <div class="flex items-center justify-between gap-2">
            <span class="truncate text-[13px] font-semibold">键值内容</span>
            <NPopconfirm
              v-if="currentKey"
              @positive-click="removeKey"
              positive-text="删除"
              negative-text="取消"
            >
              <template #trigger>
                <NButton size="tiny" quaternary type="error">删除此 key</NButton>
              </template>
              确认删除该 key？相关用户/配置的缓存会被重建。
            </NPopconfirm>
          </div>
        </template>

        <div v-if="!currentKey">
          <EmptyState title="选择一个 key 查看内容" description="只会读取，不会修改 Redis 中的值。" />
        </div>
        <NSpin v-else :show="loadingValue">
          <div class="mb-2 flex items-center gap-2">
            <NTag size="small" :bordered="false" class="qd-mono">{{ currentKey }}</NTag>
          </div>
          <pre
            class="qd-mono max-h-[440px] overflow-auto whitespace-pre-wrap break-all rounded-md p-3 text-[12px] leading-relaxed"
            :style="{ background: 'var(--qd-bg-sunken)', color: 'var(--qd-text-secondary)' }"
            >{{ value || '（空值）' }}</pre
          >
        </NSpin>
      </NCard>
    </div>
  </div>
</template>
