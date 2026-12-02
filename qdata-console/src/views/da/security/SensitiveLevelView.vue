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
  NSpin,
  NSwitch,
  NTabPane,
  NTabs,
  NTag,
  useMessage,
  type DataTableColumns,
} from 'naive-ui'
import { PhArrowsClockwise, PhPencilSimple, PhPlus, PhTrash } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import StatusTag from '@/components/StatusTag.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useTable } from '@/composables/useTable'
import { request } from '@/api/client'
import { getDictByType } from '@/api/system/dict'
import { listAssetPage, type DaAsset } from '@/api/da/asset'
import {
  listSensitiveColumns,
  listSensitiveLevels,
  updateColumnSensitiveLevel,
  type SensitiveColumn,
  type SensitiveLevel,
} from '@/api/da/security'
import { maskRuleText, maskValue } from '@/utils/mask'

/**
 * 数据安全（/da/sensitiveLevel + /da/assetColumn）
 *
 * 两件事放在一页：
 *  1. 敏感等级：定义脱敏规则（起止位 + 掩码字符），支持启停；
 *  2. 敏感字段：跨资产看「哪些字段被分级、按什么规则脱敏」，可改绑/解除。
 *
 * 字段分级值落在 da_asset_column.sensitive_level_id，资产详情「字段」页签也复用同一接口。
 */
const message = useMessage()
const activeTab = ref<'levels' | 'fields'>('levels')

/* ---------------- 敏感等级 ---------------- */
const filters = reactive({ sensitiveLevel: '' })

const { rows, loading, errorText, pagination, search, reset, fetch } = useTable<SensitiveLevel>(
  (query) =>
    listSensitiveLevels({
      ...(query as Record<string, unknown>),
      sensitiveLevel: filters.sensitiveLevel || undefined,
    }) as unknown as Promise<{ rows?: SensitiveLevel[]; total?: number }>,
  filters,
)

const rowKey = (row: SensitiveLevel) => row.id as number
const isEnabled = (row: SensitiveLevel) => row.onlineFlag === '1'

/** 识别规则是字典 da_sensitive_level_rule（1 全局 / 2 起始位 / 3 自定义），不是自由文本 */
const ruleOptions = ref<Array<{ label: string; value: string }>>([])
const ruleLabel = (code?: string) => ruleOptions.value.find((item) => item.value === String(code ?? ''))?.label || code || '—'
async function loadRuleOptions() {
  try {
    const res = await getDictByType('da_sensitive_level_rule')
    ruleOptions.value = (res.data || [])
      .filter((item) => !!item.dictValue)
      .map((item) => ({ label: item.dictLabel || item.dictValue || '', value: item.dictValue as string }))
  } catch {
    ruleOptions.value = [
      { label: '全局', value: '1' },
      { label: '起始位', value: '2' },
      { label: '自定义', value: '3' },
    ]
  }
}

/** 全量等级：字段列表的下拉、脱敏规则展示都靠它 */
const allLevels = ref<SensitiveLevel[]>([])
const levelOptions = computed(() =>
  allLevels.value.map((level) => ({
    label: level.sensitiveLevel || `等级 #${level.id}`,
    value: Number(level.id),
    disabled: level.onlineFlag !== '1',
  })),
)
const levelById = computed(() => new Map(allLevels.value.map((level) => [Number(level.id), level])))

async function loadAllLevels() {
  try {
    const res = await listSensitiveLevels({ pageNum: 1, pageSize: 100 })
    allLevels.value = res.data?.rows || []
  } catch {
    allLevels.value = []
  }
}

