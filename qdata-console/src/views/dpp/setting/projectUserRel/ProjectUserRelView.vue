<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NForm,
  NFormItem,
  NInput,
  NInputNumber,
  NPopconfirm,
  NSelect,
  NSpace,
  NTabPane,
  NTabs,
  NTag,
  useMessage,
  type DataTableColumns,
  type SelectOption,
} from 'naive-ui'
import { PhMagnifyingGlass, PhPlus, PhTrash, PhPencilSimple } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import StatusTag from '@/components/StatusTag.vue'
import { useProjectStore } from '@/stores/project'
import { listUser, type SysUser } from '@/api/system/user'
import {
  addMembers,
  addProjectRole,
  changeProjectRoleStatus,
  listMembers,
  listProjectRoles,
  removeMember,
  removeProjectRole,
  updateProjectRole,
  type ProjectMember,
  type ProjectRole,
} from '@/api/att/projectUserRel'

const message = useMessage()
const project = useProjectStore()

const tab = ref<'member' | 'role'>('member')

// ---------- 成员 ----------
const members = ref<ProjectMember[]>([])
const memberLoading = ref(false)
const memberKeyword = ref('')

async function loadMembers() {
  if (!project.currentId) return
  memberLoading.value = true
  try {
    const res = await listMembers({
      pageNum: 1,
      pageSize: 200,
      projectId: project.currentId,
      nickName: memberKeyword.value || undefined,
    })
    members.value = res.data?.rows || []
  } catch {
    members.value = []
  } finally {
    memberLoading.value = false
  }
}

async function onRemoveMember(row: ProjectMember) {
  if (!row.id) return
  try {
    await removeMember(row.id)
    message.success('已移除')
    loadMembers()
  } catch {
    message.error('移除失败')
  }
}

const memberColumns = computed<DataTableColumns<ProjectMember>>(() => [
  {
    title: '成员',
    key: 'nickName',
    minWidth: 160,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium' }, row.nickName || row.userName || '—'),
        h(
          'span',
          { class: 'qd-mono text-[11px]', style: 'color: var(--qd-text-tertiary)' },
          row.userName ? `@${row.userName}` : '',
        ),
      ]),
  },
  { title: '部门', key: 'deptName', width: 160, render: (row) => row.deptName || '—' },
  {
    title: '电话',
    key: 'phoneNumber',
    width: 140,
    render: (row) => h('span', { class: 'qd-num' }, row.phoneNumber || '—'),
  },
  {
    title: '项目角色',
    key: 'roleStr',
    minWidth: 160,
    render: (row) => row.roleStr || '—',
  },
  {
    title: '加入时间',
    key: 'createTime',
    width: 160,
    render: (row) => h('span', { class: 'qd-num text-[12px]' }, row.createTime || '—'),
  },
  {
    title: '操作',
    key: '__actions',
    width: 100,
    fixed: 'right',
    render: (row) =>
      h(
        NPopconfirm,
        { onPositiveClick: () => onRemoveMember(row), positiveText: '移除', negativeText: '取消' },
        {
          trigger: () =>
            h(
              NButton,
              { size: 'tiny', quaternary: true, type: 'error' },
              { default: () => '移除', icon: () => h(PhTrash, { size: 14 }) },
            ),
          default: () => `确认把「${row.nickName || row.userName}」移出本项目？`,
        },
      ),
  },
])

// ---------- 新增成员 ----------
const addDrawer = reactive({ show: false, saving: false })
const users = ref<SysUser[]>([])
const addForm = reactive({
  userIds: [] as number[],
  roleIds: [] as number[],
  remark: '',
})

const userOptions = computed<SelectOption[]>(() =>
  users.value.map((u) => ({
    label: `${u.nickName || u.userName}${u.userName ? `（${u.userName}）` : ''}`,
    value: u.userId as number,
  })),
)
const roleOptions = computed<SelectOption[]>(() =>
  roles.value.map((r) => ({ label: r.roleName || String(r.roleId), value: r.roleId as number })),
)

const addedUserIds = computed(() => new Set(members.value.map((m) => Number(m.userId))))

async function openAdd() {
  addForm.userIds = []
  addForm.roleIds = []
  addForm.remark = ''
  addDrawer.show = true
  try {
    const res = await listUser({ pageNum: 1, pageSize: 200, status: '0' })
    users.value = res.rows || []
  } catch {
    users.value = []
  }
}

async function submitAdd() {
  if (!project.currentId) {
    message.warning('请先在顶栏选择项目')
    return
  }
  if (!addForm.userIds.length) {
    message.warning('请选择要加入的成员')
    return
  }
  addDrawer.saving = true
  try {
    await addMembers({
      projectId: project.currentId,
      userIdList: addForm.userIds,
      roleIdList: addForm.roleIds.length ? addForm.roleIds : undefined,
      remark: addForm.remark || undefined,
    })
    message.success(`已添加 ${addForm.userIds.length} 名成员`)
    addDrawer.show = false
    loadMembers()
  } catch (error) {
    message.error((error as Error)?.message || '添加失败')
  } finally {
    addDrawer.saving = false
  }
}

