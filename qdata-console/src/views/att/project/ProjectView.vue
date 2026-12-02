<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue'
import { NTag } from 'naive-ui'
import type { DataTableColumns, SelectOption } from 'naive-ui'
import CrudPage from '@/components/crud/CrudPage.vue'
import type { FieldDef, FilterDef } from '@/components/crud/types'
import { addProject, deleteProject, listProject, updateProject } from '@/api/att/project'
import type { ProjectItem } from '@/api/att/project'
import { listUser } from '@/api/system/user'
import { formatDateTime } from '@/utils/format'

/**
 * 项目管理（基础配置 → 项目管理）
 *
 * 项目是平台里所有"按项目隔离"能力的归属对象：数据源、研发任务、资产目录都挂在项目下。
 * 负责人（managerId）不是普通字段：后端创建时会同时写入项目成员关系和项目内角色，
 * 所以这里用用户下拉而不是手填 id。
 */
const userOptions = ref<SelectOption[]>([])
const userPhoneMap = ref<Map<string, string>>(new Map())

onMounted(async () => {
  try {
    const res = await listUser({ pageNum: 1, pageSize: 200, status: '0' })
    const rows = res.rows || []
    userOptions.value = rows.map((user) => ({
      label: user.nickName || user.userName || String(user.userId),
      value: String(user.userId),
    }))
    userPhoneMap.value = new Map(rows.map((user) => [String(user.userId), user.phonenumber || '']))
  } catch {
    /* 下拉为空时仍可用手填手机号 */
  }
})

/**
 * 项目列表返回的是 CommonResult 嵌套分页（data.{rows,total}），
 * CrudPage 需要扁平的 { rows, total }，这里解一层。
 */
async function fetchProjects(query: Record<string, unknown>) {
  const res = await listProject(query as Parameters<typeof listProject>[0])
  const page = (res.data || {}) as { rows?: ProjectItem[]; total?: number }
  return { rows: page.rows || [], total: page.total || 0 }
}

const filters: FilterDef[] = [{ key: 'name', label: '项目名称', type: 'input', width: 200 }]

const fields = computed<FieldDef[]>(() => [
  { key: 'name', label: '项目名称', type: 'input', required: true, placeholder: '如：零售业务域', span: 2 },
  {
    key: 'managerId',
    label: '负责人',
    type: 'select',
    options: userOptions.value,
    placeholder: '选择项目负责人',
    help: '负责人会自动成为项目成员，并获得项目内对应角色。',
  },
  { key: 'managerPhone', label: '联系方式', type: 'input', placeholder: '不填则自动取负责人手机号' },
  { key: 'description', label: '项目说明', type: 'textarea', span: 2, placeholder: '这个项目覆盖哪些业务、由谁维护' },
  { key: 'validFlag', label: '启用', type: 'switch', help: '停用后项目仍保留，但成员看不到它下面的资源。' },
])

const columns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  {
    title: '项目名称',
    key: 'name',
    minWidth: 200,
    render: (row) => h('span', { class: 'font-medium' }, (row.name as string) || '—'),
  },
  {
    title: '项目编码',
    key: 'code',
    width: 170,
    render: (row) => h('span', { class: 'qd-mono text-[13px]' }, (row.code as string) || '—'),
  },
  {
    title: '负责人',
    key: 'nickName',
    width: 130,
    render: (row) => (row.nickName as string) || '—',
  },
  {
    title: '联系方式',
    key: 'managerPhone',
    width: 140,
    render: (row) => h('span', { class: 'qd-mono text-[13px]' }, (row.managerPhone as string) || '—'),
  },
  {
    title: '说明',
    key: 'description',
    minWidth: 240,
    ellipsis: { tooltip: true },
    render: (row) => (row.description as string) || '—',
  },
  {
    title: '状态',
    key: 'validFlag',
    width: 100,
    render: (row) =>
      h(
        NTag,
        { size: 'small', bordered: false, type: row.validFlag ? 'success' : 'default' },
        { default: () => (row.validFlag ? '启用' : '停用') },
      ),
  },
  {
    title: '创建时间',
    key: 'createTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.createTime as string)),
  },
])

function createModel(): Record<string, unknown> {
  return { name: '', managerId: undefined, managerPhone: '', description: '', validFlag: true }
}

async function save(row: Record<string, unknown>, isEdit: boolean) {
  const payload = { ...(row as Partial<ProjectItem>) }
  // 负责人手机号没填时自动带出，避免列表里联系方式空着
  if (!payload.managerPhone && payload.managerId != null) {
    payload.managerPhone = userPhoneMap.value.get(String(payload.managerId)) || ''
  }
  if (isEdit) await updateProject(payload)
  else await addProject(payload)
}

async function remove(row: Record<string, unknown>) {
  await deleteProject(row.id as number)
}
</script>

<template>
  <CrudPage
    title="项目管理"
    description="项目是数据源、研发任务、资产目录的归属对象。负责人会自动成为项目成员并带上项目内角色。"
    :filters="filters"
    :columns="columns"
    :fetcher="fetchProjects"
    :row-key="(row) => row.id as number"
    :perms="{ add: 'att:project:add', edit: 'att:project:edit', remove: 'att:project:remove' }"
    :fields="fields"
    :create-model="createModel"
    :save="save"
    :remove="remove"
    :scroll-x="1180"
  />
</template>