const columns = computed<DataTableColumns<SensitiveLevel>>(() => [
  {
    title: '敏感等级',
    key: 'sensitiveLevel',
    minWidth: 160,
    render: (row) =>
      h('div', { class: 'flex items-center gap-2' }, [
        h('span', { class: 'font-medium' }, row.sensitiveLevel || '—'),
        h(StatusTag, { label: isEnabled(row) ? '启用' : '停用', tone: isEnabled(row) ? 'success' : 'default' }),
      ]),
  },
  {
    title: '识别规则',
    key: 'sensitiveRule',
    minWidth: 150,
    render: (row) => ruleLabel(row.sensitiveRule),
  },
  {
    title: '脱敏范围',
    key: 'startCharLoc',
    width: 150,
    render: (row) => {
      if (row.sensitiveRule === '1') return '全字段'
      if (row.sensitiveRule === '2' && row.startCharLoc) return `第 ${row.startCharLoc} 位起`
      return row.startCharLoc != null || row.endCharLoc != null
        ? h('span', { class: 'qd-num text-[12px]' }, `第 ${row.startCharLoc ?? '-'} ~ ${row.endCharLoc ?? '-'} 位`)
        : '—'
    },
  },
  {
    title: '脱敏效果',
    key: 'maskCharacter',
    width: 150,
    render: (row) => h('span', { class: 'qd-mono text-[12px]' }, maskValue('13800138000', row)),
  },
  {
    title: '描述',
    key: 'description',
    minWidth: 180,
    render: (row) => row.description || '—',
  },
  {
    title: '操作',
    key: '__actions',
    width: 250,
    fixed: 'right',
    render: (row) =>
      h('div', { class: 'flex items-center gap-1' }, [
        h(
          NButton,
          { size: 'tiny', quaternary: true, type: 'primary', onClick: () => showLevelFields(row) },
          { default: () => '字段' },
        ),
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => openEditor(row) },
          { default: () => '编辑', icon: () => h(PhPencilSimple, { size: 14 }) },
        ),
        h(
          NButton,
          { size: 'tiny', quaternary: true, onClick: () => toggleStatus(row) },
          { default: () => (isEnabled(row) ? '停用' : '启用') },
        ),
        h(
          NPopconfirm,
          { onPositiveClick: () => onDelete(row), positiveText: '删除', negativeText: '取消' },
          {
            trigger: () =>
              h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, { default: () => '删除', icon: () => h(PhTrash, { size: 14 }) }),
            default: () => `确认删除敏感等级「${row.sensitiveLevel}」？有字段在用时不允许删除。`,
          },
        ),
      ]),
  },
])

// ---------- 启用 / 停用 ----------
async function toggleStatus(row: SensitiveLevel) {
  if (!row.id) return
  const next = isEnabled(row) ? 0 : 1
  try {
    await request.post(`/da/sensitiveLevel/updateStatus/${row.id}/${next}`)
    message.success(next === 1 ? '已启用' : '已停用')
    fetch()
    void loadAllLevels()
  } catch (error) {
    message.error((error as Error)?.message || '操作失败')
  }
}

async function boundColumnCount(levelId?: number) {
  if (!levelId) return 0
  try {
    const res = await listSensitiveColumns({
      sensitiveLevelId: levelId,
      onlySensitive: true,
      pageNum: 1,
      pageSize: 1,
    })
    return Number(res.data?.total || 0)
  } catch {
    return 0
  }
}

async function onDelete(row: SensitiveLevel) {
  if (!row.id) return
  const bound = await boundColumnCount(row.id)
  if (bound > 0) {
    message.warning(`还有 ${bound} 个字段使用该等级，先到「敏感字段」里解除分级再删除`)
    return
  }
  try {
    await request.delete(`/da/sensitiveLevel/${row.id}`)
    message.success('已删除')
    fetch()
    void loadAllLevels()
  } catch (error) {
    message.error((error as Error)?.message || '删除失败')
  }
}

// ---------- 新建 / 编辑 ----------
const editor = reactive({ show: false, saving: false, editingId: null as number | null })
const form = reactive({
  sensitiveLevel: '',
  sensitiveRule: '3',
  startCharLoc: null as number | null,
  endCharLoc: null as number | null,
  maskCharacter: '*',
  onlineFlag: true,
  description: '',
})

function openEditor(row?: SensitiveLevel) {
  editor.editingId = row?.id ?? null
  Object.assign(form, {
    sensitiveLevel: row?.sensitiveLevel || '',
    sensitiveRule: row?.sensitiveRule || '3',
    startCharLoc: row?.startCharLoc ?? null,
    endCharLoc: row?.endCharLoc ?? null,
    maskCharacter: row?.maskCharacter || '*',
    onlineFlag: row ? isEnabled(row) : true,
    description: row?.description || '',
  })
  editor.show = true
}

