<script setup lang="ts">
import { computed, h } from 'vue'
import { NButton, useMessage, type DataTableColumns } from 'naive-ui'
import CrudPage from '@/components/crud/CrudPage.vue'
import StatusTag from '@/components/StatusTag.vue'
import { useAuthStore } from '@/stores/auth'
import { cleanLoginLog, deleteLoginLog, listLoginLog, unlockAccount } from '@/api/monitor'
import { formatDateTime } from '@/utils/format'
import type { FilterDef } from '@/components/crud/types'

const message = useMessage()
const auth = useAuthStore()

const filters: FilterDef[] = [
  { key: 'userName', label: '登录账号', type: 'input', width: 160 },
  { key: 'ipaddr', label: '登录 IP', type: 'input', width: 160 },
  {
    key: 'status',
    label: '状态',
    type: 'select',
    width: 120,
    options: [
      { label: '成功', value: '0' },
      { label: '失败', value: '1' },
    ],
  },
]

const columns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  {
    title: '登录账号',
    key: 'userName',
    width: 150,
    render: (row) => h('span', { class: 'qd-mono font-medium' }, (row.userName as string) || '—'),
  },
  {
    title: '登录 IP',
    key: 'ipaddr',
    width: 140,
    render: (row) => h('span', { class: 'qd-mono text-[13px]' }, (row.ipaddr as string) || '—'),
  },
  {
    title: '登录地点',
    key: 'loginLocation',
    minWidth: 140,
    render: (row) => (row.loginLocation as string) || '—',
  },
  {
    title: '浏览器',
    key: 'browser',
    width: 130,
    render: (row) => (row.browser as string) || '—',
  },
  {
    title: '操作系统',
    key: 'os',
    width: 130,
    render: (row) => (row.os as string) || '—',
  },
  {
    title: '状态',
    key: 'status',
    width: 90,
    render: (row) =>
      h(StatusTag, {
        label: row.status === '1' ? '失败' : '成功',
        tone: row.status === '1' ? 'error' : 'success',
      }),
  },
  {
    title: '提示信息',
    key: 'msg',
    minWidth: 160,
    ellipsis: { tooltip: true },
    render: (row) => (row.msg as string) || '—',
  },
  {
    title: '登录时间',
    key: 'loginTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.loginTime as string)),
  },
])

async function remove(row: Record<string, unknown>) {
  await deleteLoginLog(row.infoId as number)
}

async function onClean() {
  await cleanLoginLog()
  message.success('已清空全部登录日志')
}

async function onUnlock(row: Record<string, unknown>) {
  await unlockAccount(String(row.userName || ''))
  message.success(`已解锁账号 ${row.userName}，密码错误计数已清零`)
}
</script>

<template>
  <CrudPage
    title="登录日志"
    description="记录登录成功与失败。失败次数触发账号锁定后，可在本页对指定账号解锁。"
    :filters="filters"
    :columns="columns"
    :fetcher="(q) => listLoginLog(q as Parameters<typeof listLoginLog>[0])"
    :row-key="(row) => row.infoId as number"
    :perms="{ remove: 'monitor:logininfor:remove' }"
    :remove="remove"
    id-key="infoId"
    :scroll-x="1200"
  >
    <template #toolbar>
      <NButton v-permi="'monitor:logininfor:remove'" secondary type="error" @click="onClean">清空日志</NButton>
    </template>
    <template #row-extra="{ row }">
      <NButton
        v-if="row.status === '1' && auth.hasPermi('monitor:logininfor:unlock')"
        size="tiny"
        quaternary
        type="warning"
        @click="onUnlock(row as Record<string, unknown>)"
      >
        解锁
      </NButton>
    </template>
  </CrudPage>
</template>
