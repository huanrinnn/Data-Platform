<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  NButton,
  NDrawer,
  NDrawerContent,
  NForm,
  NFormItem,
  NInput,
  NSelect,
  NSpace,
  NSpin,
  NStep,
  NSteps,
  NTag,
  useMessage,
} from 'naive-ui'
import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'
import { useProjectStore } from '@/stores/project'
import { listDppDataSource, type DataSourceItem } from '@/api/da/datasource'

/**
 * 新增资产（单表）。
 *
 * 与旧壳的区别：旧壳在资产列表页弹一个表单，表名要自己填；
 * 这里按「选数据源 → 选表 → 补信息 → 创建」三步走，表名从平台库里选，不会填错。
 *
 * 接口事实（实测）：
 *  - 表列表：GET /da/dataSource/tableList/{datasourceId}（已验证可用）
 *  - 创建：POST /da/asset，最小入参 {name,type:'1',tableType:'1',datasourceId,tableName,source:'3',status:'0'}
 */
const props = defineProps<{ show: boolean; assetId?: number | null }>()
const emit = defineEmits<{
  (e: 'update:show', v: boolean): void
  (e: 'created'): void
  (e: 'saved'): void
}>()

const editing = computed(() => Boolean(props.assetId))

const message = useMessage()
const project = useProjectStore()

const step = ref(1)
const saving = ref(false)

const datasources = ref<DataSourceItem[]>([])
const tables = ref<Array<{ tableName: string; tableComment?: string }>>([])
const loadingTables = ref(false)

const form = reactive({
  datasourceId: null as number | null,
  tableName: '',
  tableComment: '',
  name: '',
  description: '',
  dataLayerId: null as number | null,
  businessCategoryId: null as number | null,
  dataDomainId: null as number | null,
  themeDomainId: null as number | null,
})

/** 选中的主题域/业务分类需要带 code 一起提交 */



// ---------- 分层 / 业务分类 / 数据域 / 主题域 ----------
// 实测 getTreeData 的真实结构（不是三棵平行的树）：
//   [0] By Business Category → type1 业务分类 → type2 数据域（数据域挂在业务分类下面）
//   [1] By Theme Domain      → type3 主题域
//   [2] By Data Warehouse Layer → type4 分层 → type5 表层
interface TreeNode { id?: number; name?: string; type?: string; children?: TreeNode[]; otherData?: { code?: string } }

const treeRoots = ref<TreeNode[]>([])
const layerOptions = ref<Array<{ label: string; value: number }>>([])
const categoryOptions = ref<Array<{ label: string; value: number }>>([])
const themeOptions = ref<Array<{ label: string; value: number }>>([])

/** 数据域依赖业务分类：选完业务分类才能选它下面的数据域 */
const domainOptions = computed(() => {
  const category = treeRoots.value[0]?.children?.find((n) => Number(n.id) === Number(form.businessCategoryId))
  return (category?.children || []).map((n) => ({ label: n.name || String(n.id), value: Number(n.id) }))
})

async function loadDimensions() {
  try {
    const res = await request.get<AjaxResult<TreeNode[]>>('/da/asset/getTreeData')
    treeRoots.value = res.data || []
    const toOption = (n: TreeNode) => ({ label: n.name || String(n.id), value: Number(n.id) })
    categoryOptions.value = (treeRoots.value[0]?.children || []).map(toOption)
    themeOptions.value = (treeRoots.value[1]?.children || []).map(toOption)
    layerOptions.value = (treeRoots.value[2]?.children || []).map(toOption)
  } catch {
    treeRoots.value = []
    categoryOptions.value = []
    themeOptions.value = []
    layerOptions.value = []
  }
}

/** 换业务分类要清空已选数据域，避免出现"分类A + 分类B的域"这种脏组合 */
function onCategoryChange(value: number | null) {
  form.businessCategoryId = value
  form.dataDomainId = null
}

const dsOptions = computed(() =>
  datasources.value.map((d) => ({ label: d.datasourceName || String(d.id), value: d.id as number })),
)
const tableOptions = computed(() =>
  tables.value.map((t) => ({
    label: t.tableComment ? `${t.tableName}（${t.tableComment}）` : t.tableName,
    value: t.tableName,
  })),
)

async function loadDatasources() {
  try {
    const res = await listDppDataSource({ pageNum: 1, pageSize: 100, projectCode: project.currentCode || undefined })
    datasources.value = res.data?.rows || []
    if (!form.datasourceId && datasources.value.length) {
      form.datasourceId = (datasources.value[0].id as number) ?? null
      await loadTables()
    }
  } catch {
    datasources.value = []
  }
}

async function loadTables() {
  if (!form.datasourceId) return
  loadingTables.value = true
  tables.value = []
  try {
    const res = await request.get<AjaxResult<Array<{ tableName?: string; tableComment?: string }>>>(
      `/da/dataSource/tableList/${form.datasourceId}`,
    )
    tables.value = (res.data || [])
      .map((t) => ({ tableName: String(t.tableName || ''), tableComment: t.tableComment }))
      .filter((t) => t.tableName)
  } catch {
    tables.value = []
  } finally {
    loadingTables.value = false
  }
}

