<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NForm,
  NFormItem,
  NInput,
  NInputNumber,
  NModal,
  NPopconfirm,
  NSelect,
  NSpace,
  NSpin,
  useMessage,
  type DataTableColumns,
  type SelectOption,
} from 'naive-ui'
import { PhPlus, PhArrowsClockwise, PhArrowsOutLineVertical, PhPencilSimple, PhTrash } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import StatusTag from '@/components/StatusTag.vue'
import { useAuthStore } from '@/stores/auth'
import { useDictStore } from '@/stores/dict'
import { addDept, deleteDept, listDept, updateDept, type SysDept } from '@/api/system/dept'
import { formatDateTime } from '@/utils/format'

const message = useMessage()
const auth = useAuthStore()
const dict = useDictStore()

const rows = ref<SysDept[]>([])
const loading = ref(false)
const errorText = ref('')
const expandedKeys = ref<number[]>([])
const statusOptions = ref<SelectOption[]>([])

const modal = reactive({
  show: false,
  saving: false,
  isEdit: false,
  model: {
    deptId: undefined as number | undefined,
    parentId: 0 as number | undefined,
    deptName: '',
    orderNum: 0,
    leader: '',
    phone: '',
    email: '',
    status: '0',
  } as SysDept,
})

/** Flat list from /system/dept/list -> tree for the table. */
function buildTree(list: SysDept[], parentId = 0): SysDept[] {
  return list
    .filter((item) => (item.parentId ?? 0) === parentId)
    .map((item) => {
      const children = buildTree(list, item.deptId as number)
      return children.length ? { ...item, children } : { ...item }
    })
    .sort((a, b) => (a.orderNum ?? 0) - (b.orderNum ?? 0))
}

const treeRows = computed(() => buildTree(rows.value))

const rowKey = (row: SysDept) => row.deptId as number

function onExpandedChange(keys: Array<string | number>) {
  expandedKeys.value = keys.map((key) => Number(key))
}

function collectKeys(nodes: SysDept[]): number[] {
  return nodes.flatMap((node) => [node.deptId as number, ...(node.children?.length ? collectKeys(node.children) : [])])
}

function toggleExpand() {
  expandedKeys.value = expandedKeys.value.length ? [] : collectKeys(treeRows.value)
}

async function load() {
  loading.value = true
  errorText.value = ''
  try {
    const res = await listDept()
    rows.value = res.data || []
    expandedKeys.value = collectKeys(treeRows.value)
  } catch (error) {
    rows.value = []
    errorText.value = (error as Error)?.message || '加载失败'
  } finally {
    loading.value = false
  }
}

function openCreate(parent?: SysDept) {
  modal.isEdit = false
  modal.model = {
    deptId: undefined,
    parentId: parent?.deptId ?? 0,
    deptName: '',
    orderNum: 0,
    leader: '',
    phone: '',
    email: '',
    status: '0',
  }
  modal.show = true
}

function openEdit(row: SysDept) {
  modal.isEdit = true
  modal.model = { ...row, children: undefined }
  modal.show = true
}

async function submit() {
  if (!modal.model.deptName?.trim()) {
    message.warning('请输入部门名称')
    return
  }
  modal.saving = true
  try {
    const payload: SysDept = { ...modal.model, deptName: modal.model.deptName.trim() }
    if (modal.isEdit) await updateDept(payload)
    else await addDept(payload)
    message.success(modal.isEdit ? '已保存' : '已创建部门')
    modal.show = false
    load()
  } catch {
    /* toast from request layer */
  } finally {
    modal.saving = false
  }
}

async function remove(row: SysDept) {
  try {
    await deleteDept(row.deptId as number)
    message.success('已删除')
    load()
  } catch {
    /* toast from request layer */
  }
}