async function submit() {
  if (!form.sensitiveLevel.trim()) {
    message.warning('请填写敏感等级名称')
    return
  }
  editor.saving = true
  try {
    const payload = {
      id: editor.editingId ?? undefined,
      sensitiveLevel: form.sensitiveLevel.trim(),
      sensitiveRule: form.sensitiveRule || undefined,
      startCharLoc: form.startCharLoc ?? undefined,
      endCharLoc: form.endCharLoc ?? undefined,
      maskCharacter: form.maskCharacter || '*',
      onlineFlag: form.onlineFlag ? '1' : '0',
      description: form.description || undefined,
    }
    if (editor.editingId) {
      await request.put('/da/sensitiveLevel', payload)
      message.success('已保存')
    } else {
      await request.post('/da/sensitiveLevel', payload)
      message.success('已创建')
    }
    editor.show = false
    fetch()
    void loadAllLevels()
  } catch (error) {
    message.error((error as Error)?.message || '保存失败')
  } finally {
    editor.saving = false
  }
}

/* ---------------- 敏感字段 ---------------- */
// 只列「已分级」字段：后端仅在有安全过滤/assetId 时允许跨资产查询，
// 未分级字段请到资产详情里逐表处理
const fieldFilters = reactive({ sensitiveLevelId: null as number | null })
const fieldPage = reactive({ page: 1, pageSize: 20, itemCount: 0 })
const fieldRows = ref<SensitiveColumn[]>([])
const fieldLoading = ref(false)
const fieldError = ref('')
const fieldsLoaded = ref(false)

const assets = ref<DaAsset[]>([])
const assetById = computed(() => new Map(assets.value.map((asset) => [String(asset.id), asset])))

async function loadAssets() {
  try {
    const res = await listAssetPage({ pageNum: 1, pageSize: 100 })
    assets.value = res.data?.rows || []
  } catch {
    assets.value = []
  }
}

async function fetchFields() {
  fieldLoading.value = true
  fieldError.value = ''
  try {
    const res = await listSensitiveColumns({
      pageNum: fieldPage.page,
      pageSize: fieldPage.pageSize,
      sensitiveLevelId: fieldFilters.sensitiveLevelId ?? undefined,
      onlySensitive: true,
      orderByColumn: 'id',
      isAsc: 'desc',
    })
    fieldRows.value = res.data?.rows || []
    fieldPage.itemCount = Number(res.data?.total || 0)
    fieldsLoaded.value = true
  } catch (error) {
    fieldRows.value = []
    fieldPage.itemCount = 0
    fieldError.value = (error as Error)?.message || '读取敏感字段失败'
  } finally {
    fieldLoading.value = false
  }
}

const fieldPagination = computed(() => ({
  page: fieldPage.page,
  pageSize: fieldPage.pageSize,
  itemCount: fieldPage.itemCount,
  showSizePicker: true,
  pageSizes: [10, 20, 50],
  prefix: ({ itemCount }: { itemCount: number | undefined }) => `共 ${itemCount ?? 0} 条`,
  onChange: (page: number) => {
    fieldPage.page = page
    void fetchFields()
  },
  onUpdatePageSize: (size: number) => {
    fieldPage.pageSize = size
    fieldPage.page = 1
    void fetchFields()
  },
}))

function levelFor(column: SensitiveColumn): SensitiveLevel | undefined {
  const id = Number(column.sensitiveLevelId ?? 0)
  return id ? levelById.value.get(id) : undefined
}

