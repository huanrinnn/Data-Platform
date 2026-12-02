<script setup lang="ts">
import { computed, h, reactive, ref } from 'vue'
import { NButton, NModal, NTag, type DataTableColumns } from 'naive-ui'
import CrudPage from '@/components/crud/CrudPage.vue'
import StatusTag from '@/components/StatusTag.vue'
import { addNotice, deleteNotice, getNotice, listNotice, updateNotice, type SysNotice } from '@/api/system/config-notice'
import type { SysNotice as NoticeRow } from '@/api/system/config-notice'
import { formatDateTime } from '@/utils/format'
import type { FieldDef, FilterDef } from '@/components/crud/types'

const noticeTypeOptions = [
  { label: '通知', value: '1' },
  { label: '公告', value: '2' },
]
const statusOptions = [
  { label: '正常', value: '0' },
  { label: '关闭', value: '1' },
]
const yesNoOptions = [
  { label: '否', value: '0' },
  { label: '是', value: '1' },
]

const filters: FilterDef[] = [
  { key: 'noticeTitle', label: '标题', type: 'input', width: 200 },
  { key: 'noticeType', label: '类型', type: 'select', options: noticeTypeOptions, width: 120 },
  { key: 'createBy', label: '创建人', type: 'input', width: 140 },
]

const fields: FieldDef[] = [
  { key: 'noticeTitle', label: '标题', type: 'input', required: true, span: 2 },
  { key: 'noticeType', label: '类型', type: 'select', options: noticeTypeOptions, required: true },
  { key: 'status', label: '状态', type: 'select', options: statusOptions, required: true },
  { key: 'topFlag', label: '是否置顶', type: 'select', options: yesNoOptions },
  { key: 'alertFlag', label: '登录后弹窗', type: 'select', options: yesNoOptions },
  { key: 'noticeContent', label: '内容', type: 'textarea', span: 2, placeholder: '支持纯文本，前端按段落渲染' },
]

const columns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  {
    title: '标题',
    key: 'noticeTitle',
    minWidth: 240,
    render: (row) =>
      h('div', { class: 'flex items-center gap-1.5' }, [
        row.topFlag === '1'
          ? h(NTag, { size: 'tiny', bordered: false, type: 'warning' }, { default: () => '置顶' })
          : null,
        h('span', { class: 'font-medium' }, (row.noticeTitle as string) || '—'),
      ]),
  },
  {
    title: '类型',
    key: 'noticeType',
    width: 90,
    render: (row) =>
      h(
        NTag,
        { size: 'small', bordered: false, type: row.noticeType === '2' ? 'info' : 'default' },
        { default: () => (row.noticeType === '2' ? '公告' : '通知') },
      ),
  },
  {
    title: '状态',
    key: 'status',
    width: 96,
    render: (row) =>
      h(StatusTag, {
        label: row.status === '1' ? '已关闭' : '正常',
        tone: row.status === '1' ? 'default' : 'success',
      }),
  },
  {
    title: '创建人',
    key: 'createBy',
    width: 120,
    render: (row) => (row.createBy as string) || '—',
  },
  {
    title: '创建时间',
    key: 'createTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.createTime as string)),
  },
])

const detail = reactive({ show: false, loading: false, data: null as NoticeRow | null })

async function openDetail(row: Record<string, unknown>) {
  detail.show = true
  detail.loading = true
  detail.data = null
  try {
    // backend quirk: /system/notice/one takes noticeId as a query param
    const res = await getNotice(row.noticeId as number)
    detail.data = res.data ?? null
  } finally {
    detail.loading = false
  }
}

function createModel(): Record<string, unknown> {
  return {
    noticeTitle: '',
    noticeType: '1',
    status: '0',
    topFlag: '0',
    alertFlag: '0',
    noticeContent: '',
  }
}

async function save(row: Record<string, unknown>, isEdit: boolean) {
  const payload = row as SysNotice
  if (isEdit) await updateNotice(payload)
  else await addNotice(payload)
}

async function remove(row: Record<string, unknown>) {
  await deleteNotice(row.noticeId as number)
}
</script>

<template>
  <div>
    <CrudPage
      title="通知公告"
      description="面向全体用户的消息。置顶会影响列表顺序，开启弹窗后用户登录会看到一次提醒。"
      :filters="filters"
      :columns="columns"
      :fetcher="(q) => listNotice(q as Parameters<typeof listNotice>[0])"
      :row-key="(row) => row.noticeId as number"
      :perms="{ add: 'system:notice:add', edit: 'system:notice:edit', remove: 'system:notice:remove' }"
      :fields="fields"
      :create-model="createModel"
      :load-detail="async (id) => ((await getNotice(Number(id))).data || {}) as Record<string, unknown>"
      :save="save"
      :remove="remove"
      id-key="noticeId"
      :scroll-x="880"
    >
      <template #row-extra="{ row }">
        <NButton size="tiny" quaternary @click="openDetail(row as Record<string, unknown>)">查看</NButton>
      </template>
    </CrudPage>

    <NModal v-model:show="detail.show" preset="card" class="w-[640px]" :bordered="false">
      <template #header>
        <div class="flex flex-col gap-1">
          <span class="text-[16px] font-semibold">{{ detail.data?.noticeTitle || '公告详情' }}</span>
          <span class="qd-caption">
            {{ detail.data?.createBy || '—' }} ·
            {{ formatDateTime(detail.data?.createTime) }}
          </span>
        </div>
      </template>
      <div v-if="detail.loading" class="py-8 text-center text-[13px]" style="color: var(--qd-text-tertiary)">
        加载中…
      </div>
      <div
        v-else
        class="whitespace-pre-wrap text-[14px] leading-[1.8]"
        style="color: var(--qd-text-secondary)"
      >
        {{ detail.data?.noticeContent || '（无正文）' }}
      </div>
    </NModal>
  </div>
</template>