async function onDatasourceChange(value: number | null) {
  form.datasourceId = value
  form.tableName = ''
  await loadTables()
}

function onTableChange(value: string) {
  form.tableName = value
  const hit = tables.value.find((t) => t.tableName === value)
  form.tableComment = hit?.tableComment || ''
  // 资产名默认取表注释，没有就用表名
  if (!form.name.trim()) form.name = hit?.tableComment || value
}

function nextStep() {
  if (step.value === 1) {
    if (!form.datasourceId) return message.warning('请选择数据源')
    if (!form.tableName) return message.warning('请选择要建资产的表')
  }
  if (step.value === 2) {
    if (!form.businessCategoryId) return message.warning('请选择业务分类')
    // 数据域在创建时就要定下来（决定资产归属，事后再补容易漏）
    if (!form.dataDomainId) return message.warning('请选择数据域')
  }
  step.value = Math.min(3, step.value + 1)
}

/**
 * 把物理表的字段同步到资产字段表。
 *
 * 后端 POST /da/asset 只写资产主表，不生成字段；没字段时详情看不到字段、样例数据也读不出来。
 * 这里用 columnsList 读物理表字段，再逐条写 da_asset_column。
 */
async function syncAssetColumns(assetId: number): Promise<number> {
  if (!form.datasourceId || !form.tableName) return 0
  try {
    const ds = datasources.value.find((d) => d.id === form.datasourceId)
    const cols = await request.post<AjaxResult<Array<Record<string, unknown>>>>('/da/dataSource/columnsList', {
      id: form.datasourceId,
      type: ds?.datasourceType,
      tableName: form.tableName,
    })
    const list = (cols.data || []) as Array<Record<string, unknown>>
    let done = 0
    for (const [index, col] of list.entries()) {
      const engName = String(col.engName ?? col.columnName ?? '')
      if (!engName) continue
      try {
        await request.post<AjaxResult>('/da/assetColumn', {
          assetId,
          columnName: engName,
          columnComment: (col.cnName ?? col.columnComment ?? undefined) as string | undefined,
          columnType: String(col.columnType ?? 'varchar'),
          columnLength: col.columnLength != null ? Number(col.columnLength) : undefined,
          columnScale: col.columnScale != null ? Number(col.columnScale) : undefined,
          nullableFlag: String(col.nullableFlag ?? '1'),
          pkFlag: String(col.pkFlag ?? '0'),
          colPosition: index + 1,
        })
        done++
      } catch {
        /* 单条失败不影响其它字段 */
      }
    }
    return done
  } catch {
    return 0
  }
}

/** 创建接口不回传 id，按"名称 + 表名"回查刚建的资产 */
async function findCreatedAssetId(): Promise<number> {
  try {
    const res = await request.get<AjaxResult<{ rows?: Array<Record<string, unknown>> }>>('/da/asset/list', {
      pageNum: 1,
      pageSize: 20,
    })
    const rows = res.data?.rows || []
    const hit = rows.find(
      (r) => String(r.name ?? '') === form.name.trim() && String(r.tableName ?? '') === form.tableName,
    )
    return Number(hit?.id ?? 0)
  } catch {
    return 0
  }
}

async function submit() {
  if (!form.name.trim()) return message.warning('请填写资产名称')
  if (!project.currentId) return message.warning('请先在顶栏选择项目，资产会归属到当前项目')
  saving.value = true
  try {
    const payload = {
      name: form.name.trim(),
      type: '1',
      tableType: '1',
      datasourceId: String(form.datasourceId),
      tableName: form.tableName,
      tableComment: form.tableComment || undefined,
      source: '3',
      status: '0',
      projectId: project.currentId,
      projectCode: project.currentCode || undefined,
      description: form.description || undefined,
      dataLayerId: form.dataLayerId ?? undefined,
      businessCategoryId: form.businessCategoryId ?? undefined,
      dataDomainId: form.dataDomainId ?? undefined,
      themeDomainId: form.themeDomainId ?? undefined,
    }
    if (editing.value && props.assetId) {
      await request.put<AjaxResult>(`/da/asset`, { ...payload, id: props.assetId })
      message.success('资产已保存')
      emit('saved')
    } else {
      await request.post<AjaxResult>(`/da/asset`, payload)
      // 注意：该接口 code=200 但 data 为 null（不回传新 id），只能按名字回查一次
      const newId = await findCreatedAssetId()
      // 建资产只写主表，字段要单独同步，否则详情看不到字段、样例数据也读不出来
      const synced = newId ? await syncAssetColumns(newId) : 0
      message.success(synced ? `资产已创建，已同步 ${synced} 个字段` : '资产已创建（字段同步失败，可稍后重试）')
      emit('created')
    }
    emit('update:show', false)
  } catch (error) {
    message.error((error as Error)?.message || '创建失败')
  } finally {
    saving.value = false
  }
}

