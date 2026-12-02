<script setup lang="ts">
import { computed, h, reactive } from 'vue'
import { NButton, NModal, NTag, useMessage, type DataTableColumns } from 'naive-ui'
import CrudPage from '@/components/crud/CrudPage.vue'
import StatusTag from '@/components/StatusTag.vue'
import { cleanOperLog, deleteOperLog, listOperLog, type SysOperLog } from '@/api/monitor'
import { formatDateTime } from '@/utils/format'
import type { FilterDef } from '@/components/crud/types'

const message = useMessage()

const businessTypeMap: Record<number, { label: string; tone: 'default' | 'success' | 'warning' | 'error' | 'info' }> = {
  0: { label: '其它', tone: 'default' },
  1: { label: '新增', tone: 'success' },
  2: { label: '修改', tone: 'info' },
  3: { label: '删除', tone: 'error' },
  4: { label: '授权', tone: 'warning' },
  5: { label: '导出', tone: 'default' },
  6: { label: '导入', tone: 'default' },
  7: { label: '强退', tone: 'warning' },
  8: { label: '生成代码', tone: 'default' },
  9: { label: '清空数据', tone: 'error' },
}

const filters: FilterDef[] = [
  { key: 'title', label: '操作模块', type: 'input', width: 170 },
  { key: 'operName', label: '操作人', type: 'input', width: 140 },
  {
    key: 'status',
    label: '状态',
    type: 'select',
    width: 120,
    options: [
      { label: '正常', value: 0 },
      { label: '异常', value: 1 },
    ],
  },
]

const columns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  {
    title: '操作模块',
    key: 'title',
    minWidth: 170,
    render: (row) => h('span', { class: 'font-medium' }, (row.title as string) || '—'),
  },
  {
    title: '业务类型',
    key: 'businessType',
    width: 100,
    render: (row) => {
      const meta = businessTypeMap[Number(row.businessType ?? 0)] || businessTypeMap[0]
      return h(NTag, { size: 'small', bordered: false, type: meta.tone }, { default: () => meta.label })
    },
  },
  {
    title: '操作人',
    key: 'operName',
    width: 120,
    render: (row) => (row.operName as string) || '—',
  },
  {
    title: '操作地址',
    key: 'operIp',
    width: 140,
    render: (row) => h('span', { class: 'qd-mono text-[13px]' }, (row.operIp as string) || '—'),
  },
  {
    title: '状态',
    key: 'status',
    width: 90,
    render: (row) =>
      h(StatusTag, {
        label: Number(row.status) === 1 ? '异常' : '正常',
        tone: Number(row.status) === 1 ? 'error' : 'success',
      }),
  },
  {
    title: '耗时',
    key: 'costTime',
    width: 90,
    render: (row) => h('span', { class: 'qd-num' }, `${Number(row.costTime ?? 0)} ms`),
  },
  {
    title: '操作时间',
    key: 'operTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.operTime as string)),
  },
])

const detail = reactive({ show: false, data: null as SysOperLog | null })

function openDetail(row: Record<string, unknown>) {
  detail.data = row as unknown as SysOperLog
  detail.show = true
}

async function remove(row: Record<string, unknown>) {
  await deleteOperLog(row.operId as number)
}

async function onClean() {
  await cleanOperLog()
  message.success('已清空全部操作日志')
}

function prettyJson(text?: string): string {
  if (!text) return '—'
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}
</script>

<template>
  <div>
    <CrudPage
      title="操作日志"
      description="记录所有写操作与导出行为，用于追溯「谁在什么时候改了什么」。数据会持续增长，建议定期清理。"
      :filters="filters"
      :columns="columns"
      :fetcher="(q) => listOperLog(q as Parameters<typeof listOperLog>[0])"
      :row-key="(row) => row.operId as number"
      :perms="{ remove: 'monitor:operlog:remove' }"
      :remove="remove"
      id-key="operId"
      :scroll-x="1080"
    >
      <template #toolbar>
        <NButton v-permi="'monitor:operlog:remove'" secondary type="error" @click="onClean">清空日志</NButton>
      </template>
      <template #row-extra="{ row }">
        <NButton size="tiny" quaternary @click="openDetail(row as Record<string, unknown>)">详情</NButton>
      </template>
    </CrudPage>

    <NModal v-model:show="detail.show" preset="card" class="w-[720px]" :bordered="false" title="操作详情">
      <div class="grid grid-cols-2 gap-x-6 gap-y-3 text-[13px]">
        <div>
          <div class="qd-caption">操作模块</div>
          <div>{{ detail.data?.title || '—' }}</div>
        </div>
        <div>
          <div class="qd-caption">操作人</div>
          <div>{{ detail.data?.operName || '—' }}</div>
        </div>
        <div class="col-span-2">
          <div class="qd-caption">请求</div>
          <div class="qd-mono break-all">
            {{ detail.data?.requestMethod || '—' }} {{ detail.data?.operUrl || '—' }}
          </div>
        </div>
        <div class="col-span-2">
          <div class="qd-caption">方法</div>
          <div class="qd-mono break-all text-[12px]">{{ detail.data?.method || '—' }}</div>
        </div>
        <div class="col-span-2">
          <div class="qd-caption">请求参数</div>
          <pre
            class="qd-mono mt-1 max-h-[160px] overflow-auto rounded-md p-2 text-[12px] leading-relaxed"
            :style="{ background: 'var(--qd-bg-sunken)' }"
            >{{ prettyJson(detail.data?.operParam) }}</pre
          >
        </div>
        <div v-if="detail.data?.errorMsg" class="col-span-2">
          <div class="qd-caption">异常信息</div>
          <pre
            class="qd-mono mt-1 max-h-[140px] overflow-auto rounded-md p-2 text-[12px]"
            :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
            >{{ detail.data?.errorMsg }}</pre
          >
        </div>
      </div>
    </NModal>
  </div>
</template>