// ---------- 角色 ----------
const roles = ref<ProjectRole[]>([])
const roleLoading = ref(false)

async function loadRoles() {
  if (!project.currentId) return
  roleLoading.value = true
  try {
    const res = await listProjectRoles({ pageNum: 1, pageSize: 200, projectId: project.currentId })
    roles.value = res.rows || []
  } catch {
    roles.value = []
  } finally {
    roleLoading.value = false
  }
}

const dataScopeOptions: Array<{ label: string; value: string }> = [
  { label: '全部数据', value: '1' },
  { label: '自定义数据', value: '2' },
  { label: '本部门数据', value: '3' },
  { label: '本部门及以下', value: '4' },
  { label: '仅本人数据', value: '5' },
]
const dataScopeLabel = (value?: string) =>
  dataScopeOptions.find((o) => o.value === value)?.label || '—'

const roleDrawer = reactive({ show: false, saving: false, isEdit: false })
const roleForm = reactive<ProjectRole>({
  roleId: undefined,
  roleName: '',
  roleKey: '',
  roleSort: 1,
  status: '0',
  dataScope: '1',
  remark: '',
})

function openRoleDrawer(role?: ProjectRole) {
  roleDrawer.isEdit = !!role
  Object.assign(roleForm, {
    roleId: role?.roleId,
    roleName: role?.roleName || '',
    roleKey: role?.roleKey || '',
    roleSort: role?.roleSort ?? roles.value.length + 1,
    status: role?.status || '0',
    dataScope: role?.dataScope || '1',
    remark: role?.remark || '',
  })
  roleDrawer.show = true
}

async function submitRole() {
  if (!roleForm.roleName?.trim()) {
    message.warning('请填写角色名称')
    return
  }
  if (!roleForm.roleKey?.trim()) {
    message.warning('请填写权限字符')
    return
  }
  roleDrawer.saving = true
  try {
    const payload: ProjectRole = { ...roleForm, projectId: project.currentId ?? undefined }
    if (roleDrawer.isEdit) await updateProjectRole(payload)
    else await addProjectRole(payload)
    message.success(roleDrawer.isEdit ? '已保存' : '已创建角色')
    roleDrawer.show = false
    await loadRoles()
    loadMembers()
  } catch (error) {
    message.error((error as Error)?.message || '保存失败')
  } finally {
    roleDrawer.saving = false
  }
}

async function onToggleRoleStatus(row: ProjectRole) {
  if (!row.roleId) return
  try {
    await changeProjectRoleStatus({ roleId: row.roleId, status: row.status === '0' ? '1' : '0' })
    message.success('状态已更新')
    loadRoles()
  } catch {
    message.error('状态更新失败')
  }
}

async function onRemoveRole(row: ProjectRole) {
  if (!row.roleId) return
  try {
    await removeProjectRole(row.roleId)
    message.success('已删除')
    await loadRoles()
  } catch (error) {
    message.error((error as Error)?.message || '删除失败（角色下可能还有成员）')
  }
}

const roleColumns = computed<DataTableColumns<ProjectRole>>(() => [
  { title: '角色名称', key: 'roleName', minWidth: 150, render: (row) => row.roleName || '—' },
  {
    title: '权限字符',
    key: 'roleKey',
    width: 140,
    render: (row) => h('span', { class: 'qd-mono text-[12px]' }, row.roleKey || '—'),
  },
  { title: '排序', key: 'roleSort', width: 80, render: (row) => h('span', { class: 'qd-num' }, String(row.roleSort ?? '—')) },
  { title: '数据范围', key: 'dataScope', width: 140, render: (row) => dataScopeLabel(row.dataScope) },
  {
    title: '状态',
    key: 'status',
    width: 100,
    render: (row) =>
      h(StatusTag, {
        label: row.status === '0' ? '启用' : '停用',
        tone: row.status === '0' ? 'success' : 'default',
      }),
  },
  { title: '备注', key: 'remark', minWidth: 140, render: (row) => row.remark || '—' },
  {
    title: '操作',
    key: '__actions',
    width: 200,
    fixed: 'right',
    render: (row) =>
      h('div', { class: 'flex items-center gap-1' }, [
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => openRoleDrawer(row) },
          { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) },
        ),
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => onToggleRoleStatus(row) },
          { default: () => (row.status === '0' ? '停用' : '启用') },
        ),
        h(
          NPopconfirm,
          { onPositiveClick: () => onRemoveRole(row), positiveText: '删除', negativeText: '取消' },
          {
            trigger: () =>
              h(
                NButton,
                { size: 'tiny', quaternary: true, type: 'error' },
                { default: () => '删除', icon: () => h(PhTrash, { size: 14 }) },
              ),
            default: () => `确认删除角色「${row.roleName}」？`,
          },
        ),
      ]),
  },
])

