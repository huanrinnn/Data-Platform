import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'

/** Mirrors tech.qiantong.qdata.common.core.domain.entity.SysMenu */
export interface SysMenu {
  menuId?: number
  menuName?: string
  parentId?: number
  parentName?: string
  orderNum?: number
  path?: string
  component?: string
  query?: string
  routeName?: string
  isFrame?: string
  isCache?: string
  menuType?: 'M' | 'C' | 'F'
  visible?: string
  status?: string
  perms?: string
  icon?: string
  projectId?: number
  children?: SysMenu[]
  createTime?: string
  remark?: string
}

export interface MenuTreeSelect {
  id: number
  label: string
  children?: MenuTreeSelect[]
}

/**
 * GET /system/menu/list — NOT paginated (returns AjaxResult, no startPage()).
 * Already scoped to the current user's visible menus.
 */
export function listMenu(query?: { menuName?: string; status?: string; visible?: string }) {
  return request.get<AjaxResult<SysMenu[]>>('/system/menu/list', query)
}

/** GET /system/menu/{menuId} */
export function getMenu(menuId: number) {
  return request.get<AjaxResult<SysMenu>>(`/system/menu/${menuId}`)
}

/** GET /system/menu/treeselect — {id,label,children} nodes */
export function menuTreeselect() {
  return request.get<AjaxResult<MenuTreeSelect[]>>('/system/menu/treeselect')
}

/**
 * GET /system/menu/roleMenuTreeselect/{roleId}
 * Flattened on the envelope: `{ code, msg, checkedKeys, menus }` — read with flatPayload.
 */
export function roleMenuTreeselect(roleId: number) {
  return request.get<AjaxResult & { checkedKeys?: number[]; menus?: MenuTreeSelect[] }>(
    `/system/menu/roleMenuTreeselect/${roleId}`,
  )
}

/** POST /system/menu */
export function addMenu(data: SysMenu) {
  return request.post<AjaxResult>('/system/menu', data)
}

/** PUT /system/menu */
export function updateMenu(data: SysMenu) {
  return request.put<AjaxResult>('/system/menu', data)
}

/** DELETE /system/menu/{menuId} — backend returns code 601 when children or role refs exist */
export function deleteMenu(menuId: number) {
  return request.delete<AjaxResult>(`/system/menu/${menuId}`)
}
