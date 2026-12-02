<script setup lang="ts">
import { computed, h, ref } from 'vue'
import { NButton, NCard, NDataTable, NInput, NPopconfirm, NTag, useMessage, type DataTableColumns } from 'naive-ui'
import { PhMagnifyingGlass, PhArrowsClockwise, PhSignOut } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import { forceLogout, listOnlineUser, type SysUserOnline } from '@/api/monitor'
import { formatDateTime } from '@/utils/format'

const message = useMessage()

const rows = ref<SysUserOnline[]>([])
const loading = ref(false)
const errorText = ref('')
const filterValues = ref({ userName: '', ipaddr: '' })

/**
 * 后端虽然用 TableDataInfo 包装，但数据来自 Redis 全量扫描后在内存过滤，
 * 没有走 SQL 分页配置，pageNum/pageSize 无效 —— 因此一次性取回、本地分页。
 */
async function load() {
  loading.value = true
  errorText.value = ''
  try {
    const res = await listOnlineUser({
      userName: filterValues.value.userName || undefined,
      ipaddr: filterValues.value.ipaddr || undefined,
    })
    rows.value = res.rows || []
  } catch (error) {
    rows.value = []
    errorText.value = (error as Error)?.message || '加载失败'
  } finally {
    loading.value = false
  }
}

const rowKey = (row: SysUserOnline) => row.tokenId as string

async function onForceLogout(row: SysUserOnline) {
  if (!row.tokenId) return
  try {
    await forceLogout(row.tokenId)
    message.success(`已强制下线 ${row.userName}`)
    load()
  } catch {
    /* 错误提示由请求层统一处理 */
  }
}

const columns = computed<DataTableColumns<SysUserOnline>>(() => [
  {
    title: '登录账号',
    key: 'userName',
    width: 150,
    render: (row) => h('span', { class: 'qd-mono font-medium' }, row.userName || '—'),
  },
  { title: '部门', key: 'deptName', minWidth: 140, render: (row) => row.deptName || '—' },
  {
    title: '登录 IP',
    key: 'ipaddr',
    width: 140,
    render: (row) => h('span', { class: 'qd-mono text-[13px]' }, row.ipaddr || '—'),
  },
  { title: '登录地点', key: 'loginLocation', width: 140, render: (row) => row.loginLocation || '—' },
  { title: '浏览器', key: 'browser', width: 120, render: (row) => row.browser || '—' },
  { title: '操作系统', key: 'os', width: 120, render: (row) => row.os || '—' },
  {
    title: '登录时间',
    key: 'loginTime',
    width: 168,
    // loginTime 是毫秒时间戳，不是格式化字符串
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, row.loginTime ? formatDateTime(Number(row.loginTime)) : '—'),
  },
  {
    title: '操作',
    key: '__actions',
    width: 110,
    fixed: 'right',
    render: (row) =>
      h(
        NPopconfirm,
        { onPositiveClick: () => onForceLogout(row), positiveText: '强退', negativeText: '取消' },
        {
          trigger: () =>
            h(
              NButton,
              { size: 'tiny', quaternary: true, type: 'error' },
              { default: () => '强制下线', icon: () => h(PhSignOut, { size: 14 }) },
            ),
          default: () => `确认让 ${row.userName} 的会话立即失效？`,
        },
      ),
  },
])
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="在线用户"
      description="当前有效的登录会话。会话存在 Redis 中，强制下线会立即让该 token 失效。"
      :count="rows.length"
    >
      <template #actions>
        <NButton secondary :loading="loading" @click="load">
          <template #icon><PhArrowsClockwise :size="16" /></template>
          刷新
        </NButton>
      </template>
    </PageHeader>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="o-user">登录账号</label>
          <NInput id="o-user" v-model:value="filterValues.userName" placeholder="账号" clearable class="w-[170px]" @keydown.enter="load" />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="o-ip">登录 IP</label>
          <NInput id="o-ip" v-model:value="filterValues.ipaddr" placeholder="IP" clearable class="w-[160px]" @keydown.enter="load" />
        </div>
        <NButton type="primary" secondary @click="load">
          <template #icon><PhMagnifyingGlass :size="16" /></template>
          查询
        </NButton>
        <NTag size="small" :bordered="false" class="ml-auto">
          该列表由服务端全量返回，分页在本地完成
        </NTag>
      </div>
    </NCard>

    <NCard size="small">
      <div
        v-if="errorText"
        class="mb-3 rounded-md px-3 py-2 text-[13px]"
        :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
      >
        {{ errorText }}
        <NButton text type="primary" size="tiny" class="ml-2" @click="load">重试</NButton>
      </div>

      <NDataTable
        :columns="columns"
        :data="rows"
        :loading="loading"
        :row-key="rowKey"
        :pagination="{ pageSize: 20, showSizePicker: true, pageSizes: [20, 50, 100] }"
        :scroll-x="1120"
        :max-height="'calc(100vh - 320px)'"
        size="small"
      >
        <template #empty>
          <EmptyState title="当前没有在线会话" description="用户登录后，会话会出现在这里。" />
        </template>
      </NDataTable>
    </NCard>
  </div>
</template>
