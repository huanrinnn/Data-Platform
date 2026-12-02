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
  NRadio,
  NRadioGroup,
  NSelect,
  NSpace,
  NSpin,
  NTag,
  NTreeSelect,
  useMessage,
  type DataTableColumns,
  type SelectOption,
  type TreeSelectOption,
} from 'naive-ui'
import { PhPlus, PhPencilSimple, PhTrash, PhMagnifyingGlass, PhArrowsClockwise } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import StatusTag from '@/components/StatusTag.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useAuthStore } from '@/stores/auth'
import { useDictStore } from '@/stores/dict'
import {
  addMenu,
  deleteMenu,
  getMenu,
  listMenu,
  menuTreeselect,
  updateMenu,
  type SysMenu,
} from '@/api/system/menu'
import { resolveIcon } from '@/utils/icon'
import { formatDateTime } from '@/utils/format'

const message = useMessage()
const auth = useAuthStore()
const dict = useDictStore()

const flatRows = ref<SysMenu[]>([])
const loading = ref(false)
const errorText = ref('')
const expandedKeys = ref<number[]>([])
const filters = reactive({ menuName: '', status: null as string | null })

const statusOptions = computed<SelectOption[]>(() =>
  (dict.cache.get('sys_normal_disable') || []).map((item) => ({ label: item.dictLabel || '', value: item.dictValue || '' })),
)

/** /system/menu/list returns a flat list; assemble the tree for the table. */
function buildTree(list: SysMenu[], parentId = 0): SysMenu[] {
  return list
    .filter((item) => (item.parentId ?? 0) === parentId)
    .map((item) => {
      const children = buildTree(list, item.menuId as number)
      return children.length ? { ...item, children } : { ...item, children: undefined }
    })
    .sort((a, b) => (a.orderNum ?? 0) - (b.orderNum ?? 0))
}

/** Filtering happens on the flat list so a matching child is still reachable. */
const filteredFlat = computed(() => {
  const name = filters.menuName.trim()
  const status = filters.status
  if (!name && !status) return flatRows.value
  return flatRows.value.filter((item) => {
    const nameHit = !name || (item.menuName || '').includes(name)
    const statusHit = !status || item.status === status
    return nameHit && statusHit
  })
})

const treeRows = computed(() => buildTree(filteredFlat.value))

function collectKeys(nodes: SysMenu[]): number[] {
  return nodes.flatMap((node) => [
    node.menuId as number,
    ...(node.children?.length ? collectKeys(node.children) : []),
  ])
}

async function load() {
  loading.value = true
  errorText.value = ''
  try {
    const res = await listMenu()
    flatRows.value = res.data || []
    expandedKeys.value = collectKeys(buildTree(flatRows.value))
  } catch (error) {
    flatRows.value = []
    errorText.value = (error as Error)?.message || '加载失败'
  } finally {
    loading.value = false
  }
}

const rowKey = (row: SysMenu) => row.menuId as number

function onExpandedChange(keys: Array<string | number>) {
  expandedKeys.value = keys.map(Number)
}

// ---------- form ----------
const drawer = reactive({ show: false, isEdit: false, loading: false, saving: false })
const parentOptions = ref<TreeSelectOption[]>([])
const model = reactive<SysMenu>({
  menuId: undefined,
  parentId: 0,
  menuType: 'M',
  menuName: '',
  orderNum: 0,
  path: '',
  component: '',
  routeName: '',
  perms: '',
  icon: '',
  isFrame: '1',
  isCache: '0',
  visible: '0',
  status: '0',
})

const isDirectory = computed(() => model.menuType === 'M')
const isButton = computed(() => model.menuType === 'F')

const yesNoVisible: SelectOption[] = [
  { label: '显示', value: '0' },
  { label: '隐藏', value: '1' },
]

function toParentOptions(nodes: Array<{ id: number; label: string; children?: unknown[] }>): TreeSelectOption[] {
  return nodes.map((node) => ({
    key: node.id,
    label: node.label,
    children: node.children?.length
      ? toParentOptions(node.children as Array<{ id: number; label: string; children?: unknown[] }>)
      : undefined,
  }))
}

async function loadParentOptions() {
  try {
    const res = await menuTreeselect()
    parentOptions.value = [
      { key: 0, label: '主类目（顶级）' },
      ...toParentOptions((res.data || []) as unknown as Array<{ id: number; label: string }>),
    ]
  } catch {
    parentOptions.value = [{ key: 0, label: '主类目（顶级）' }]
  }
}

function resetModel(parentId = 0, menuType: SysMenu['menuType'] = 'M') {
  Object.assign(model, {
    menuId: undefined,
    parentId,
    menuType,
    menuName: '',
    orderNum: 0,
    path: '',
    component: '',
    routeName: '',
    perms: '',
    icon: '',
    isFrame: '1',
    isCache: '0',
    visible: '0',
    status: '0',
  })
}