const fieldColumns = computed<DataTableColumns<SensitiveColumn>>(() => [
  {
    title: '资产 / 表',
    key: 'assetId',
    minWidth: 190,
    render: (row) => {
      const asset = assetById.value.get(String(row.assetId ?? ''))
      return h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'font-medium' }, asset?.name || `#${row.assetId ?? '—'}`),
        h('span', { class: 'qd-mono text-[11px]' }, asset?.tableName || ''),
      ])
    },
  },
  {
    title: '字段',
    key: 'columnName',
    width: 170,
    render: (row) =>
      h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'qd-mono text-[12px] font-medium' }, row.columnName || '—'),
        h('span', { class: 'qd-caption' }, row.columnComment || ''),
      ]),
  },
  {
    title: '类型',
    key: 'columnType',
    width: 130,
    render: (row) =>
      h(
        'span',
        { class: 'qd-mono text-[12px]' },
        `${row.columnType || '—'}${row.columnLength ? `(${row.columnLength})` : ''}`,
      ),
  },
  {
    title: '敏感等级',
    key: 'sensitiveLevelId',
    width: 190,
    render: (row) =>
      h(NSelect, {
        value: row.sensitiveLevelId ? Number(row.sensitiveLevelId) : null,
        options: levelOptions.value,
        size: 'small',
        clearable: true,
        placeholder: '未分级',
        onUpdateValue: (value: number | null) => void bindLevel(row, value),
      }),
  },
  {
    title: '脱敏效果（示例）',
    key: 'mask',
    width: 190,
    render: (row) => {
      const level = levelFor(row)
      if (!level) return h('span', { class: 'qd-caption' }, '—')
      return h('div', { class: 'flex flex-col leading-tight' }, [
        h('span', { class: 'qd-mono text-[12px]' }, maskValue('13800138000', level)),
        h('span', { class: 'qd-caption text-[11px]' }, maskRuleText(level)),
      ])
    },
  },
  {
    title: '操作',
    key: '__actions',
    width: 100,
    fixed: 'right',
    render: (row) =>
      h(
        NButton,
        {
          size: 'tiny',
          quaternary: true,
          type: 'error',
          disabled: !row.sensitiveLevelId,
          onClick: () => bindLevel(row, null),
        },
        { default: () => '解除分级' },
      ),
  },
])

async function bindLevel(row: SensitiveColumn, levelId: number | null) {
  if (!row.id) return
  try {
    await updateColumnSensitiveLevel(Number(row.id), levelId)
    const level = levelId ? levelById.value.get(levelId) : undefined
    row.sensitiveLevelId = levelId == null ? null : String(levelId)
    row.sensitiveLevelName = level?.sensitiveLevel
    message.success(levelId ? '已更新敏感等级' : '已解除分级')
    if (activeTab.value === 'fields') void fetchFields()
  } catch (error) {
    message.error((error as Error)?.message || '更新失败')
  }
}

function showLevelFields(row: SensitiveLevel) {
  if (!row.id) return
  activeTab.value = 'fields'
  fieldFilters.sensitiveLevelId = Number(row.id)
  fieldPage.page = 1
  void fetchFields()
}

function handleTab(value: string | number) {
  activeTab.value = value as 'levels' | 'fields'
  if (activeTab.value === 'fields' && !fieldsLoaded.value) {
    void fetchFields()
  }
}

function refresh() {
  if (activeTab.value === 'levels') {
    fetch()
    void loadAllLevels()
  } else {
    void fetchFields()
  }
}

onMounted(async () => {
  // 等级表由 useTable 自行加载；这里补全量下拉、字典与资产名称
  await Promise.all([loadAllLevels(), loadAssets(), loadRuleOptions()])
})
</script>

