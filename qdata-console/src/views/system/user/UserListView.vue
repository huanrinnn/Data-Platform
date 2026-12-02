<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NInput,
  NModal,
  NPopconfirm,
  NSelect,
  NSpace,
  NSpin,
  NTree,
  useMessage,
  type DataTableColumns,
  type SelectOption,
} from 'naive-ui'
import {
  PhMagnifyingGlass,
  PhPlus,
  PhArrowsClockwise,
  PhDownloadSimple,
  PhPencilSimple,
  PhTrash,
  PhKey,
  PhUserSwitch,
} from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import StatusTag from '@/components/StatusTag.vue'
import UserFormDrawer from './UserFormDrawer.vue'
import { useTable } from '@/composables/useTable'
import { useAuthStore } from '@/stores/auth'
import { useDictStore } from '@/stores/dict'
import { download } from '@/api/client'
import {
  changeUserStatus,
  deleteUser,
  getUserAuthRole,
  listUser,
  resetUserPwd,
  updateUserAuthRole,
  userDeptTree,
  exportUser,
  type SysDept,
  type SysUser,
  type SysUserQuery,
  type SysRoleSummary,
} from '@/api/system/user'
import { roleOptions } from '@/api/system/role'
import { formatDateTime, display } from '@/utils/format'
import { flatPayload, type DeptTreeNode } from '@/api/types'

const message = useMessage()
const auth = useAuthStore()
const dict = useDictStore()

// ---------- 筛选条件由页面持有，v-model 才有完整类型 ----------
const filters = reactive({
  userName: '',
  phonenumber: '',
  status: null as string | null,
  deptId: null as number | null,
})

const { rows, loading, errorText, pagination, fetch, search, reset } = useTable<SysUser>(
  (query) =>
    listUser(query as unknown as SysUserQuery) as unknown as Promise<{
      rows?: SysUser[]
      total?: number
    }>,
  filters,
)

const deptTree = ref<DeptTreeNode[]>([])
const deptLoading = ref(false)
const selectedDeptKey = ref<number | null>(null)
const statusOptions = ref<SelectOption[]>([])

const drawerVisible = ref(false)
const editingUserId = ref<number | null>(null)

const rowKey = (row: SysUser) => row.userId as number

// ---------- 部门树 ----------
async function loadDeptTree() {
  deptLoading.value = true
  try {
    // /system/user/deptTree 返回的是 {id,label,children} 树节点，不是 SysDept
    const res = await userDeptTree()
    deptTree.value = res.data || []
  } catch {
    deptTree.value = []
  } finally {
    deptLoading.value = false
  }
}

function toTreeData(nodes: DeptTreeNode[]): Array<Record<string, unknown>> {
  return nodes.map((node) => ({
    key: node.id,
    label: node.label,
    children: node.children?.length ? toTreeData(node.children) : undefined,
  }))
}

const treeData = computed(() => toTreeData(deptTree.value))

function onDeptSelect(keys: Array<string | number>) {
  selectedDeptKey.value = keys.length ? Number(keys[0]) : null
  filters.deptId = selectedDeptKey.value
  search()
}

// ---------- 行操作 ----------
function openCreate() {
  editingUserId.value = null
  drawerVisible.value = true
}

function openEdit(row: SysUser) {
  editingUserId.value = row.userId ?? null
  drawerVisible.value = true
}

async function onToggleStatus(row: SysUser) {
  if (!row.userId) return
  const next = row.status === '0' ? '1' : '0'
  try {
    await changeUserStatus(row.userId, next)
    row.status = next
    message.success(next === '0' ? '已启用该账号' : '已停用该账号')
  } catch {
    /* 错误提示由请求层统一处理 */
  }
}

async function onDelete(row: SysUser) {
  if (!row.userId) return
  try {
    await deleteUser(row.userId)
    message.success('已删除')
    fetch()
  } catch {
    /* 错误提示由请求层统一处理 */
  }
}

// ---------- 重置密码 ----------
const pwdModal = reactive({ show: false, userId: 0, userName: '', password: '', confirm: '' })

function openResetPwd(row: SysUser) {
  pwdModal.show = true
  pwdModal.userId = row.userId ?? 0
  pwdModal.userName = row.userName || ''
  pwdModal.password = ''
  pwdModal.confirm = ''
}

async function submitResetPwd() {
  if (!pwdModal.password) {
    message.warning('请输入新密码')
    return
  }
  if (pwdModal.password !== pwdModal.confirm) {
    message.warning('两次输入的密码不一致')
    return
  }
  try {
    await resetUserPwd(pwdModal.userId, pwdModal.password)
    message.success('密码已重置')
    pwdModal.show = false
  } catch {
    /* 错误提示由请求层统一处理 */
  }
}

// ---------- 分配角色 ----------
const roleModal = reactive({
  show: false,
  userId: 0,
  userName: '',
  ids: [] as number[],
  options: [] as SelectOption[],
})