async function openCreate(parent?: SysMenu) {
  drawer.isEdit = false
  // Creating under a menu node defaults to a button, under a directory to a menu
  const defaultType: SysMenu['menuType'] = parent ? (parent.menuType === 'M' ? 'C' : 'F') : 'M'
  resetModel(parent?.menuId ?? 0, defaultType)
  drawer.show = true
  await loadParentOptions()
}

async function openEdit(row: SysMenu) {
  drawer.isEdit = true
  drawer.show = true
  drawer.loading = true
  try {
    const res = await getMenu(row.menuId as number)
    resetModel()
    Object.assign(model, res.data || row)
    await loadParentOptions()
  } finally {
    drawer.loading = false
  }
}

async function submit() {
  if (!model.menuName?.trim()) {
    message.warning('请填写菜单名称')
    return
  }
  if (model.isFrame === '0' && model.path && !/^https?:\/\//.test(model.path)) {
    message.warning('作为外链时，路由地址必须以 http(s):// 开头')
    return
  }
  drawer.saving = true
  try {
    const payload: SysMenu = { ...model, menuName: model.menuName.trim() }
    if (drawer.isEdit) await updateMenu(payload)
    else await addMenu(payload)
    message.success(drawer.isEdit ? '已保存' : '已创建')
    drawer.show = false
    load()
  } catch {
    /* toast handled by the request layer */
  } finally {
    drawer.saving = false
  }
}

async function remove(row: SysMenu) {
  try {
    await deleteMenu(row.menuId as number)
    message.success('已删除')
    load()
  } catch {
    /* backend answers code 601 when children or role references exist */
  }
}

const typeMeta: Record<string, { label: string; type: 'default' | 'info' | 'success' }> = {
  M: { label: '目录', type: 'info' },
  C: { label: '菜单', type: 'success' },
  F: { label: '按钮', type: 'default' },
}

const columns = computed<DataTableColumns<SysMenu>>(() => [
  {
    title: '菜单名称',
    key: 'menuName',
    minWidth: 220,
    render: (row) => {
      const icon = resolveIcon(row.icon)
      return h('div', { class: 'flex items-center gap-2' }, [
        h(icon, { size: 15, style: 'color: var(--qd-text-tertiary)' }),
        h('span', { class: 'font-medium' }, row.menuName || '—'),
      ])
    },
  },
  {
    title: '类型',
    key: 'menuType',
    width: 90,
    render: (row) => {
      const meta = typeMeta[row.menuType || 'C'] || typeMeta.C
      return h(NTag, { size: 'small', bordered: false, type: meta.type }, { default: () => meta.label })
    },
  },
  {
    title: '排序',
    key: 'orderNum',
    width: 76,
    render: (row) => h('span', { class: 'qd-num' }, String(row.orderNum ?? 0)),
  },
  {
    title: '权限标识',
    key: 'perms',
    minWidth: 190,
    render: (row) => h('span', { class: 'qd-mono text-[12px]' }, row.perms || '—'),
  },
  {
    title: '组件路径',
    key: 'component',
    minWidth: 200,
    ellipsis: { tooltip: true },
    render: (row) => h('span', { class: 'qd-mono text-[12px]' }, row.component || '—'),
  },
  {
    title: '路由地址',
    key: 'path',
    width: 140,
    ellipsis: { tooltip: true },
    render: (row) => h('span', { class: 'qd-mono text-[12px]' }, row.path || '—'),
  },
  {
    title: '状态',
    key: 'status',
    width: 96,
    render: (row) =>
      h(StatusTag, {
        label: dict.label('sys_normal_disable', row.status),
        tone: row.status === '0' ? 'success' : 'default',
      }),
  },
  {
    title: '创建时间',
    key: 'createTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.createTime)),
  },
  {
    title: '操作',
    key: '__actions',
    width: 190,
    fixed: 'right',
    render: (row) => {
      const buttons = []
      if (auth.hasPermi('system:menu:add') && row.menuType !== 'F') {
        buttons.push(
          h(NButton, { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openCreate(row) }, {
            default: () => '新增下级',
            icon: () => h(PhPlus, { size: 14 }),
          }),
        )
      }
      if (auth.hasPermi('system:menu:edit')) {
        buttons.push(
          h(NButton, { size: 'tiny', quaternary: true, onClick: () => openEdit(row) }, {
            default: () => '编辑',
            icon: () => h(PhPencilSimple, { size: 14 }),
          }),
        )
      }
      if (auth.hasPermi('system:menu:remove')) {
        buttons.push(
          h(NPopconfirm, { onPositiveClick: () => remove(row), positiveText: '删除', negativeText: '取消' }, {
            trigger: () =>
              h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, {
                default: () => '删除',
                icon: () => h(PhTrash, { size: 14 }),
              }),
            default: () => `确认删除「${row.menuName}」？存在子菜单或被角色引用时后端会拒绝。`,
          }),
        )
      }
      return h('div', { class: 'flex items-center gap-1' }, buttons)
    },
  },
])

