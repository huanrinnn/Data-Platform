import { computed, reactive, ref, onMounted, type Ref } from 'vue'
import { pageOf, type PageQuery, type TableDataInfo } from '@/api/types'

/**
 * 取数函数可以返回任意一种后端分页形态（顶层 rows/total、data 数组、
 * data.{rows,total}），由 pageOf() 统一归一化。
 */
type Fetcher<T> = (query: Record<string, unknown>) => Promise<unknown>

export interface UseTableOptions {
  /** rows per page, dense console default */
  pageSize?: number
  /** run the first fetch on mount */
  immediate?: boolean
}

/**
 * Shared list-page state machine: filtering + pagination + loading + error.
 *
 * The filter object is owned by the page (so `v-model` keeps full static typing)
 * and passed in by reference; useTable only serialises it into the request.
 * Every list endpoint returns TableDataInfo{ rows, total }, so one composable
 * covers all of them.
 */
export function useTable<T>(
  fetcher: Fetcher<T>,
  filters: Record<string, unknown>,
  options: UseTableOptions = {},
) {
  const { pageSize = 20, immediate = true } = options

  // Snapshot for reset(); the initial values are the "cleared" state.
  const initialFilters = { ...filters }

  const rows = ref([]) as Ref<T[]>
  const total = ref(0)
  const loading = ref(false)
  const errorText = ref('')

  const pagination = reactive({
    page: 1,
    pageSize,
    showSizePicker: true,
    pageSizes: [10, 20, 50, 100],
    itemCount: 0,
    prefix: ({ itemCount }: { itemCount: number | undefined }) => `共 ${itemCount ?? 0} 条`,
    onChange: (page: number) => {
      pagination.page = page
      fetch()
    },
    onUpdatePageSize: (size: number) => {
      pagination.pageSize = size
      pagination.page = 1
      fetch()
    },
  })

  /** Drop blank filters so they never narrow the query unexpectedly. */
  function activeQuery(): PageQuery & Record<string, unknown> {
    const payload: Record<string, unknown> = {
      pageNum: pagination.page,
      pageSize: pagination.pageSize,
    }
    Object.entries(filters).forEach(([key, value]) => {
      if (value === '' || value === null || value === undefined) return
      if (Array.isArray(value) && value.length === 0) return
      payload[key] = value
    })
    return payload
  }

  async function fetch() {
    loading.value = true
    errorText.value = ''
    try {
      const page = pageOf<T>(await fetcher(activeQuery()))
      rows.value = page.rows
      total.value = page.total
      pagination.itemCount = page.total
    } catch (error) {
      rows.value = []
      total.value = 0
      pagination.itemCount = 0
      errorText.value = (error as Error)?.message || '加载失败'
    } finally {
      loading.value = false
    }
  }

  /** Apply filters and jump back to page 1. */
  function search() {
    pagination.page = 1
    fetch()
  }

  function reset() {
    Object.keys(filters).forEach((key) => {
      ;(filters as Record<string, unknown>)[key] = initialFilters[key] ?? null
    })
    pagination.page = 1
    fetch()
  }

  const isEmpty = computed(() => !loading.value && rows.value.length === 0)
  const hasFilter = computed(() =>
    Object.entries(filters).some(([, value]) => value !== '' && value !== null && value !== undefined),
  )

  if (immediate) onMounted(fetch)

  return { rows, total, loading, errorText, pagination, filters, fetch, search, reset, isEmpty, hasFilter }
}
