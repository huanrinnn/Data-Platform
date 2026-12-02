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
  NSpace,
  NSpin,
  NTreeSelect,
  useMessage,
  type DataTableColumns,
  type TreeSelectOption,
} from 'naive-ui'
import { PhPlus, PhPencilSimple, PhTrash, PhArrowsClockwise, PhMagnifyingGlass } from '@phosphor-icons/vue'
import EmptyState from '@/components/EmptyState.vue'
import { useAuthStore } from '@/stores/auth'
import type { CatApi, CatNode } from '@/api/att/cat'
import { formatDateTime } from '@/utils/format'

/**
 * 类目维护面板（内容区，可嵌进抽屉，也可单独当页面用）。
 *
 * 设计原则：类目的入口跟着使用处走 —— 每个业务列表页右上角一个「管理类目」按钮，
 * 点开抽屉就是这块内容，保存后立即刷新该页的类目下拉。
 * 所以这里不带页头/标题栏，标题由外层（抽屉或页面）给。
 */
const props = defineProps<{
  api: CatApi
  /** 权限码前缀，例如 'att:cleanCat' */
  perms: { add: string; edit: string; remove: string }
  /** 类目承载的业务对象名称，用于提示语（数据同步任务 / 数据元 / 清洗规则…） */
  taskLabel?: string
  /** 是否显示顶部工具条（关键词、展开/收起），抽屉里默认显示 */
  showToolbar?: boolean
  /**
   * 新建类目时附带的"作用域"字段（如任务类目需要 projectId/projectCode）。
   * 任务类目表是项目隔离的，后端要求必填，所以由使用页面从当前项目带过来。
   */
  scope?: () => Record<string, unknown>
}>()

const emit = defineEmits<{ (e: 'changed'): void }>()

const message = useMessage()
const auth = useAuthStore()

const flatRows = ref<CatNode[]>([])
const loading = ref(false)
const errorText = ref('')
const keyword = ref('')
const expandedKeys = ref<number[]>([])

const drawer = reactive({ show: false, isEdit: false, saving: false })
const model = reactive<CatNode>({ name: '', code: '', sortOrder: 0, description: '', parentId: 0 })
const parentOptions = ref<TreeSelectOption[]>([])

/** 后端 list 返回扁平数组，前端按 parentId 组树 */
function buildTree(list: CatNode[], parentId = 0): CatNode[] {
  return list
    .filter((item) => (item.parentId ?? 0) === parentId)
    .map((item) => {
      const children = buildTree(list, item.id as number)
      return children.length ? { ...item, children } : { ...item, children: undefined }
    })
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
}

const filteredFlat = computed(() => {
  const kw = keyword.value.trim()
  if (!kw) return flatRows.value
  return flatRows.value.filter((item) => (item.name || '').includes(kw) || (item.code || '').includes(kw))
})

const treeRows = computed(() => buildTree(filteredFlat.value))

function collectKeys(nodes: CatNode[]): number[] {
  return nodes.flatMap((node) => [node.id as number, ...(node.children?.length ? collectKeys(node.children) : [])])
}

async function load() {
  loading.value = true
  errorText.value = ''
  try {
    const res = await props.api.list()
    flatRows.value = res.data || []
    expandedKeys.value = collectKeys(buildTree(flatRows.value))
    emit('changed')
  } catch (error) {
    flatRows.value = []
    errorText.value = (error as Error)?.message || '加载失败'
  } finally {
    loading.value = false
  }
}

const rowKey = (row: CatNode) => row.id as number

function onExpandedChange(keys: Array<string | number>) {
  expandedKeys.value = keys.map(Number)
}

/** 上级类目下拉：排除自身及其子孙，避免形成环 */
function toParentOptions(nodes: CatNode[], excludeId?: number): TreeSelectOption[] {
  return nodes
    .filter((node) => node.id !== excludeId)
    .map((node) => ({
      key: node.id as number,
      label: node.name || String(node.id),
      children: node.children?.length ? toParentOptions(node.children, excludeId) : undefined,
    }))
}

async function openCreate(parent?: CatNode) {
  drawer.isEdit = false
  Object.assign(model, {
    id: undefined,
    name: '',
    code: '',
    sortOrder: 0,
    description: '',
    parentId: parent?.id ?? 0,
  })
  parentOptions.value = [{ key: 0, label: '顶级类目' }, ...toParentOptions(treeRows.value)]
  drawer.show = true
}

async function openEdit(row: CatNode) {
  drawer.isEdit = true
  drawer.saving = false
  Object.assign(model, { ...row, children: undefined })
  parentOptions.value = [{ key: 0, label: '顶级类目' }, ...toParentOptions(treeRows.value, row.id)]
  drawer.show = true
}

async function submit() {
  const name = (model.name || '').trim()
  if (!name) {
    message.warning('请填写类目名称')
    return
  }
  drawer.saving = true
  try {
    // 名称查重：只有任务类目接口提供 nameUsed，其它类目没有这个方法（后端也没这个端点）
    if (props.api.nameUsed) {
      const used = await props.api.nameUsed(name, model.id).catch(() => null)
      if (used?.data === true) {
        message.warning(`已存在同名类目「${name}」`)
        return
      }
    }
    const payload: CatNode = { ...model, name, ...(drawer.isEdit ? {} : props.scope?.() || {}) }
    if (drawer.isEdit) await props.api.update(payload)
    else await props.api.add(payload)
    message.success(drawer.isEdit ? '已保存' : '已创建')
    drawer.show = false
    await load()
    emit('changed')
  } catch {
    /* 错误提示由请求层统一处理 */
  } finally {
    drawer.saving = false
  }
}

