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
  NModal,
  NPopconfirm,
  NRadio,
  NRadioGroup,
  NSelect,
  NSpace,
  NSpin,
  NTabPane,
  NTabs,
  NTree,
  NTreeSelect,
  useMessage,
  type DataTableColumns,
  type SelectOption,
  type TreeOption,
} from 'naive-ui'
import {
  PhMagnifyingGlass,
  PhPlus,
  PhPencilSimple,
  PhTrash,
  PhShieldCheck,
  PhUserSwitch,
  PhArrowsClockwise,
} from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import StatusTag from '@/components/StatusTag.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useTable } from '@/composables/useTable'
import { useAuthStore } from '@/stores/auth'
import { useDictStore } from '@/stores/dict'
import {
  addRole,
  allocatedUserList,
  cancelAllAuthUser,
  cancelAuthUser,
  changeRoleStatus,
  deleteRole,
  getRole,
  listRole,
  roleDeptTree,
  selectAllAuthUser,
  unallocatedUserList,
  updateDataScope,
  updateRole,
} from '@/api/system/role'
import { roleMenuTreeselect, type MenuTreeSelect } from '@/api/system/menu'
import type { SysDept } from '@/api/system/user'
import { flatPayload } from '@/api/types'
import { formatDateTime } from '@/utils/format'

const message = useMessage()
const auth = useAuthStore()
const dict = useDictStore()

const dataScopeOptions: SelectOption[] = [
  { label: '全部数据权限', value: '1' },
  { label: '自定义数据权限', value: '2' },
  { label: '本部门数据权限', value: '3' },
  { label: '本部门及以下数据权限', value: '4' },
  { label: '仅本人数据权限', value: '5' },
]

const filters = reactive({ roleName: '', roleKey: '', status: null as string | null })
const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<Record<string, unknown>>(
  (q) =>
    listRole(q as Parameters<typeof listRole>[0]) as unknown as Promise<{
      rows?: Record<string, unknown>[]
      total?: number
    }>,
  filters,
)

const statusOptions = computed<SelectOption[]>(() =>
  (dict.cache.get('sys_normal_disable') || []).map((item) => ({
    label: item.dictLabel || '',
    value: item.dictValue || '',
  })),
)

const rowKey = (row: Record<string, unknown>) => row.roleId as number

// ---------- create / edit ----------
const drawer = reactive({ show: false, isEdit: false, saving: false, loading: false })
const menuTreeOptions = ref<TreeOption[]>([])
const checkedMenuKeys = ref<number[]>([])
const halfCheckedKeys = ref<number[]>([])
const model = reactive<Record<string, unknown>>({
  roleId: undefined,
  roleName: '',
  roleKey: '',
  roleSort: 0,
  status: '0',
  dataScope: '1',
  menuCheckStrictly: false,
  remark: '',
})

function toTreeOptions(nodes: MenuTreeSelect[]): TreeOption[] {
  return nodes.map((node) => ({
    key: node.id,
    label: node.label,
    children: node.children?.length ? toTreeOptions(node.children) : undefined,
  }))
}

async function loadMenuTree(roleId: number) {
  const res = await roleMenuTreeselect(roleId)
  // 后端把 checkedKeys / menus 平铺在响顶层（AjaxResult extends HashMap）
  const data = flatPayload<{ checkedKeys?: number[]; menus?: MenuTreeSelect[] }>(res)
  menuTreeOptions.value = toTreeOptions(data?.menus || [])

  // 后端返回的 checkedKeys 只含叶子，父级需要前端回填为半选
  const parentIds = new Set<number>()
  const collect = (nodes: MenuTreeSelect[]) => {
    for (const node of nodes) {
      if (node.children?.length) {
        parentIds.add(node.id)
        collect(node.children)
      }
    }
  }
  collect(data?.menus || [])
  const checked = data?.checkedKeys || []
  checkedMenuKeys.value = checked.filter((id) => !parentIds.has(id))
  halfCheckedKeys.value = checked.filter((id) => parentIds.has(id))
}

function openCreate() {
  drawer.isEdit = false
  Object.assign(model, {
    roleId: undefined,
    roleName: '',
    roleKey: '',
    roleSort: 0,
    status: '0',
    dataScope: '1',
    menuCheckStrictly: false,
    remark: '',
  })
  checkedMenuKeys.value = []
  halfCheckedKeys.value = []
  drawer.show = true
  loadMenuTree(0).catch(() => {
    menuTreeOptions.value = []
  })
}