<template>
  <div class="qd-page">
    <PageHeader
      title="数据安全"
      description="定义敏感等级的脱敏规则，并在「敏感字段」里看哪些资产字段被分级、按什么规则脱敏。"
      :count="activeTab === 'levels' ? pagination.itemCount : fieldPage.itemCount"
    >
      <template #actions>
        <NSpace>
          <NButton :loading="loading || fieldLoading" @click="refresh">
            <template #icon><PhArrowsClockwise :size="15" /></template>
            刷新
          </NButton>
          <NButton type="primary" @click="openEditor()">
            <template #icon><PhPlus :size="15" /></template>
            新建等级
          </NButton>
        </NSpace>
      </template>
    </PageHeader>

    <NCard size="small">
      <NTabs :value="activeTab" type="line" size="small" animated @update:value="handleTab">
        <NTabPane name="levels">
          <template #tab>敏感等级（{{ pagination.itemCount }}）</template>
        </NTabPane>
        <NTabPane name="fields">
          <template #tab>敏感字段（{{ fieldsLoaded ? fieldPage.itemCount : '—' }}）</template>
        </NTabPane>
      </NTabs>

      <div v-if="activeTab === 'levels'" class="mt-3 flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <label class="qd-caption" for="sl-name">等级名称</label>
          <NInput id="sl-name" v-model:value="filters.sensitiveLevel" placeholder="输入完整等级名称" clearable class="w-[200px]" @keydown.enter="search" />
        </div>
        <NSpace>
          <NButton type="primary" secondary @click="search">查询</NButton>
          <NButton @click="reset">重置</NButton>
        </NSpace>
      </div>

      <div v-else class="mt-3 flex flex-wrap items-end gap-2">
        <div class="flex flex-col gap-1">
          <span class="qd-caption">敏感等级</span>
          <NSelect
            v-model:value="fieldFilters.sensitiveLevelId"
            :options="levelOptions"
            placeholder="全部等级"
            clearable
            class="w-[200px]"
            @update:value="fieldPage.page = 1; fetchFields()"
          />
        </div>
        <NSpace>
          <NButton type="primary" secondary @click="fieldPage.page = 1; fetchFields()">查询</NButton>
        </NSpace>
        <span class="qd-caption ml-auto">只列已分级字段；脱敏效果以手机号 13800138000 预览</span>
      </div>
    </NCard>

    <div
      v-if="activeTab === 'levels' ? errorText : fieldError"
      class="rounded-md px-3 py-2 text-[13px]"
      :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
    >
      {{ activeTab === 'levels' ? errorText : fieldError }}
      <NButton text type="primary" size="tiny" class="ml-2" @click="refresh">重试</NButton>
    </div>

    <NCard size="small">
      <NDataTable
        v-if="activeTab === 'levels'"
        remote
        :columns="columns"
        :data="rows"
        :loading="loading"
        :pagination="pagination"
        :row-key="rowKey"
        :scroll-x="1080"
        :max-height="'calc(100vh - 340px)'"
        size="small"
      >
        <template #empty>
          <EmptyState title="还没有敏感等级" description="先建等级（如 手机号 / 身份证），再到资产详情的字段上绑定。" />
        </template>
      </NDataTable>

      <NDataTable
        v-else
        remote
        :columns="fieldColumns"
        :data="fieldRows"
        :loading="fieldLoading"
        :pagination="fieldPagination"
        :row-key="(row: SensitiveColumn) => row.id as number"
        :scroll-x="960"
        :max-height="'calc(100vh - 340px)'"
        size="small"
      >
        <template #empty>
          <EmptyState
            title="还没有已分级的字段"
            description="到「资产目录 → 资产详情 → 字段」给字段选择敏感等级，这里就会汇总展示。"
          />
        </template>
      </NDataTable>
    </NCard>

    <NDrawer v-model:show="editor.show" :width="560" placement="right">
      <NDrawerContent :title="editor.editingId ? '编辑敏感等级' : '新建敏感等级'" closable>
        <NForm label-placement="top">
          <NFormItem label="等级名称" required>
            <NInput v-model:value="form.sensitiveLevel" placeholder="如：手机号 / 身份证 / 邮箱" />
          </NFormItem>
          <NFormItem label="识别规则">
            <NSelect v-model:value="form.sensitiveRule" :options="ruleOptions" placeholder="选择脱敏方式" />
          </NFormItem>
          <div v-if="form.sensitiveRule !== '1'" class="grid grid-cols-2 gap-x-4">
            <NFormItem label="脱敏起始位">
              <NInputNumber v-model:value="form.startCharLoc" :min="1" class="w-full" placeholder="如 4" />
            </NFormItem>
            <NFormItem :label="form.sensitiveRule === '2' ? '脱敏结束位（起始位模式可留空）' : '脱敏结束位'">
              <NInputNumber v-model:value="form.endCharLoc" :min="1" class="w-full" placeholder="如 7" />
            </NFormItem>
          </div>
          <NFormItem label="掩码字符">
            <NInput v-model:value="form.maskCharacter" placeholder="默认 *" />
          </NFormItem>
          <NFormItem label="启用">
            <NSwitch v-model:value="form.onlineFlag" />
          </NFormItem>
          <NFormItem label="描述">
            <NInput v-model:value="form.description" type="textarea" :rows="2" placeholder="说明用途" />
          </NFormItem>
        </NForm>

        <div class="rounded-md px-3 py-2 text-[12px]" :style="{ background: 'var(--qd-bg-sunken)' }">
          脱敏示例：<span class="qd-mono">{{ maskValue('13800138000', form) }}</span>
          <span class="qd-caption ml-2">（{{ maskRuleText(form) }}，以手机号为例）</span>
        </div>

        <template #footer>
          <NSpace justify="end">
            <NButton @click="editor.show = false">取消</NButton>
            <NButton type="primary" :loading="editor.saving" @click="submit">
              {{ editor.editingId ? '保存' : '创建' }}
            </NButton>
          </NSpace>
        </template>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
