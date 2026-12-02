import { ref } from 'vue'
import type { SelectOption } from 'naive-ui'
import type { CatApi, CatNode } from '@/api/att/cat'

/**
 * 类目下拉数据源：加载 → 选项 → code→name 映射，外加一个 reload() 供"管理类目"抽屉保存后刷新。
 *
 * 用法：
 *   const cat = useCategoryOptions(taskCatApi)
 *   onMounted(cat.reload)
 *   <NSelect :options="cat.options" />
 *   <CatManagerDrawer @changed="cat.reload" />
 */
export function useCategoryOptions(api: CatApi) {
  const nodes = ref<CatNode[]>([])
  const options = ref<SelectOption[]>([])
  const loading = ref(false)

  async function reload() {
    loading.value = true
    try {
      const res = await api.list()
      nodes.value = res.data || []
      options.value = nodes.value
        .filter((item) => !!item.code && item.validFlag !== false)
        .map((item) => ({ label: item.name || item.code || '', value: item.code as string }))
    } catch {
      nodes.value = []
      options.value = []
    } finally {
      loading.value = false
    }
  }

  /** 类目编码 → 显示名（历史数据里的 -1 等脏值显示为「未分类」） */
  function nameOf(code?: string | null) {
    if (!code || code === '-1') return '未分类'
    return nodes.value.find((item) => item.code === code)?.name || code
  }

  return { nodes, options, loading, reload, nameOf }
}
