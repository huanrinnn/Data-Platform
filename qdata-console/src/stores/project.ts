import { defineStore } from 'pinia'
import { listProject, type ProjectItem } from '@/api/att/project'
import { PROJECT_KEY } from '@/api/client'

const CODE_KEY = 'qdata_console_project_code'

/**
 * 项目上下文。
 * 数据研发（dpp）下的所有列表接口都要求 `projectCode`（后端为空时直接返回空页），
 * 旧壳用顶栏的项目切换器维护这个状态；这里做成显式 store 并持久化。
 */
export const useProjectStore = defineStore('project', {
  state: () => ({
    list: [] as ProjectItem[],
    currentId: Number(localStorage.getItem(PROJECT_KEY) || 0) || null,
    loaded: false,
    loading: false,
  }),
  getters: {
    current(state): ProjectItem | null {
      return state.list.find((item) => item.id === state.currentId) || null
    },
    currentCode(): string {
      return this.current?.code || localStorage.getItem(CODE_KEY) || ''
    },
    hasProject(state): boolean {
      return state.list.length > 0
    },
  },
  actions: {
    async load(force = false) {
      if (this.loading) return this.list
      if (this.loaded && !force) return this.list
      this.loading = true
      try {
        const res = await listProject({ pageNum: 1, pageSize: 200 })
        this.list = res.data?.rows || []
        this.loaded = true
        // 恢复上次选择；若已失效则回落到"最早创建的项目"（id 最小）。
        // 后端按创建时间倒序返回，直接取第一项会落到最新建的空白项目上，
        // 导致研发侧列表查不到任何数据（实测：id=4 空、id=1 有数据）。
        const stored = Number(localStorage.getItem(PROJECT_KEY) || 0)
        const exists = stored > 0 && this.list.some((item) => item.id === stored)
        const fallback = [...this.list].sort((a, b) => a.id - b.id)[0]?.id ?? null
        this.select(exists ? stored : fallback)
      } catch {
        this.list = []
        this.loaded = true
      } finally {
        this.loading = false
      }
      return this.list
    },
    select(id: number | null) {
      this.currentId = id
      if (id === null || id === undefined) {
        localStorage.removeItem(PROJECT_KEY)
        localStorage.removeItem(CODE_KEY)
        return
      }
      localStorage.setItem(PROJECT_KEY, String(id))
      const project = this.list.find((item) => item.id === id)
      if (project?.code) localStorage.setItem(CODE_KEY, project.code)
      else localStorage.removeItem(CODE_KEY)
    },
  },
})
