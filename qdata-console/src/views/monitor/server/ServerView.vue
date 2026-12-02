<script setup lang="ts">
import { computed, h, onBeforeUnmount, onMounted, ref } from 'vue'
import { NButton, NCard, NDataTable, NProgress, NSwitch, NTag, type DataTableColumns } from 'naive-ui'
import { PhArrowsClockwise, PhDesktop, PhCpu, PhMemory, PhCoffee, PhHardDrives } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import { getServerInfo, type ServerFile, type ServerInfo } from '@/api/monitor'
import { formatDateTime } from '@/utils/format'

const info = ref<ServerInfo | null>(null)
const loading = ref(false)
const errorText = ref('')
const autoRefresh = ref(false)
const lastLoaded = ref<string>('')
let timer: ReturnType<typeof setInterval> | null = null

async function load() {
  loading.value = true
  errorText.value = ''
  try {
    const res = await getServerInfo()
    info.value = res.data || null
    lastLoaded.value = new Date().toLocaleTimeString('zh-CN')
  } catch (error) {
    errorText.value = (error as Error)?.message || '加载失败'
  } finally {
    loading.value = false
  }
}

function toggleAuto(value: boolean) {
  autoRefresh.value = value
  if (timer) {
    clearInterval(timer)
    timer = null
  }
  if (value) timer = setInterval(load, 30_000)
}

/** Server payload uses raw byte counts; render GB with 1 decimal. */
function gb(value?: number | string): string {
  const num = Number(value)
  if (!Number.isFinite(num)) return '—'
  return `${(num / 1024 / 1024 / 1024).toFixed(1)} GB`
}

function percent(value?: number): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return 0
  return Math.max(0, Math.min(100, Math.round(num)))
}

const memUsage = computed(() => percent(info.value?.mem?.usage))
const jvmTotal = computed(() => Number(info.value?.jvm?.total ?? 0))
const jvmUsed = computed(() => Number(info.value?.jvm?.used ?? 0))
const jvmUsage = computed(() =>
  jvmTotal.value > 0 ? Math.round((jvmUsed.value / jvmTotal.value) * 100) : 0,
)

const diskColumns: DataTableColumns<ServerFile> = [
  { title: '盘符', key: 'dirName', width: 120, render: (row) => row.dirName || '—' },
  { title: '文件系统', key: 'sysTypeName', width: 140, render: (row) => row.sysTypeName || '—' },
  { title: '类型', key: 'typeName', width: 120, render: (row) => row.typeName || '—' },
  { title: '总大小', key: 'total', width: 110, render: (row) => row.total || '—' },
  { title: '可用', key: 'free', width: 110, render: (row) => row.free || '—' },
  { title: '已用', key: 'used', width: 110, render: (row) => row.used || '—' },
  {
    title: '使用率',
    key: 'usage',
    width: 160,
    render: (row) => {
      const value = percent(row.usage)
      return hUsage(value)
    },
  },
]

function hUsage(value: number) {
  return h('div', { class: 'flex items-center gap-2' }, [
    h(NProgress, {
      type: 'line',
      percentage: value,
      showIndicator: false,
      height: 6,
      color: value > 85 ? '#DC2626' : value > 70 ? '#D97706' : '#1E40AF',
      style: 'width: 90px',
    }),
    h('span', { class: 'qd-num text-[12px]' }, `${value}%`),
  ])
}

onMounted(load)
onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
})
</script>

