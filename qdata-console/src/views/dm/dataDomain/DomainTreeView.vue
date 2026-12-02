<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue'
import {
  NButton,
  NCard,
  NDrawer,
  NDrawerContent,
  NForm,
  NFormItem,
  NInput,
  NPopconfirm,
  NSelect,
  NSpin,
  NTag,
  NTree,
  useMessage,
  type TreeOption,
} from 'naive-ui'
import { PhArrowsClockwise, PhPencilSimple, PhPlus, PhTrash } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useAuthStore } from '@/stores/auth'
import {
  addDataDomain,
  addThemeDomain,
  deleteDataDomain,
  deleteThemeDomain,
  listDataDomain,
  listThemeDomain,
  updateDataDomain,
  updateThemeDomain,
} from '@/api/dm/modeling'
import type { DataDomain, ThemeDomain } from '@/api/dm/modeling'
import { formatDateTime } from '@/utils/format'

/**
 * 分类设置（数据建模）：数据域 → 主题域 一棵树
 *
 * 左树浏览、右侧只读展示选中节点；新增/编辑统一走抽屉。
 * 轻量编目只留这一棵业务树，数仓分层是另一页（技术属性），业务分类已停用。
 */
const message = useMessage()
const auth = useAuthStore()

const domains = ref<DataDomain[]>([])
const themes = ref<ThemeDomain[]>([])
const loading = ref(false)
const errorText = ref('')

const selected = reactive<{ kind: 'domain' | 'theme' | null; id: number | null }>({ kind: null, id: null })

const drawer = reactive({
  show: false,
  mode: 'create-domain' as 'create-domain' | 'create-theme' | 'edit-domain' | 'edit-theme',
  saving: false,
})

const form = reactive({
  id: null as number | null,
  name: '',
  engName: '',
  code: '',
  description: '',
  dataDomainId: null as number | null,
})

const currentDomain = computed(() =>
  selected.kind === 'domain' ? domains.value.find((item) => item.id === selected.id) || null : null,
)
const currentTheme = computed(() =>
  selected.kind === 'theme' ? themes.value.find((item) => item.id === selected.id) || null : null,
)
const currentThemeDomain = computed(() =>
  currentTheme.value?.dataDomainId ? domains.value.find((item) => item.id === currentTheme.value?.dataDomainId) || null : null,
)

/** 主题域表里 data_layer_id 仍是 NOT NULL（历史字段），轻量阶段统一填 ODS 的 id；
 *  完整建模阶段会把主题域改挂数据域并移除该列。 */
const DEFAULT_LAYER_ID = 6

const isThemeMode = computed(() => drawer.mode === 'create-theme' || drawer.mode === 'edit-theme')
const drawerTitle = computed(() => {
  if (drawer.mode === 'create-domain') return '新增数据域'
  if (drawer.mode === 'create-theme') return '新增主题域'
  return isThemeMode.value ? '编辑主题域' : '编辑数据域'
})

const domainOptions = computed(() =>
  domains.value.map((item) => ({ label: item.name || String(item.id), value: item.id })),
)

const treeData = computed<TreeOption[]>(() =>
  domains.value.map((domain) => {
    const children = themes.value.filter((theme) => theme.dataDomainId === domain.id)
    return {
      key: `domain-${domain.id}`,
      label: domain.name || String(domain.id),
      prefix: () => h(NTag, { size: 'tiny', bordered: false, type: 'info' }, { default: () => '域' }),
      children: children.length
        ? children.map((theme) => ({
            key: `theme-${theme.id}`,
            label: theme.name || String(theme.id),
            prefix: () => h(NTag, { size: 'tiny', bordered: false }, { default: () => theme.code || '主题' }),
          }))
        : undefined,
    }
  }),
)

async function load() {
  loading.value = true
  errorText.value = ''
  try {
    const [domainRes, themeRes] = await Promise.all([listDataDomain({ pageNum: 1, pageSize: 200 }), listThemeDomain()])
    domains.value = (domainRes.data?.rows || []).filter((item) => item.validFlag !== false)
    themes.value = (themeRes.data || []).filter((item) => item.validFlag !== false)
    // 选中项可能已被删除/改名，重新定位
    if (selected.kind === 'domain' && !currentDomain.value) selected.id = null
    if (selected.kind === 'theme' && !currentTheme.value) selected.id = null
  } catch (error) {
    errorText.value = (error as Error)?.message || '加载失败'
  } finally {
    loading.value = false
  }
}

function onTreeSelect(keys: Array<string | number>) {
  const key = String(keys[0] ?? '')
  const [kind, id] = key.split('-')
  if (kind === 'domain' || kind === 'theme') {
    selected.kind = kind
    selected.id = Number(id)
  }
}