async function openEdit(row: Record<string, unknown>) {
  drawer.isEdit = true
  drawer.show = true
  drawer.loading = true
  try {
    const [detail] = await Promise.all([
      getRole(row.roleId as number),
      loadMenuTree(row.roleId as number),
    ])
    Object.assign(model, detail.data || row)
  } catch {
    Object.assign(model, row)
  } finally {
    drawer.loading = false
  }
}

async function submit() {
  const roleName = String(model.roleName || '').trim()
  const roleKeyValue = String(model.roleKey || '').trim()
  if (!roleName) {
    message.warning('请填写角色名称')
    return
  }
  if (!/^[a-zA-Z0-9_:]+$/.test(roleKeyValue)) {
    message.warning('权限字符只能包含字母、数字、下划线与冒号')
    return
  }
  drawer.saving = true
  try {
    const payload = {
      ...model,
      roleName,
      roleKey: roleKeyValue,
      menuIds: [...checkedMenuKeys.value, ...halfCheckedKeys.value],
    }
    if (drawer.isEdit) await updateRole(payload)
    else await addRole(payload)
    message.success(drawer.isEdit ? '已保存' : '已创建角色')
    drawer.show = false
    fetch()
  } catch {
    /* toast handled by the request layer */
  } finally {
    drawer.saving = false
  }
}

async function onToggleStatus(row: Record<string, unknown>) {
  const next = row.status === '0' ? '1' : '0'
  await changeRoleStatus(row.roleId as number, next)
  row.status = next
  message.success(next === '0' ? '已启用' : '已停用')
}

async function remove(row: Record<string, unknown>) {
  await deleteRole(row.roleId as number)
  message.success('已删除')
  fetch()
}

// ---------- data scope ----------
const scopeModal = reactive({ show: false, loading: false, saving: false, roleId: 0, roleName: '' })
const scopeValue = ref('1')
const deptTreeData = ref<TreeOption[]>([])
const checkedDeptKeys = ref<number[]>([])

function toDeptTree(nodes: SysDept[]): TreeOption[] {
  // /system/role/deptTree 可能返回 TreeSelect 节点（id/label）或 SysDept 实体，两种都兼容
  return nodes.map((node) => {
    const raw = node as unknown as {
      id?: number
      label?: string
      deptId?: number
      deptName?: string
      children?: SysDept[]
    }
    const id = (raw.id ?? raw.deptId) as number
    return {
      key: id,
      label: raw.label || raw.deptName || String(id),
      children: raw.children?.length ? toDeptTree(raw.children) : undefined,
    }
  })
}

async function openScope(row: Record<string, unknown>) {
  scopeModal.roleId = row.roleId as number
  scopeModal.roleName = (row.roleName as string) || ''
  scopeModal.show = true
  scopeModal.loading = true
  try {
    const res = await roleDeptTree(scopeModal.roleId)
    const payload = flatPayload<{ depts?: SysDept[]; checkedKeys?: number[] }>(res)
    deptTreeData.value = toDeptTree(payload?.depts || [])
    checkedDeptKeys.value = payload?.checkedKeys || []
    const detail = await getRole(scopeModal.roleId)
    scopeValue.value = String((detail.data as Record<string, unknown>)?.dataScope ?? row.dataScope ?? '1')
  } catch {
    deptTreeData.value = []
  } finally {
    scopeModal.loading = false
  }
}

async function saveScope() {
  scopeModal.saving = true
  try {
    await updateDataScope({
      roleId: scopeModal.roleId,
      dataScope: scopeValue.value,
      deptIds: scopeValue.value === '2' ? checkedDeptKeys.value : [],
      deptCheckStrictly: false,
    } as Parameters<typeof updateDataScope>[0])
    message.success('数据权限已保存')
    scopeModal.show = false
    fetch()
  } catch {
    /* toast handled by the request layer */
  } finally {
    scopeModal.saving = false
  }
}

