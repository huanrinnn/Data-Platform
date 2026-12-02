import { defineStore } from 'pinia'
import type { RouteRecordRaw } from 'vue-router'
import { getRouters } from '@/api/system/auth'
import type { BackendRoute } from '@/api/types'
import { resolveView } from '@/router/view-registry'
import { applyMenuPolicy } from '@/router/menu-policy'
import { normalizeNav, flattenLeaves } from '@/router/nav-tree'

/** Normalised navigation node (the sidebar renders these, nested). */
export interface NavNode {
  /** stable key: full path */
  key: string
  title: string
  icon?: string
  /** absolute path, always starts with "/" */
  path: string
  /** legacy component string from system_menu.component */
  component?: string
  hidden: boolean
  migrated: boolean
  /** 该板块的重点页（由 menu-policy 标记，导航内置顶） */
  featured?: boolean
  /** 是否被 menu-policy 从别的板块搬过来 */
  moved?: boolean
  children: NavNode[]
}

/** Flatten to leaf pages; directories (no component) are navigation-only. */

function toRouteRecords(leaves: NavNode[]): RouteRecordRaw[] {
  const records: RouteRecordRaw[] = []
  const seen = new Set<string>()

  for (const leaf of leaves) {
    if (seen.has(leaf.path)) continue // duplicate menu entries point at the same page
    seen.add(leaf.path)

    const loader = resolveView(leaf.component)
    const routeName = `menu-${leaf.path.replace(/\//g, '-').replace(/^-/, '')}`

    if (loader) {
      records.push({
        path: leaf.path,
        name: routeName,
        // lazy route component: router accepts a promise of a module or component
        component: loader as RouteRecordRaw['component'],
        meta: { title: leaf.title, legacyComponent: leaf.component, migrated: true },
      } as RouteRecordRaw)
    } else {
      // Un-migrated page: render the honest placeholder instead of a blank screen
      // or a copy of the legacy layout.
      records.push({
        path: leaf.path,
        name: routeName,
        component: () => import('@/views/placeholder/NotMigratedView.vue'),
        meta: { title: leaf.title, legacyComponent: leaf.component, migrated: false },
      })
    }
  }
  return records
}

export const usePermissionStore = defineStore('permission', {
  state: () => ({
    rawMenus: [] as BackendRoute[],
    /** 后端原始树（未裁剪），用于对照与调试 */
    rawTree: [] as NavNode[],
    /** 应用 menu-policy 之后的导航树 */
    navTree: [] as NavNode[],
    routes: [] as RouteRecordRaw[],
    loaded: false,
    /** 后端声明的叶子页面数（裁剪前） vs 本工程已重设计的页面数 */
    totalPages: 0,
    trimmedPages: 0,
    migratedPages: 0,
  }),
  actions: {
    async load() {
      const res = await getRouters()
      this.rawMenus = res.data || []
      this.rawTree = normalizeNav(this.rawMenus)
      this.navTree = applyMenuPolicy(this.rawTree)

      // 路由以裁剪后的树为准：被裁掉的页面不再注册（仍可通过手写 URL 命中占位页）
      const leaves = flattenLeaves(this.navTree)
      this.totalPages = flattenLeaves(this.rawTree).length
      this.trimmedPages = this.totalPages - leaves.length
      this.migratedPages = leaves.filter((leaf) => leaf.migrated).length
      this.routes = toRouteRecords(leaves)
      this.loaded = true
      return this.routes
    },
    /** Depth-first search used by breadcrumbs. */
    findTrail(path: string): NavNode[] {
      const trail: NavNode[] = []
      const walk = (nodes: NavNode[], stack: NavNode[]): boolean => {
        for (const node of nodes) {
          const next = [...stack, node]
          if (node.path === path && !node.children.length) {
            trail.push(...next)
            return true
          }
          if (node.children.length && walk(node.children, next)) return true
        }
        return false
      }
      walk(this.navTree, [])
      return trail
    },
    reset() {
      this.$reset()
    },
  },
})
