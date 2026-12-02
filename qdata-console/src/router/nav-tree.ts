import type { BackendRoute } from '@/api/types'
import { isMigrated } from '@/router/view-registry'
import type { NavNode } from '@/stores/permission'

/** 拼接后端菜单的父子 path（后端给的多为相对段，一级为绝对 `/xxx`） */
export function joinPath(parent: string, child: string): string {
  if (!child) return parent || '/'
  if (child.startsWith('/')) return child
  const base = parent.endsWith('/') ? parent.slice(0, -1) : parent
  return `${base}/${child}`.replace(/\/{2,}/g, '/')
}

/** 后端 RouterVo 树 → 前端导航节点（纯函数，供 store 与测试共用） */
export function normalizeNav(nodes: BackendRoute[], parentPath = ''): NavNode[] {
  return nodes
    .filter((node) => node && node.path !== undefined)
    .map((node) => {
      const path = joinPath(parentPath, node.path)
      const children = node.children?.length ? normalizeNav(node.children, path) : []
      const component =
        node.component && node.component !== 'Layout' && node.component !== 'ParentView'
          ? node.component
          : undefined
      return {
        key: path,
        title: node.meta?.title || node.name || node.path || '',
        icon: node.meta?.icon,
        path,
        component,
        hidden: node.hidden === true,
        migrated: component ? isMigrated(component) : false,
        children,
      } satisfies NavNode
    })
}

/** 展平到叶子页面（目录只用于导航，不是页面） */
export function flattenLeaves(nodes: NavNode[], acc: NavNode[] = []): NavNode[] {
  for (const node of nodes) {
    if (node.children.length) flattenLeaves(node.children, acc)
    else acc.push(node)
  }
  return acc
}