async function openRoleModal(row: SysUser) {
  if (!row.userId) return
  roleModal.userId = row.userId
  roleModal.userName = row.userName || ''
  roleModal.ids = []
  try {
    const [assigned, all] = await Promise.all([getUserAuthRole(row.userId), roleOptions()])
    // 该接口把 user / roles 平铺在响应顶层
    const payload = flatPayload<{ user?: SysUser; roles?: SysRoleSummary[] }>(assigned)
    const assignedKeys = new Set((payload?.roles || []).map((item) => item.roleId))
    roleModal.options = (all.data || []).map((item) => ({ label: item.roleName, value: item.roleId }))
    roleModal.ids = Array.from(assignedKeys)
    roleModal.show = true
  } catch {
    /* 错误提示由请求层统一处理 */
  }
}

async function submitRoles() {
  try {
    await updateUserAuthRole(roleModal.userId, roleModal.ids)
    message.success('角色已更新')
    roleModal.show = false
    fetch()
  } catch {
    /* 错误提示由请求层统一处理 */
  }
}

// ---------- 导出 ----------
const exporting = ref(false)
async function onExport() {
  exporting.value = true
  try {
    const target = exportUser({
      userName: filters.userName || undefined,
      phonenumber: filters.phonenumber || undefined,
      status: filters.status || undefined,
      deptId: filters.deptId || undefined,
    })
    await download(target.url, target.params, target.filename, 'post')
  } finally {
    exporting.value = false
  }
}

// ---------- 列定义 ----------
const columns = computed<DataTableColumns<SysUser>>(() => [
  {
    title: '账号',
    key: 'userName',
    width: 160,
    fixed: 'left',
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'qd-mono font-medium', style: 'color: var(--qd-text-primary)' }, row.userName || '—'),
        row.nickName
          ? h('span', { class: 'text-[12px]', style: 'color: var(--qd-text-tertiary)' }, row.nickName)
          : null,
      ]),
  },
  {
    title: '部门',
    key: 'dept',
    width: 150,
    render: (row) => display(row.dept?.deptName),
  },
  {
    title: '手机号',
    key: 'phonenumber',
    width: 130,
    render: (row) => h('span', { class: 'qd-num' }, display(row.phonenumber)),
  },
  {
    title: '状态',
    key: 'status',
    width: 100,
    render: (row) =>
      h(StatusTag, {
        label: dict.label('sys_normal_disable', row.status),
        tone: row.status === '0' ? 'success' : 'default',
      }),
  },
  {
    title: '角色',
    key: 'roles',
    minWidth: 150,
    render: (row) => {
      const names = (row.roles || []).map((item) => item.roleName).filter(Boolean)
      return display(names.length ? names : row.roleStr)
    },
  },
  {
    title: '创建时间',
    key: 'createTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.createTime)),
  },
  {
    title: '操作',
    key: 'action',
    width: 220,
    fixed: 'right',
    render: (row) => {
      const buttons = []
      if (auth.hasPermi('system:user:edit')) {
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openEdit(row) },
            { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) },
          ),
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => onToggleStatus(row) },
            { default: () => (row.status === '0' ? '停用' : '启用') },
          ),
        )
      }
      if (auth.hasPermi('system:user:resetPwd')) {
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => openResetPwd(row) },
            { default: () => '重置密码', icon: () => h(PhKey, { size: 14 }) },
          ),
        )
      }
      if (auth.hasPermi('system:user:edit')) {
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => openRoleModal(row) },
            { default: () => '分配角色', icon: () => h(PhUserSwitch, { size: 14 }) },
          ),
        )
      }
      if (auth.hasPermi('system:user:remove')) {
        buttons.push(
          h(
            NPopconfirm,
            { onPositiveClick: () => onDelete(row), positiveText: '删除', negativeText: '取消' },
            {
              trigger: () =>
                h(
                  NButton,
                  { size: 'tiny', quaternary: true, type: 'error' },
                  { default: () => '删除', icon: () => h(PhTrash, { size: 14 }) },
                ),
              default: () => `确认删除账号「${row.userName}」？该操作不可撤销。`,
            },
          ),
        )
      }
      return h('div', { class: 'flex items-center gap-1' }, buttons)
    },
  },
])

