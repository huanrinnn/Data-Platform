import { defineStore } from 'pinia'
import { getDictByType, type SysDictData } from '@/api/system/dict'

/**
 * Dictionary cache.
 * Every page that renders an enum label (status / sex / menu type / data scope ...)
 * reads from here instead of hard-coding Chinese strings, so a dict change in
 * 字典管理立即对所有页面生效。
 */
export const useDictStore = defineStore('dict', {
  state: () => ({
    /** dictType -> options */
    cache: new Map<string, SysDictData[]>(),
    /** dictType currently in flight, prevents duplicate concurrent requests */
    pending: new Map<string, Promise<SysDictData[]>>(),
  }),
  actions: {
    async load(dictType: string): Promise<SysDictData[]> {
      const cached = this.cache.get(dictType)
      if (cached) return cached

      const inflight = this.pending.get(dictType)
      if (inflight) return inflight

      const task = getDictByType(dictType)
        .then((res) => {
          const list = (res.data || []).filter((item) => item.status !== '1')
          this.cache.set(dictType, list)
          return list
        })
        .catch(() => {
          // A missing dict must not break the page: fall back to an empty list
          // and let the caller show the raw value.
          this.cache.set(dictType, [])
          return [] as SysDictData[]
        })
        .finally(() => this.pending.delete(dictType))

      this.pending.set(dictType, task)
      return task
    },
    /** Label for a stored value; falls back to the raw value so nothing renders blank. */
    label(dictType: string, value?: string | number | null): string {
      if (value === null || value === undefined || value === '') return '—'
      const list = this.cache.get(dictType)
      const hit = list?.find((item) => String(item.dictValue) === String(value))
      return hit?.dictLabel || String(value)
    },
    /** Tag colour keyword derived from dict cssClass, else semantic default. */
    tone(dictType: string, value?: string | number | null): 'default' | 'success' | 'warning' | 'error' | 'info' {
      const list = this.cache.get(dictType)
      const hit = list?.find((item) => String(item.dictValue) === String(value))
      const css = (hit?.listClass || hit?.cssClass || '').toLowerCase()
      if (css.includes('success') || css.includes('green')) return 'success'
      if (css.includes('danger') || css.includes('red')) return 'error'
      if (css.includes('warning') || css.includes('orange')) return 'warning'
      if (css.includes('info') || css.includes('primary') || css.includes('blue')) return 'info'
      return 'default'
    },
    clear() {
      this.cache.clear()
      this.pending.clear()
    },
  },
})