onMounted(async () => {
  await Promise.all([loadMembers(), loadRoles()])
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="成员角色管理"
      description="管理当前项目的成员与项目级角色。成员按项目隔离，角色决定其在项目内能操作哪些数据范围。"
      :count="tab === 'member' ? members.length : roles.length"
    >
      <template #actions>
        <NButton secondary @click="tab === 'member' ? loadMembers() : loadRoles()">刷新</NButton>
        <NButton v-if="tab === 'member'" type="primary" @click="openAdd">
          <template #icon><PhPlus :size="16" /></template>
          新增成员
        </NButton>
        <NButton v-else type="primary" @click="openRoleDrawer()">
          <template #icon><PhPlus :size="16" /></template>
          新增角色
        </NButton>
      </template>
    </PageHeader>

    <NCard size="small">
      <NTabs v-model:value="tab" type="line" animated>
        <NTabPane name="member" :tab="`成员（${members.length}）`">
          <div class="mb-3 flex items-center gap-2">
            <NInput
              v-model:value="memberKeyword"
              placeholder="按昵称搜索"
              clearable
              class="w-[200px]"
              @keydown.enter="loadMembers"
            />
            <NButton size="small" secondary @click="loadMembers">
              <template #icon><PhMagnifyingGlass :size="15" /></template>
              搜索
            </NButton>
            <span class="qd-caption ml-auto">成员来自系统用户，加入后即可访问该项目的研发数据</span>
          </div>
          <NDataTable
            :columns="memberColumns"
            :data="members"
            :loading="memberLoading"
            size="small"
            :max-height="'calc(100vh - 360px)'"
            :row-key="(row: ProjectMember) => String(row.id)"
          >
            <template #empty>
              <EmptyState title="项目还没有成员" description="点右上角「新增成员」选择用户加入本项目。" />
            </template>
          </NDataTable>
        </NTabPane>

        <NTabPane name="role" :tab="`项目角色（${roles.length}）`">
          <div class="mb-3 flex items-center gap-2">
            <span class="qd-caption">角色用于控制项目内数据范围；成员的授权在「成员」页签里指定</span>
          </div>
          <NDataTable
            :columns="roleColumns"
            :data="roles"
            :loading="roleLoading"
            size="small"
            :max-height="'calc(100vh - 360px)'"
            :row-key="(row: ProjectRole) => String(row.roleId)"
          >
            <template #empty>
              <EmptyState title="还没有项目角色" description="先创建角色（如「项目管理员」「数据开发」），再把成员关联到角色上。" />
            </template>
          </NDataTable>
        </NTabPane>
      </NTabs>
    </NCard>

    <!-- 新增成员 -->
    <NDrawer v-model:show="addDrawer.show" :width="460" placement="right">
      <NDrawerContent title="新增成员" closable>
        <NForm label-placement="top">
          <NFormItem label="选择用户">
            <NSelect
              v-model:value="addForm.userIds"
              multiple
              filterable
              :options="userOptions"
              placeholder="可多选；已在项目中的用户会标灰"
              :max-tag-count="4"
            />
          </NFormItem>
          <NFormItem label="项目角色">
            <NSelect
              v-model:value="addForm.roleIds"
              multiple
              :options="roleOptions"
              placeholder="可选，决定其在项目内的数据范围"
              :max-tag-count="3"
            />
          </NFormItem>
          <NFormItem label="备注">
            <NInput v-model:value="addForm.remark" placeholder="可选" />
          </NFormItem>
        </NForm>
        <p class="qd-caption">
          已在项目中的用户：{{ addedUserIds.size ? [...addedUserIds].length + ' 人' : '无' }}
        </p>
        <template #footer>
          <NSpace justify="end">
            <NButton @click="addDrawer.show = false">取消</NButton>
            <NButton type="primary" :loading="addDrawer.saving" @click="submitAdd">添加</NButton>
          </NSpace>
        </template>
      </NDrawerContent>
    </NDrawer>

    <!-- 新增/编辑角色 -->
    <NDrawer v-model:show="roleDrawer.show" :width="420" placement="right">
      <NDrawerContent :title="roleDrawer.isEdit ? '编辑项目角色' : '新增项目角色'" closable>
        <NForm label-placement="top">
          <NFormItem label="角色名称">
            <NInput v-model:value="roleForm.roleName" placeholder="如：项目管理员" />
          </NFormItem>
          <NFormItem label="权限字符">
            <NInput v-model:value="roleForm.roleKey" placeholder="如：gly（项目内唯一）" class="qd-mono" />
          </NFormItem>
          <NFormItem label="显示顺序">
            <NInputNumber v-model:value="roleForm.roleSort" :min="0" />
          </NFormItem>
          <NFormItem label="数据范围">
            <NSelect v-model:value="roleForm.dataScope" :options="dataScopeOptions" />
          </NFormItem>
          <NFormItem label="状态">
            <NSelect
              v-model:value="roleForm.status"
              :options="[
                { label: '启用', value: '0' },
                { label: '停用', value: '1' },
              ]"
            />
          </NFormItem>
          <NFormItem label="备注">
            <NInput v-model:value="roleForm.remark" type="textarea" :rows="2" placeholder="可选" />
          </NFormItem>
        </NForm>
        <template #footer>
          <NSpace justify="end">
            <NButton @click="roleDrawer.show = false">取消</NButton>
            <NButton type="primary" :loading="roleDrawer.saving" @click="submitRole">保存</NButton>
          </NSpace>
        </template>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