onMounted(async () => {
  await Promise.all([loadDeptTree(), dict.load('sys_normal_disable')])
  statusOptions.value = (dict.cache.get('sys_normal_disable') || []).map((item) => ({
    label: item.dictLabel || '',
    value: item.dictValue || '',
  }))
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="用户管理"
      description="维护平台账号、所属部门与角色权限；角色决定该用户可见的菜单与可执行的操作。"
      :count="pagination.itemCount"
    >
      <template #actions>
        <NButton v-permi="'system:user:export'" secondary :loading="exporting" @click="onExport">
          <template #icon><PhDownloadSimple :size="16" /></template>
          导出
        </NButton>
        <NButton v-permi="'system:user:add'" type="primary" @click="openCreate">
          <template #icon><PhPlus :size="16" /></template>
          新增用户
        </NButton>
      </template>
    </PageHeader>

    <div class="flex min-h-0 flex-1 gap-4">
      <!-- 部门范围 -->
      <NCard size="small" class="w-[248px] shrink-0">
        <template #header>
          <span class="text-[13px] font-semibold">部门</span>
        </template>
        <template #header-extra>
          <NButton quaternary size="tiny" aria-label="刷新部门树" @click="loadDeptTree">
            <template #icon><PhArrowsClockwise :size="14" /></template>
          </NButton>
        </template>
        <NSpin :show="deptLoading">
          <NTree
            block-line
            :data="treeData"
            :selected-keys="selectedDeptKey ? [selectedDeptKey] : []"
            selectable
            @update:selected-keys="onDeptSelect"
          />
          <div
            v-if="!deptLoading && !treeData.length"
            class="py-6 text-center text-[12px]"
            style="color: var(--qd-text-tertiary)"
          >
            暂无部门数据
          </div>
        </NSpin>
      </NCard>

      <!-- 列表 -->
      <div class="flex min-w-0 flex-1 flex-col gap-3">
        <NCard size="small">
          <div class="flex flex-wrap items-end gap-2">
            <div class="flex flex-col gap-1">
              <label class="qd-caption" for="f-userName">账号</label>
              <NInput
                id="f-userName"
                v-model:value="filters.userName"
                placeholder="账号 / 昵称"
                clearable
                class="w-[180px]"
                @keydown.enter="search"
              />
            </div>
            <div class="flex flex-col gap-1">
              <label class="qd-caption" for="f-phone">手机号</label>
              <NInput
                id="f-phone"
                v-model:value="filters.phonenumber"
                placeholder="手机号"
                clearable
                class="w-[160px]"
                @keydown.enter="search"
              />
            </div>
            <div class="flex flex-col gap-1">
              <label class="qd-caption" for="f-status">状态</label>
              <NSelect
                id="f-status"
                v-model:value="filters.status"
                :options="statusOptions"
                placeholder="全部"
                clearable
                class="w-[130px]"
              />
            </div>
            <NSpace>
              <NButton type="primary" secondary @click="search">
                <template #icon><PhMagnifyingGlass :size="16" /></template>
                查询
              </NButton>
              <NButton @click="reset">重置</NButton>
            </NSpace>
          </div>
        </NCard>

        <NCard size="small">
          <div
            v-if="errorText"
            class="mb-3 rounded-md px-3 py-2 text-[13px]"
            :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
          >
            {{ errorText }}
            <NButton text type="primary" size="tiny" class="ml-2" @click="fetch">重试</NButton>
          </div>

          <NDataTable
            remote
            :columns="columns"
            :data="rows"
            :loading="loading"
            :pagination="pagination"
            :row-key="rowKey"
            :scroll-x="1140"
            :max-height="'calc(100vh - 380px)'"
            size="small"
          >
            <template #empty>
              <EmptyState
                :title="errorText ? '加载失败' : '没有匹配的用户'"
                :description="errorText ? '请检查后端服务是否可用，或稍后重试。' : '调整筛选条件，或新增第一个用户。'"
              >
                <NButton v-if="!errorText" size="small" type="primary" @click="openCreate">
                  <template #icon><PhPlus :size="14" /></template>
                  新增用户
                </NButton>
              </EmptyState>
            </template>
          </NDataTable>
        </NCard>
      </div>
    </div>

    <!-- 新增 / 编辑 -->
    <UserFormDrawer
      v-model:show="drawerVisible"
      :user-id="editingUserId"
      :dept-tree="deptTree"
      :preset-dept-id="selectedDeptKey"
      @saved="fetch"
    />

    <!-- 重置密码 -->
    <NModal
      v-model:show="pwdModal.show"
      preset="card"
      :title="`重置密码 · ${pwdModal.userName}`"
      class="w-[420px]"
      :bordered="false"
    >
      <div class="flex flex-col gap-3">
        <div class="flex flex-col gap-1">
          <label class="qd-label" for="pwd-new">新密码</label>
          <NInput
            id="pwd-new"
            v-model:value="pwdModal.password"
            type="password"
            show-password-on="click"
            placeholder="5-20 个字符"
          />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-label" for="pwd-confirm">确认新密码</label>
          <NInput
            id="pwd-confirm"
            v-model:value="pwdModal.confirm"
            type="password"
            show-password-on="click"
            placeholder="再次输入"
          />
        </div>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="pwdModal.show = false">取消</NButton>
          <NButton type="primary" @click="submitResetPwd">确认重置</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 分配角色 -->
    <NModal
      v-model:show="roleModal.show"
      preset="card"
      :title="`分配角色 · ${roleModal.userName}`"
      class="w-[460px]"
      :bordered="false"
    >
      <div class="flex flex-col gap-1">
        <span class="qd-caption">角色变更会在该用户下次请求时生效</span>
        <NSelect
          v-model:value="roleModal.ids"
          multiple
          :options="roleModal.options"
          placeholder="选择角色"
          filterable
        />
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="roleModal.show = false">取消</NButton>
          <NButton type="primary" @click="submitRoles">保存</NButton>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>