// ---------- assigned users ----------
const userModal = reactive({
  show: false,
  roleId: 0,
  roleName: '',
  tab: 'allocated' as 'allocated' | 'unallocated',
})
const allocated = reactive({ rows: [] as Array<Record<string, unknown>>, loading: false, query: '' })
const unallocated = reactive({ rows: [] as Array<Record<string, unknown>>, loading: false, query: '' })
const selectedUnallocated = ref<Array<string | number>>([])

async function loadAllocated() {
  allocated.loading = true
  try {
    const res = await allocatedUserList({
      roleId: userModal.roleId,
      pageNum: 1,
      pageSize: 200,
      userName: allocated.query || undefined,
    })
    allocated.rows = res.rows || []
  } finally {
    allocated.loading = false
  }
}

async function loadUnallocated() {
  unallocated.loading = true
  try {
    const res = await unallocatedUserList({
      roleId: userModal.roleId,
      pageNum: 1,
      pageSize: 200,
      userName: unallocated.query || undefined,
    })
    unallocated.rows = res.rows || []
    selectedUnallocated.value = []
  } finally {
    unallocated.loading = false
  }
}

function openUsers(row: Record<string, unknown>) {
  userModal.roleId = row.roleId as number
  userModal.roleName = (row.roleName as string) || ''
  userModal.tab = 'allocated'
  userModal.show = true
  allocated.query = ''
  unallocated.query = ''
  loadAllocated()
  loadUnallocated()
}

async function onCancelAuth(userRow: Record<string, unknown>) {
  await cancelAuthUser(userRow.userId as number, userModal.roleId)
  message.success('已取消授权')
  loadAllocated()
  loadUnallocated()
}

async function onSelectAll() {
  if (!selectedUnallocated.value.length) {
    message.warning('请先勾选用户')
    return
  }
  await selectAllAuthUser(userModal.roleId, selectedUnallocated.value as number[])
  message.success('已授权')
  loadAllocated()
  loadUnallocated()
}

async function onCancelAll() {
  const ids = allocated.rows.map((item) => item.userId as number)
  if (!ids.length) return
  await cancelAllAuthUser(userModal.roleId, ids)
  message.success('已取消全部授权')
  loadAllocated()
  loadUnallocated()
}

const userColumns: DataTableColumns<Record<string, unknown>> = [
  {
    title: '账号',
    key: 'userName',
    width: 140,
    render: (row) => h('span', { class: 'qd-mono' }, (row.userName as string) || '—'),
  },
  { title: '昵称', key: 'nickName', width: 130, render: (row) => (row.nickName as string) || '—' },
  { title: '手机号', key: 'phonenumber', width: 130, render: (row) => (row.phonenumber as string) || '—' },
]

/** 未分配用户需要复选框列才能批量授权 */
const unallocatedColumns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  { type: 'selection' },
  ...userColumns,
])

const allocatedRowKey = (row: Record<string, unknown>) => row.userId as number

const columns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  {
    title: '角色名称',
    key: 'roleName',
    minWidth: 160,
    render: (row) => h('span', { class: 'font-medium' }, (row.roleName as string) || '—'),
  },
  {
    title: '权限字符',
    key: 'roleKey',
    width: 170,
    render: (row) => h('span', { class: 'qd-mono text-[13px]' }, (row.roleKey as string) || '—'),
  },
  {
    title: '排序',
    key: 'roleSort',
    width: 80,
    render: (row) => h('span', { class: 'qd-num' }, String(row.roleSort ?? 0)),
  },
  {
    title: '数据范围',
    key: 'dataScope',
    width: 160,
    render: (row) => String(dataScopeOptions.find((item) => item.value === String(row.dataScope))?.label ?? '—'),
  },
  {
    title: '状态',
    key: 'status',
    width: 96,
    render: (row) =>
      h(StatusTag, {
        label: dict.label('sys_normal_disable', row.status as string),
        tone: row.status === '0' ? 'success' : 'default',
      }),
  },
  {
    title: '创建时间',
    key: 'createTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.createTime as string)),
  },
  {
    title: '操作',
    key: '__actions',
    width: 300,
    fixed: 'right',
    render: (row) => {
      const buttons = []
      if (auth.hasPermi('system:role:edit')) {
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
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => openScope(row) },
            { default: () => '数据权限', icon: () => h(PhShieldCheck, { size: 14 }) },
          ),
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => openUsers(row) },
            { default: () => '分配用户', icon: () => h(PhUserSwitch, { size: 14 }) },
          ),
        )
      }
      if (auth.hasPermi('system:role:remove') && Number(row.roleId) !== 1) {
        buttons.push(
          h(
            NPopconfirm,
            { onPositiveClick: () => remove(row), positiveText: '删除', negativeText: '取消' },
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
        )
      }
      return h('div', { class: 'flex items-center gap-1' }, buttons)
    },
  },
])