function resetForm() {
  Object.assign(form, { id: null, name: '', engName: '', code: '', description: '', dataDomainId: null })
}

/** 新增：父级按当前选中项推断（选中域 → 新增其下主题域） */
function openCreate(kind: 'domain' | 'theme') {
  resetForm()
  drawer.mode = kind === 'domain' ? 'create-domain' : 'create-theme'
  if (kind === 'theme') {
    if (selected.kind === 'domain' && selected.id) form.dataDomainId = selected.id
    else if (currentTheme.value?.dataDomainId) form.dataDomainId = currentTheme.value.dataDomainId
    else form.dataDomainId = domains.value[0]?.id ?? null
  }
  drawer.show = true
}

function openEdit() {
  if (selected.kind === 'domain' && currentDomain.value) {
    drawer.mode = 'edit-domain'
    Object.assign(form, {
      id: currentDomain.value.id,
      name: currentDomain.value.name || '',
      engName: currentDomain.value.engName || '',
      code: '',
      description: currentDomain.value.description || '',
      dataDomainId: null,
    })
  } else if (selected.kind === 'theme' && currentTheme.value) {
    drawer.mode = 'edit-theme'
    Object.assign(form, {
      id: currentTheme.value.id,
      name: currentTheme.value.name || '',
      engName: currentTheme.value.engName || '',
      code: currentTheme.value.code || '',
      description: currentTheme.value.description || '',
      dataDomainId: currentTheme.value.dataDomainId ?? null,
    })
  } else {
    return
  }
  drawer.show = true
}

async function submit() {
  const name = form.name.trim()
  if (!name) return message.warning('请填写名称')
  if (!form.engName.trim()) return message.warning('请填写英文名')
  if (isThemeMode.value && !form.dataDomainId) return message.warning('请选择所属数据域')

  drawer.saving = true
  const ownerUserId = auth.userId ?? 1
  try {
    if (isThemeMode.value) {
      const payload: Partial<ThemeDomain> = {
        id: form.id ?? undefined,
        name,
        engName: form.engName.trim(),
        code: form.code.trim() || form.name.trim(),
        description: form.description,
        dataDomainId: form.dataDomainId ?? undefined,
        // data_layer_id 仍是后端 NOT NULL 的历史字段：轻量阶段统一填 ODS，
        // 完整建模阶段会把主题域改挂数据域并移除该列。
        dataLayerId: currentTheme.value?.dataLayerId ?? DEFAULT_LAYER_ID,
        parentId: 0,
        ownerUserId,
        validFlag: true,
      }
      if (form.id) await updateThemeDomain(payload)
      else await addThemeDomain(payload)
    } else {
      const payload: Partial<DataDomain> = {
        id: form.id ?? undefined,
        name,
        engName: form.engName.trim(),
        description: form.description,
        ownerUserId,
        validFlag: true,
      }
      if (form.id) await updateDataDomain(payload)
      else await addDataDomain(payload)
    }
    message.success('已保存')
    drawer.show = false
    await load()
  } catch {
    /* 错误提示由请求层统一处理 */
  } finally {
    drawer.saving = false
  }
}

async function remove() {
  if (!selected.id) return
  try {
    if (selected.kind === 'theme') await deleteThemeDomain(selected.id)
    else await deleteDataDomain(selected.id)
    message.success('已删除')
    selected.kind = null
    selected.id = null
    await load()
  } catch {
    /* 错误提示由请求层统一处理 */
  }
}