const columns = computed<DataTableColumns<SysDept>>(() => [
  {
    title: '部门名称',
    key: 'deptName',
    minWidth: 220,
    render: (row) => h('span', { class: 'font-medium' }, row.deptName || '—'),
  },
  {
    title: '排序',
    key: 'orderNum',
    width: 80,
    render: (row) => h('span', { class: 'qd-num' }, row.orderNum ?? 0),
  },
  {
    title: '负责人',
    key: 'leader',
    width: 130,
    render: (row) => row.leader || '—',
  },
  {
    title: '联系电话',
    key: 'phone',
    width: 140,
    render: (row) => h('span', { class: 'qd-num' }, row.phone || '—'),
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
    key: 'action',
    width: 170,
    fixed: 'right',
    render: (row) => {
      const actions = []
      if (auth.hasPermi('system:dept:add')) {
        actions.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openCreate(row) },
            { default: () => '新增下级', icon: () => h(PhPlus, { size: 14 }) },
          ),
        )
      }
      if (auth.hasPermi('system:dept:edit')) {
        actions.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => openEdit(row) },
            { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) },
          ),
        )
      }
      if (auth.hasPermi('system:dept:remove')) {
        actions.push(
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
              default: () => `确认删除「${row.deptName}」？存在下级部门或已分配用户时后端会拒绝。`,
            },
          ),
        )
      }
      return h('div', { class: 'flex items-center gap-1' }, actions)
    },
  },
])

onMounted(async () => {
  await dict.load('sys_normal_disable')
  statusOptions.value = (dict.cache.get('sys_normal_disable') || []).map((item) => ({
    label: item.dictLabel || '',
    value: item.dictValue || '',
  }))
  load()
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="部门管理"
      description="组织结构是数据权限与用户归属的基础；停用部门不会删除历史归属关系。"
      :count="rows.length"
    >
      <template #actions>
        <NButton secondary @click="toggleExpand">
          <template #icon><PhArrowsOutLineVertical :size="16" /></template>
          {{ expandedKeys.length ? '全部收起' : '全部展开' }}
        </NButton>
        <NButton secondary @click="load">
          <template #icon><PhArrowsClockwise :size="16" /></template>
          刷新
        </NButton>
        <NButton v-permi="'system:dept:add'" type="primary" @click="openCreate()">
          <template #icon><PhPlus :size="16" /></template>
          新增部门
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

    <NCard size="small" class="min-h-0 flex-1">
      <NSpin :show="loading">
        <NDataTable
          :columns="columns"
          :data="treeRows"
          :expanded-row-keys="expandedKeys"
          :row-key="rowKey"
          :scroll-x="1020"
          size="small"
          @update:expanded-row-keys="onExpandedChange"
        />
      </NSpin>
    </NCard>

    <NModal v-model:show="modal.show" preset="card" :title="modal.isEdit ? '编辑部门' : '新增部门'" class="w-[480px]" :bordered="false">
      <NForm label-placement="top">
        <div class="grid grid-cols-2 gap-x-4">
          <NFormItem label="上级部门" class="col-span-2">
            <NInput :value="modal.model.parentId ? String(modal.model.parentId) : '根部门'" disabled />
          </NFormItem>
          <NFormItem label="部门名称" class="col-span-2">
            <NInput v-model:value="modal.model.deptName" placeholder="例如：数据治理部" />
          </NFormItem>
          <NFormItem label="显示排序">
            <NInputNumber v-model:value="modal.model.orderNum" :min="0" class="w-full" />
          </NFormItem>
          <NFormItem label="状态">
            <NSelect v-model:value="modal.model.status" :options="statusOptions" />
          </NFormItem>
          <NFormItem label="负责人">
            <NInput v-model:value="modal.model.leader" placeholder="可选" />
          </NFormItem>
          <NFormItem label="联系电话">
            <NInput v-model:value="modal.model.phone" placeholder="可选" />
          </NFormItem>
          <NFormItem label="邮箱" class="col-span-2">
            <NInput v-model:value="modal.model.email" placeholder="可选" />
          </NFormItem>
        </div>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="modal.show = false">取消</NButton>
          <NButton type="primary" :loading="modal.saving" @click="submit">保存</NButton>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>