async function remove(row: CatNode) {
  try {
    // 类目下仍有任务时后端会拒绝，这里先探测给出明确提示（部分类目没有这个方法，跳过）
    if (props.api.hasTask) {
      const occupied = await props.api.hasTask(row.id as number).catch(() => null)
      if (occupied?.data === true) {
        message.warning(`该 ${props.taskLabel || '业务对象'} 类目下仍有任务，请先迁移或删除任务`)
        return
      }
    }
    await props.api.remove(row.id as number)
    message.success('已删除')
    await load()
    emit('changed')
  } catch {
    /* 错误提示由请求层统一处理 */
  }
}

const columns = computed<DataTableColumns<CatNode>>(() => [
  {
    title: '类目名称',
    key: 'name',
    minWidth: 200,
    render: (row) => h('span', { class: 'font-medium' }, row.name || '—'),
  },
  {
    title: '编码',
    key: 'code',
    width: 120,
    render: (row) => h('span', { class: 'qd-mono text-[13px]' }, row.code || '—'),
  },
  {
    title: '排序',
    key: 'sortOrder',
    width: 80,
    render: (row) => h('span', { class: 'qd-num' }, String(row.sortOrder ?? 0)),
  },
  {
    title: '描述',
    key: 'description',
    minWidth: 180,
    ellipsis: { tooltip: true },
    render: (row) => row.description || '—',
  },
  {
    title: '创建时间',
    key: 'createTime',
    width: 160,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.createTime)),
  },
  {
    title: '操作',
    key: '__actions',
    width: 190,
    fixed: 'right',
    render: (row) => {
      const buttons = []
      if (auth.hasPermi(props.perms.add)) {
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openCreate(row) },
            { default: () => '新增下级', icon: () => h(PhPlus, { size: 14 }) },
          ),
        )
      }
      if (auth.hasPermi(props.perms.edit)) {
        buttons.push(
          h(
            NButton,
            { size: 'tiny', quaternary: true, onClick: () => openEdit(row) },
            { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) },
          ),
        )
      }
      if (auth.hasPermi(props.perms.remove)) {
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
              default: () => `确认删除类目「${row.name}」？存在子类目或任务时无法删除。`,
            },
          ),
        )
      }
      return h('div', { className: 'flex items-center gap-1' }, buttons)
    },
  },
])

onMounted(load)

defineExpose({ reload: load })
</script>

<template>
  <div class="flex flex-col gap-3">
    <div v-if="props.showToolbar !== false" class="flex flex-wrap items-end gap-2">
      <div class="flex flex-col gap-1">
        <label class="qd-caption" for="cat-kw">关键词</label>
        <NInput id="cat-kw" v-model:value="keyword" placeholder="名称 / 编码" clearable class="w-[200px]" />
      </div>
      <NButton type="primary" secondary @click="expandedKeys = collectKeys(treeRows)">
        <template #icon><PhMagnifyingGlass :size="16" /></template>
        应用筛选并展开
      </NButton>
      <NButton @click="expandedKeys = []">全部收起</NButton>
      <NButton secondary :loading="loading" class="ml-auto" @click="load">
        <template #icon><PhArrowsClockwise :size="16" /></template>
        刷新
      </NButton>
      <NButton v-permi="perms.add" type="primary" @click="openCreate()">
        <template #icon><PhPlus :size="16" /></template>
        新增类目
      </NButton>
    </div>

    <div
      v-if="errorText"
      class="rounded-md px-3 py-2 text-[13px]"
      :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
    >
      {{ errorText }}
      <NButton text type="primary" size="tiny" class="ml-2" @click="load">重试</NButton>
    </div>

    <NSpin :show="loading">
      <NDataTable
        :columns="columns"
        :data="treeRows"
        :expanded-row-keys="expandedKeys"
        :row-key="rowKey"
        :scroll-x="900"
        max-height="52vh"
        size="small"
        @update:expanded-row-keys="onExpandedChange"
      >
        <template #empty>
          <EmptyState title="还没有类目" :description="`新增类目后可在创建${taskLabel || '业务对象'}时选择。`">
            <NButton v-if="auth.hasPermi(perms.add)" size="small" type="primary" @click="openCreate()">
              <template #icon><PhPlus :size="14" /></template>
              新增类目
            </NButton>
          </EmptyState>
        </template>
      </NDataTable>
    </NSpin>

    <NDrawer v-model:show="drawer.show" :width="460" placement="right">
      <NDrawerContent :title="drawer.isEdit ? '编辑类目' : '新增类目'" closable>
        <NForm :model="model" label-placement="top">
          <NFormItem label="上级类目">
            <NTreeSelect
              v-model:value="model.parentId as number"
              :options="parentOptions"
              placeholder="默认为顶级类目"
              clearable
            />
          </NFormItem>
          <NFormItem label="类目名称">
            <NInput v-model:value="model.name as string" placeholder="如：订单域" />
          </NFormItem>
          <NFormItem label="编码">
            <NInput v-model:value="model.code as string" placeholder="可选，如 A01" />
          </NFormItem>
          <NFormItem label="排序">
            <NInputNumber v-model:value="model.sortOrder as number" :min="0" class="w-full" />
          </NFormItem>
          <NFormItem label="描述">
            <NInput v-model:value="model.description as string" type="textarea" :rows="3" placeholder="可选" />
          </NFormItem>
        </NForm>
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