<template>
  <div class="qd-page">
    <PageHeader title="服务监控" description="后端服务器与 JVM 的实时资源占用；页面数据来自一次快照，可开启 30 秒自动刷新。">
      <template #actions>
        <NTag v-if="lastLoaded" size="small" :bordered="false">更新于 {{ lastLoaded }}</NTag>
        <div class="flex items-center gap-2 text-[12px]" :style="{ color: 'var(--qd-text-secondary)' }">
          自动刷新
          <NSwitch :value="autoRefresh" size="small" @update:value="toggleAuto" />
        </div>
        <NButton secondary :loading="loading" @click="load">
          <template #icon><PhArrowsClockwise :size="16" /></template>
          刷新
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

    <div v-if="info" class="grid grid-cols-1 gap-3 xl:grid-cols-2">
      <NCard size="small">
        <template #header>
          <div class="flex items-center gap-2 text-[13px] font-semibold">
            <PhDesktop :size="16" /> 服务器
          </div>
        </template>
        <dl class="grid grid-cols-2 gap-y-2 text-[13px]">
          <div><dt class="qd-caption">主机名</dt><dd class="qd-mono">{{ info.sys?.computerName || '—' }}</dd></div>
          <div><dt class="qd-caption">IP</dt><dd class="qd-mono">{{ info.sys?.computerIp || '—' }}</dd></div>
          <div><dt class="qd-caption">操作系统</dt><dd>{{ info.sys?.osName || '—' }}</dd></div>
          <div><dt class="qd-caption">架构</dt><dd class="qd-mono">{{ info.sys?.osArch || '—' }}</dd></div>
          <div class="col-span-2"><dt class="qd-caption">项目路径</dt><dd class="qd-mono break-all">{{ info.sys?.userDir || '—' }}</dd></div>
        </dl>
      </NCard>

      <NCard size="small">
        <template #header>
          <div class="flex items-center gap-2 text-[13px] font-semibold">
            <PhCpu :size="16" /> CPU
          </div>
        </template>
        <dl class="grid grid-cols-2 gap-y-2 text-[13px]">
          <div><dt class="qd-caption">核心数</dt><dd class="qd-num">{{ info.cpu?.cpuNum ?? '—' }}</dd></div>
          <div><dt class="qd-caption">用户使用率</dt><dd class="qd-num">{{ percent(info.cpu?.used) }}%</dd></div>
          <div><dt class="qd-caption">系统使用率</dt><dd class="qd-num">{{ percent(info.cpu?.sys) }}%</dd></div>
          <div><dt class="qd-caption">当前空闲率</dt><dd class="qd-num">{{ percent(info.cpu?.free) }}%</dd></div>
        </dl>
      </NCard>

      <NCard size="small">
        <template #header>
          <div class="flex items-center gap-2 text-[13px] font-semibold">
            <PhMemory :size="16" /> 内存
          </div>
        </template>
        <div class="flex flex-col gap-2 text-[13px]">
          <div class="flex justify-between"><span class="qd-caption">总量</span><span class="qd-num">{{ gb(info.mem?.total) }}</span></div>
          <div class="flex justify-between"><span class="qd-caption">已用</span><span class="qd-num">{{ gb(info.mem?.used) }}</span></div>
          <div class="flex justify-between"><span class="qd-caption">剩余</span><span class="qd-num">{{ gb(info.mem?.free) }}</span></div>
          <NProgress type="line" :percentage="memUsage" :height="6" :show-indicator="false" color="#1E40AF" />
        </div>
      </NCard>

      <NCard size="small">
        <template #header>
          <div class="flex items-center gap-2 text-[13px] font-semibold">
            <PhCoffee :size="16" /> JVM
          </div>
        </template>
        <div class="flex flex-col gap-2 text-[13px]">
          <div class="flex justify-between"><span class="qd-caption">总内存</span><span class="qd-num">{{ gb(info.jvm?.total) }}</span></div>
          <div class="flex justify-between"><span class="qd-caption">已用</span><span class="qd-num">{{ gb(info.jvm?.used) }}</span></div>
          <div class="flex justify-between"><span class="qd-caption">版本</span><span class="qd-mono text-[12px]">{{ info.jvm?.version || '—' }}</span></div>
          <div class="flex justify-between"><span class="qd-caption">运行时长</span><span class="qd-num">{{ info.jvm?.runTime || '—' }}</span></div>
          <div class="flex justify-between"><span class="qd-caption">启动时间</span><span class="qd-num">{{ formatDateTime(info.jvm?.startTime) }}</span></div>
          <NProgress type="line" :percentage="jvmUsage" :height="6" :show-indicator="false" color="#059669" />
        </div>
      </NCard>
    </div>

    <NCard size="small">
      <template #header>
        <div class="flex items-center gap-2 text-[13px] font-semibold">
          <PhHardDrives :size="16" /> 磁盘状态
        </div>
      </template>
      <NDataTable
        :columns="diskColumns"
        :data="info?.sysFiles || []"
        :row-key="(row: ServerFile) => row.dirName || ''"
        :scroll-x="900"
        size="small"
      >
        <template #empty>
          <EmptyState compact title="未返回磁盘信息" description="后端 Server.copyTo() 可能未填充 sysFiles。" />
        </template>
      </NDataTable>
    </NCard>
  </div>
</template>