onMounted(async () => {
  await dict.load('sys_normal_disable')
  load()
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="菜单管理"
      description="菜单表同时决定导航结构和权限点：目录/菜单影响侧边栏，按钮类型只产出权限码供 v-permi 使用。"
      :count="flatRows.length"
    >
      <template #actions>
        <NButton secondary :loading="loading" @click="load">
          <template #icon><PhArrowsClockwise :size="16" /></template>
          刷新
        </NButton>
        <NButton v-permi="'system:menu:add'" type="primary" @click="openCreate()">
          <template #icon><PhPlus :size="16" /></template>
          新增菜单
        </NButton>
      </template>
    </PageHeader>

    <NCard size="small">
      <div class="flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="m-name">菜单名称</label>
          <NInput id="m-name" v-model:value="filters.menuName" placeholder="菜单名称" clearable class="w-[190px]" />
        </div>
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="m-status">状态</label>
          <NSelect id="m-status" v-model:value="filters.status" :options="statusOptions" placeholder="全部" clearable class="w-[120px]" />
        </div>
        <NButton type="primary" secondary @click="expandedKeys = collectKeys(treeRows)">
          <template #icon><PhMagnifyingGlass :size="16" /></template>
          应用筛选并展开
        </NButton>
        <NButton @click="expandedKeys = []">全部收起</NButton>
        <span class="qd-caption ml-auto">菜单列表不分页，筛选在本地完成</span>
      </div>
    </NCard>

    <div
      v-if="errorText"
      class="rounded-md px-3 py-2 text-[13px]"
      :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
    >
      {{ errorText }}
      <NButton text type="primary" size="tiny" class="ml-2" @click="load">重试</NButton>
    </div>

    <NCard size="small" class="min-h-0 flex-1">
      <NSpin :show="loading">
        <NDataTable
          :columns="columns"
          :data="treeRows"
          :expanded-row-keys="expandedKeys"
          :row-key="rowKey"
          :scroll-x="1420"
          size="small"
          @update:expanded-row-keys="onExpandedChange"
        >
          <template #empty>
            <EmptyState title="没有匹配的菜单" description="调整筛选条件，或新增第一个菜单。" />
          </template>
        </NDataTable>
      </NSpin>
    </NCard>

    <NDrawer v-model:show="drawer.show" :width="560" placement="right">
      <NDrawerContent :title="drawer.isEdit ? '编辑菜单' : '新增菜单'" closable>
        <NSpin :show="drawer.loading">
          <NForm :model="model" label-placement="top">
            <div class="grid grid-cols-2 gap-x-4">
              <NFormItem label="上级菜单" class="col-span-2">
                <NTreeSelect
                  v-model:value="model.parentId as number"
                  :options="parentOptions"
                  placeholder="选择上级菜单"
                  filterable
                  default-expand-all
                />
              </NFormItem>

              <NFormItem label="菜单类型" class="col-span-2">
                <NRadioGroup v-model:value="model.menuType as string">
                  <NSpace>
                    <NRadio value="M" label="目录" />
                    <NRadio value="C" label="菜单" />
                    <NRadio value="F" label="按钮" />
                  </NSpace>
                </NRadioGroup>
              </NFormItem>

              <NFormItem label="菜单名称" class="col-span-2">
                <NInput v-model:value="model.menuName as string" placeholder="展示在侧边栏或用于按钮命名" />
              </NFormItem>

              <NFormItem label="显示排序">
                <NInputNumber v-model:value="model.orderNum as number" :min="0" class="w-full" />
              </NFormItem>

              <NFormItem v-if="!isButton" label="图标">
                <NInput v-model:value="model.icon as string" placeholder="如 user-3-line" />
              </NFormItem>

              <NFormItem v-if="!isButton" label="路由地址">
                <NInput v-model:value="model.path as string" placeholder="如 user；外链需 http(s)://" />
              </NFormItem>

              <NFormItem v-if="!isDirectory && !isButton" label="组件路径">
                <NInput v-model:value="model.component as string" placeholder="如 sys/system/user/index" />
              </NFormItem>

              <NFormItem v-if="!isDirectory && !isButton" label="路由名称">
                <NInput v-model:value="model.routeName as string" placeholder="可选，用于 keep-alive" />
              </NFormItem>

              <NFormItem v-if="!isDirectory" label="权限标识" :class="isButton ? 'col-span-2' : ''">
                <NInput v-model:value="model.perms as string" placeholder="如 system:user:list" />
              </NFormItem>

              <NFormItem v-if="!isButton" label="是否外链">
                <NSelect
                  v-model:value="model.isFrame as string"
                  :options="[{ label: '否', value: '1' }, { label: '是', value: '0' }]"
                />
              </NFormItem>
              <NFormItem v-if="!isDirectory && !isButton" label="是否缓存">
                <NSelect
                  v-model:value="model.isCache as string"
                  :options="[{ label: '缓存', value: '0' }, { label: '不缓存', value: '1' }]"
                />
              </NFormItem>
              <NFormItem v-if="!isButton" label="显示状态">
                <NSelect v-model:value="model.visible as string" :options="yesNoVisible" />
              </NFormItem>
              <NFormItem label="菜单状态">
                <NSelect v-model:value="model.status as string" :options="statusOptions" />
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
  </div>
</template>