onMounted(() => dict.load('sys_normal_disable'))
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="角色管理"
      description="角色是权限的载体：菜单权限决定可见页面与按钮，数据权限决定能看到哪些部门的数据。"
      :count="pagination.itemCount"
    >
      <template #actions>
        <NButton v-permi="'system:role:add'" type="primary" @click="openCreate">
          <template #icon><PhPlus :size="16" /></template>
          新增角色
        </NButton>
      </template>
    </PageHeader>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="r-name">角色名称</label>
          <NInput id="r-name" v-model:value="filters.roleName" placeholder="角色名称" clearable class="w-[170px]" @keydown.enter="search" />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="r-key">权限字符</label>
          <NInput id="r-key" v-model:value="filters.roleKey" placeholder="如 admin" clearable class="w-[170px]" @keydown.enter="search" />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="r-status">状态</label>
          <NSelect id="r-status" v-model:value="filters.status" :options="statusOptions" placeholder="全部" clearable class="w-[120px]" />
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
        :scroll-x="1180"
        :max-height="'calc(100vh - 320px)'"
        size="small"
      >
        <template #empty>
          <EmptyState title="暂无角色" description="新增角色后可为其分配菜单权限与数据范围。" />
        </template>
      </NDataTable>
    </NCard>

    <!-- 新增 / 编辑 -->
    <NDrawer v-model:show="drawer.show" :width="560" placement="right">
      <NDrawerContent :title="drawer.isEdit ? '编辑角色' : '新增角色'" closable>
        <NSpin :show="drawer.loading">
          <NForm :model="model" label-placement="top">
            <div class="grid grid-cols-2 gap-x-4">
              <NFormItem label="角色名称" path="roleName">
                <NInput v-model:value="model.roleName as string" placeholder="如：数据治理员" />
              </NFormItem>
              <NFormItem label="权限字符" path="roleKey">
                <NInput v-model:value="model.roleKey as string" placeholder="如：data_governor" />
              </NFormItem>
              <NFormItem label="显示顺序" path="roleSort">
                <NInputNumber v-model:value="model.roleSort as number" :min="0" class="w-full" />
              </NFormItem>
              <NFormItem label="状态" path="status">
                <NSelect v-model:value="model.status as string" :options="statusOptions" />
              </NFormItem>
              <NFormItem label="数据范围" class="col-span-2">
                <NRadioGroup v-model:value="model.dataScope as string">
                  <NSpace vertical size="small">
                    <NRadio
                      v-for="opt in dataScopeOptions"
                      :key="String(opt.value)"
                      :value="opt.value as string"
                      :label="String(opt.label)"
                    />
                  </NSpace>
                </NRadioGroup>
                <div class="qd-caption mt-1">自定义数据权限需要在列表的「数据权限」中勾选部门。</div>
              </NFormItem>
              <NFormItem label="菜单权限" class="col-span-2">
                <div class="max-h-[260px] w-full overflow-auto rounded-md border p-2" :style="{ borderColor: 'var(--qd-border)' }">
                  <NTree
                    v-if="menuTreeOptions.length"
                    block-line
                    checkable
                    cascade
                    default-expand-all
                    :data="menuTreeOptions"
                    :checked-keys="checkedMenuKeys"
                    :indeterminate-keys="halfCheckedKeys"
                    @update:checked-keys="(keys: Array<string | number>) => (checkedMenuKeys = keys.map(Number))"
                  />
                  <div v-else class="py-4 text-center text-[12px]" :style="{ color: 'var(--qd-text-tertiary)' }">
                    暂无菜单数据
                  </div>
                </div>
              </NFormItem>
              <NFormItem label="备注" class="col-span-2">
                <NInput v-model:value="model.remark as string" type="textarea" :rows="2" placeholder="可选" />
              </NFormItem>
            </div>
          </NForm>
        </NSpin>
        <template #footer>
          <NSpace justify="end">
            <NButton @click="drawer.show = false">取消</NButton>
            <NButton type="primary" :loading="drawer.saving" @click="submit">保存</NButton>
          </NSpace>
        </template>
      </NDrawerContent>
    </NDrawer>

    <!-- 数据权限 -->
    <NModal v-model:show="scopeModal.show" preset="card" :title="`数据权限 · ${scopeModal.roleName}`" class="w-[560px]" :bordered="false">
      <NSpin :show="scopeModal.loading">
        <div class="flex flex-col gap-3">
          <NSelect v-model:value="scopeValue" :options="dataScopeOptions" />
          <div
            v-if="scopeValue === '2'"
            class="max-h-[280px] overflow-auto rounded-md border p-2"
            :style="{ borderColor: 'var(--qd-border)' }"
          >
            <NTree
              block-line
              checkable
              cascade
              default-expand-all
              :data="deptTreeData"
              :checked-keys="checkedDeptKeys"
              @update:checked-keys="(keys: Array<string | number>) => (checkedDeptKeys = keys.map(Number))"
            />
          </div>
          <p class="qd-caption">数据权限决定该角色可见的业务数据范围；仅「自定义」需要勾选具体部门。</p>
        </div>
      </NSpin>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="scopeModal.show = false">取消</NButton>
          <NButton type="primary" :loading="scopeModal.saving" @click="saveScope">保存</NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 分配用户 -->
    <NModal v-model:show="userModal.show" preset="card" :title="`分配用户 · ${userModal.roleName}`" class="w-[760px]" :bordered="false">
      <NTabs v-model:value="userModal.tab" type="line" animated>
        <NTabPane name="allocated" :tab="`已分配（${allocated.rows.length}）`">
          <div class="mb-2 flex items-center gap-2">
            <NInput v-model:value="allocated.query" placeholder="按账号搜索" clearable class="w-[180px]" @keydown.enter="loadAllocated" />
            <NButton secondary size="small" @click="loadAllocated">查询</NButton>
            <NButton size="small" quaternary @click="loadAllocated">
              <template #icon><PhArrowsClockwise :size="14" /></template>
            </NButton>
            <NPopconfirm class="ml-auto" @positive-click="onCancelAll" positive-text="取消全部" negative-text="返回">
              <template #trigger>
                <NButton size="small" type="error" secondary :disabled="!allocated.rows.length">批量取消授权</NButton>
              </template>
              将取消该角色下全部 {{ allocated.rows.length }} 个用户的授权？
            </NPopconfirm>
          </div>
          <NSpin :show="allocated.loading">
            <NDataTable
              :columns="[
                ...userColumns,
                {
                  title: '操作',
                  key: '__op',
                  width: 110,
                  render: (row: Record<string, unknown>) =>
                    h(
                      NButton,
                      { size: 'tiny', quaternary: true, type: 'error', onClick: () => onCancelAuth(row) },
                      { default: () => '取消授权' },
                    ),
                },
              ]"
              :data="allocated.rows"
              :row-key="allocatedRowKey"
              size="small"
              :max-height="360"
            />
          </NSpin>
        </NTabPane>

        <NTabPane name="unallocated" tab="未分配">
          <div class="mb-2 flex items-center gap-2">
            <NInput v-model:value="unallocated.query" placeholder="按账号搜索" clearable class="w-[180px]" @keydown.enter="loadUnallocated" />
            <NButton secondary size="small" @click="loadUnallocated">查询</NButton>
            <NButton class="ml-auto" size="small" type="primary" :disabled="!selectedUnallocated.length" @click="onSelectAll">
              授权所选（{{ selectedUnallocated.length }}）
            </NButton>
          </div>
          <NSpin :show="unallocated.loading">
            <NDataTable
              :columns="unallocatedColumns"
              :data="unallocated.rows"
              :row-key="allocatedRowKey"
              size="small"
              :max-height="360"
              @update:checked-row-keys="(keys: Array<string | number>) => (selectedUnallocated = keys)"
            >
              <template #empty>
                <EmptyState compact title="没有可分配的用户" description="所有用户都已拥有该角色。" />
              </template>
            </NDataTable>
          </NSpin>
        </NTabPane>
      </NTabs>
    </NModal>
  </div>
</template>
