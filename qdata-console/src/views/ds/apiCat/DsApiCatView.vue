<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue'
import {
  NButton,
  NCard,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NInput,
  NPopconfirm,
  NSpace,
  NTag,
  useMessage,
  type DataTableColumns,
} from 'naive-ui'
import { PhArrowsClockwise, PhPencilSimple, PhPlus, PhTrash } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import { apiCatApi, type CatNode } from '@/api/att/cat'
import { useRouter } from 'vue-router'
import { formatDateTime } from '@/utils/format'

/**
 * 数据服务 · 服务项目（API 分类）
 *
 * 后端类目是扁平表，这里按「代码 + 名称 + 说明」维护；
 * API 编辑页的分类下拉直接取这里的数据。
 */
const message = useMessage()
const router = useRouter()
const rows = ref<CatNode[]>([])
const loading = ref(false)
const errorText = ref('')

async function fetch() {
  loading.value = true
  errorText.value = ''
  try {
    const res = await apiCatApi.list()
    rows.value = res.data || []
  } catch (error) {
    rows.value = []
    errorText.value = (error as Error)?.message || '加载类目失败'
  } finally {
    loading.value = false
  }
}

const editor = reactive({
  show: false,
  saving: false,
  id: null as number | null,
  name: '',
  description: '',
})

function openCreate() {
  editor.id = null
  editor.name = ''
  editor.description = ''
  editor.show = true
}

function openEdit(row: CatNode) {
  editor.id = row.id ?? null
  editor.name = row.name || ''
  editor.description = row.description || ''
  editor.show = true
}

async function save() {
  if (!editor.name.trim()) return message.warning('请填写类目名称')
  editor.saving = true
  try {
    const payload = {
      id: editor.id ?? undefined,
      name: editor.name.trim(),
      // 后端建类目会直接 parentId.longValue()，null 会 NPE；编码由后端按 A01/A02 自动生成
      parentId: 0,
      sortOrder: 0,
      validFlag: true,
      description: editor.description || undefined,
    }
    if (editor.id) await apiCatApi.update(payload)
    else await apiCatApi.add(payload)
    message.success(editor.id ? '已保存' : '已创建')
    editor.show = false
    fetch()
  } catch (error) {
    message.error((error as Error)?.message || '保存失败')
  } finally {
    editor.saving = false
  }
}

async function remove(row: CatNode) {
  if (!row.id) return
  try {
    await apiCatApi.remove(row.id)
    message.success('已删除')
    fetch()
  } catch (error) {
    message.error((error as Error)?.message || '删除失败（类目下有 API 时不能删）')
  }
}

const columns = computed<DataTableColumns<CatNode>>(() => [
  {
    title: '类目',
    key: 'name',
    minWidth: 220,
    render: (row) =>
      h('div', { class: 'flex items-center gap-2' }, [
        h('span', { class: 'font-medium' }, row.name || '—'),
        h(NTag, { size: 'small', bordered: false, type: 'info' }, { default: () => row.code || '—' }),
      ]),
  },
  { title: '说明', key: 'description', minWidth: 300, ellipsis: { tooltip: true }, render: (row) => row.description || '—' },
  {
    title: '创建时间',
    key: 'createTime',
    width: 168,
    render: (row) => h('span', { class: 'qd-num text-[13px]' }, formatDateTime(row.createTime)),
  },
  {
    title: '操作',
    key: '__actions',
    width: 160,
    fixed: 'right',
    render: (row) =>
      h('div', { class: 'flex items-center gap-1' }, [
        h(NButton, { size: 'tiny', quaternary: true, onClick: () => openEdit(row) }, { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) }),
        h(
          NPopconfirm,
          { onPositiveClick: () => void remove(row), positiveText: '删除', negativeText: '取消' },
          {
            trigger: () => h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, { default: () => '删除', icon: () => h(PhTrash, { size: 14 }) }),
            default: () => `确认删除类目「${row.name}」？`,
          },
        ),
      ]),
  },
])

onMounted(fetch)
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="服务项目"
      description="API 的分类目录；新建 API 时从这里选分类，便于按业务域收敛接口。"
      :count="rows.length"
    >
      <template #actions>
        <NSpace :size="8">
          <NButton quaternary @click="router.push('/ds/api')">返回服务目录</NButton>
          <NButton :loading="loading" @click="fetch">
            <template #icon><PhArrowsClockwise :size="15" /></template>
            刷新
          </NButton>
          <NButton type="primary" @click="openCreate">
            <template #icon><PhPlus :size="15" /></template>
            新建类目
          </NButton>
        </NSpace>
      </template>
    </PageHeader>

    <div v-if="errorText" class="rounded-md px-3 py-2 text-[13px]" :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }">
      {{ errorText }}
      <NButton text type="primary" size="tiny" class="ml-2" @click="fetch">重试</NButton>
    </div>

    <NCard size="small">
      <NDataTable
        :columns="columns"
        :data="rows"
        :loading="loading"
        :row-key="(row: CatNode) => row.id as number"
        :scroll-x="900"
        :max-height="'calc(100vh - 300px)'"
        size="small"
      >
        <template #empty>
          <EmptyState title="还没有服务类目" description="建一个类目（如「客户域接口」），再新建 API 时归类。" />
        </template>
      </NDataTable>
    </NCard>

    <NDrawer v-model:show="editor.show" :width="520" placement="right">
      <NDrawerContent :title="editor.id ? '编辑类目' : '新建类目'" closable>
        <div class="flex flex-col gap-3">
          <div>
            <div class="qd-caption mb-1">类目名称</div>
            <NInput v-model:value="editor.name" placeholder="如：客户域接口" />
          </div>
          <div class="qd-caption">
            类目编码由后端按 A01、A02… 自动生成，无需填写。
          </div>
          <div>
            <div class="qd-caption mb-1">说明</div>
            <NInput v-model:value="editor.description" type="textarea" :rows="3" />
          </div>
        </div>
        <template #footer>
          <div class="flex justify-end gap-2">
            <NButton @click="editor.show = false">取消</NButton>
            <NButton type="primary" :loading="editor.saving" @click="save">保存</NButton>
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