watch(
  () => props.show,
  async (show) => {
    if (!show) return
    step.value = 1
    form.tableName = ''
    form.tableComment = ''
    form.name = ''
    form.description = ''
    await Promise.all([loadDatasources(), loadDimensions()])
  },
)
</script>

<template>
  <NDrawer :show="show" :width="720" placement="right" @update:show="(v: boolean) => emit('update:show', v)">
    <NDrawerContent :title="editing ? '编辑资产' : '新建资产'" closable>
      <NSteps :current="step" size="small" class="mb-4">
        <NStep title="选择表" description="从平台库里选" />
        <NStep title="资产信息" description="名称与描述" />
        <NStep title="确认" description="核对后创建" />
      </NSteps>

      <!-- 第 1 步 -->
      <div v-if="step === 1" class="flex flex-col gap-3">
        <NForm label-placement="top" size="small">
          <NFormItem label="数据源">
            <NSelect
              :value="form.datasourceId"
              :options="dsOptions"
              filterable
              placeholder="选择数据源"
              @update:value="onDatasourceChange"
            />
          </NFormItem>
          <NFormItem label="表" required>
            <NSelect
              :value="form.tableName || null"
              :options="tableOptions"
              :loading="loadingTables"
              filterable
              clearable
              placeholder="选择要建成资产的表"
              @update:value="(v: string | null) => v && onTableChange(v)"
            />
          </NFormItem>
        </NForm>
        <div class="qd-caption">
          {{ loadingTables ? '读取表列表中…' : `共 ${tables.length} 张表可选` }}
        </div>
      </div>

      <!-- 第 2 步 -->
      <div v-else-if="step === 2" class="flex flex-col gap-3">
        <NForm label-placement="top" size="small">
          <NFormItem label="资产名称" required>
            <NInput v-model:value="form.name" placeholder="默认取表注释或表名" />
          </NFormItem>
          <NFormItem label="物理表">
            <NInput :value="form.tableName" disabled />
          </NFormItem>
          <div class="grid grid-cols-2 gap-x-4">
            <NFormItem label="业务分类" required>
              <NSelect
                :value="form.businessCategoryId"
                :options="categoryOptions"
                clearable
                placeholder="选择业务分类"
                @update:value="onCategoryChange"
              />
            </NFormItem>
            <NFormItem label="数据域" required>
              <NSelect
                v-model:value="form.dataDomainId"
                :options="domainOptions"
                :disabled="!form.businessCategoryId"
                clearable
                :placeholder="form.businessCategoryId ? '选择数据域' : '先选业务分类'"
              />
            </NFormItem>
            <NFormItem label="分层">
              <NSelect v-model:value="form.dataLayerId" :options="layerOptions" clearable placeholder="如 贴源层 / 公共层" />
            </NFormItem>
            <NFormItem label="主题域">
              <NSelect v-model:value="form.themeDomainId" :options="themeOptions" clearable placeholder="选择主题域" />
            </NFormItem>
          </div>
          <NFormItem label="描述">
            <NInput v-model:value="form.description" type="textarea" :rows="3" placeholder="这张表是做什么的" />
          </NFormItem>
        </NForm>
      </div>

      <!-- 第 3 步 -->
      <div v-else class="flex flex-col gap-3">
        <div class="rounded-md px-3 py-3 text-[13px]" :style="{ background: 'var(--qd-bg-sunken)' }">
          <div class="mb-2 font-medium">即将创建</div>
          <div class="flex flex-col gap-1">
            <div><span class="qd-caption">资产名称：</span>{{ form.name }}</div>
            <div><span class="qd-caption">物理表：</span><span class="qd-mono">{{ form.tableName }}</span></div>
            <div><span class="qd-caption">数据源：</span>{{ dsOptions.find((d) => d.value === form.datasourceId)?.label }}</div>
            <div><span class="qd-caption">业务分类：</span>{{ categoryOptions.find((c) => c.value === form.businessCategoryId)?.label }}</div>
            <div><span class="qd-caption">数据域：</span>{{ domainOptions.find((d) => d.value === form.dataDomainId)?.label }}</div>
            <div v-if="form.description"><span class="qd-caption">描述：</span>{{ form.description }}</div>
          </div>
        </div>
        <NSpace>
          <NTag size="small" :bordered="false">分层 / 主题域可选，创建后也能在编辑里补</NTag>
        </NSpace>
      </div>

      <template #footer>
        <NSpace justify="space-between" class="w-full">
          <NButton v-if="step > 1" @click="step -= 1">上一步</NButton>
          <span v-else />
          <NSpace>
            <NButton @click="emit('update:show', false)">取消</NButton>
            <NButton v-if="step < 3" type="primary" @click="nextStep">下一步</NButton>
            <NButton v-else type="primary" :loading="saving" @click="submit">{{ editing ? '保存' : '创建' }}</NButton>
          </NSpace>
        </NSpace>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