onMounted(load)
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="数据域"
      description="业务维度只保留这一棵树：数据域（客户域/交易域…）下挂主题域（客户/订单/支付…）。数仓分层是技术属性，另页维护。"
      :count="domains.length + themes.length"
    >
      <template #actions>
        <NButton secondary :loading="loading" @click="load">
          <template #icon><PhArrowsClockwise :size="16" /></template>
          刷新
        </NButton>
        <NButton secondary @click="openCreate('domain')">新增数据域</NButton>
        <NButton type="primary" @click="openCreate('theme')">新增主题域</NButton>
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

    <div class="flex items-start gap-4">
      <NCard size="small" class="w-[300px] shrink-0">
        <NSpin :show="loading">
          <NTree
            v-if="treeData.length"
            block-line
            :data="treeData"
            :selected-keys="selected.id ? [`${selected.kind}-${selected.id}`] : []"
            @update:selected-keys="onTreeSelect"
          />
          <EmptyState v-else title="还没有数据域" description="先新增一个数据域，再往里加主题域。" />
        </NSpin>
      </NCard>

      <!-- 右侧：选中节点详情（只读），新增/编辑都在抽屉里 -->
      <NCard size="small" class="min-w-0 flex-1">
        <EmptyState
          v-if="!selected.id"
          title="未选中任何节点"
          description="在左侧选择数据域或主题域查看详情；新增或编辑请点右上角按钮。"
        >
          <NButton size="small" type="primary" @click="openCreate('domain')">新增数据域</NButton>
        </EmptyState>

        <template v-else>
          <div class="mb-4 flex items-center gap-2">
            <span class="text-[15px] font-medium">
              {{ currentDomain?.name || currentTheme?.name || '—' }}
            </span>
            <NTag size="small" bordered false :type="currentDomain ? 'info' : 'default'">
              {{ currentDomain ? '数据域' : '主题域' }}
            </NTag>
            <div class="ml-auto flex items-center gap-2">
              <NButton size="small" secondary @click="openEdit">
                <template #icon><PhPencilSimple :size="14" /></template>
                编辑
              </NButton>
              <NButton v-if="currentDomain" size="small" @click="openCreate('theme')">
                <template #icon><PhPlus :size="14" /></template>
                新增主题域
              </NButton>
              <NPopconfirm @positive-click="remove">
                <template #trigger>
                  <NButton size="small" quaternary type="error">
                    <template #icon><PhTrash :size="14" /></template>
                    删除
                  </NButton>
                </template>
                {{ currentDomain ? '删除后其下主题域会失去归属，建议先迁移。' : '确认删除该主题域？' }}
              </NPopconfirm>
            </div>
          </div>

          <div class="grid max-w-[720px] grid-cols-2 gap-x-6 gap-y-3 text-[13px]">
            <div>
              <div class="qd-caption">名称</div>
              <div>{{ currentDomain?.name || currentTheme?.name || '—' }}</div>
            </div>
            <div>
              <div class="qd-caption">英文名</div>
              <div class="qd-mono">{{ currentDomain?.engName || currentTheme?.engName || '—' }}</div>
            </div>
            <template v-if="currentTheme">
              <div>
                <div class="qd-caption">编码</div>
                <div class="qd-mono">{{ currentTheme.code || '—' }}</div>
              </div>
              <div>
                <div class="qd-caption">所属数据域</div>
                <div>{{ currentThemeDomain?.name || '—' }}</div>
              </div>
            </template>
            <div>
              <div class="qd-caption">负责人</div>
              <div>{{ currentDomain?.ownerUserName || currentTheme?.ownerUserName || '—' }}</div>
            </div>
            <div>
              <div class="qd-caption">创建时间</div>
              <div class="qd-num">{{ formatDateTime(currentDomain?.createTime || currentTheme?.createTime) }}</div>
            </div>
            <div class="col-span-2">
              <div class="qd-caption">说明</div>
              <div class="leading-relaxed whitespace-pre-wrap">
                {{ currentDomain?.description || currentTheme?.description || '—' }}
              </div>
            </div>
          </div>

          <div v-if="currentDomain" class="mt-4 border-t pt-3" :style="{ borderColor: 'var(--qd-border)' }">
            <div class="mb-2 qd-caption">该数据域下的主题域（{{ themes.filter((t) => t.dataDomainId === currentDomain?.id).length }}）</div>
            <div class="flex flex-wrap gap-2">
              <NTag
                v-for="theme in themes.filter((t) => t.dataDomainId === currentDomain?.id)"
                :key="theme.id"
                size="small"
                bordered
              >
                {{ theme.name }}
              </NTag>
              <span
                v-if="!themes.some((t) => t.dataDomainId === currentDomain?.id)"
                class="qd-caption"
              >还没有主题域</span>
            </div>
          </div>
        </template>
      </NCard>
    </div>

    <!-- 新增 / 编辑抽屉 -->
    <NDrawer v-model:show="drawer.show" :width="460" placement="right">
      <NDrawerContent :title="drawerTitle" closable>
        <NForm :model="form" label-placement="top">
          <NFormItem v-if="isThemeMode" label="所属数据域" required>
            <NSelect v-model:value="form.dataDomainId" :options="domainOptions" placeholder="选择数据域" />
          </NFormItem>
          <NFormItem :label="isThemeMode ? '主题域名称' : '数据域名称'" required>
            <NInput v-model:value="form.name" :placeholder="isThemeMode ? '如：客户' : '如：客户域'" />
          </NFormItem>
          <NFormItem label="英文名" required>
            <NInput v-model:value="form.engName" placeholder="如 customer（建议与表名前缀一致）" />
          </NFormItem>

          <NFormItem label="说明">
            <NInput v-model:value="form.description" type="textarea" :rows="3" placeholder="可选" />
          </NFormItem>
        </NForm>
        <template #footer>
          <div class="flex justify-end gap-2">
            <NButton @click="drawer.show = false">取消</NButton>
            <NButton type="primary" :loading="drawer.saving" @click="submit">保存</NButton>
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
