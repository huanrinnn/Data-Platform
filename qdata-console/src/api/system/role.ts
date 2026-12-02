import { request } from '@/api/client'
import type { AjaxResult, PageQuery, TableDataInfo } from '@/api/types'
import type { SysDept } from './user'

export interface SysRoleDept {
  roleId: number
  deptIds?: number[]
  deptCheckStrictly?: boolean
}

/** GET /system/role/list */
export function listRole(query: PageQuery & { roleName?: string; roleKey?: string; status?: string }) {
  return request.get<TableDataInfo<{
    roleId: number
    roleName: string
    roleKey: string
    roleSort: number
    dataScope: string
    status: string
    createTime?: string
  }>>('/system/role/list', query)
}

/** GET /system/role/{roleId} */
export function getRole(roleId: number) {
  return request.get<AjaxResult<Record<string, unknown>>>('/system/role/' + roleId)
}

/** GET /system/role/optionselect — flat list for selectors */
export function roleOptions() {
  return request.get<AjaxResult<Array<{ roleId: number; roleName: string; roleKey: string }>>>(
    '/system/role/optionselect',
  )
}

/** POST /system/role */
export function addRole(data: Record<string, unknown>) {
  return request.post<AjaxResult>('/system/role', data)
}

/** PUT /system/role */
export function updateRole(data: Record<string, unknown>) {
  return request.put<AjaxResult>('/system/role', data)
}

/** DELETE /system/role/{roleIds} */
export function deleteRole(roleIds: number | number[]) {
  const ids = Array.isArray(roleIds) ? roleIds.join(',') : roleIds
  return request.delete<AjaxResult>(`/system/role/${ids}`)
}

/** PUT /system/role/changeStatus — { roleId, status } */
export function changeRoleStatus(roleId: number, status: string) {
  return request.put<AjaxResult>('/system/role/changeStatus', { roleId, status })
}

/** PUT /system/role/dataScope — { roleId, dataScope, deptIds, deptCheckStrictly } */
export function updateDataScope(payload: SysRoleDept & { dataScope: string }) {
  return request.put<AjaxResult>('/system/role/dataScope', payload)
}

/**
 * GET /system/role/deptTree/{roleId}
 * Flattened on the envelope: `{ code, msg, depts, checkedKeys }` — read with flatPayload.
 */
export function roleDeptTree(roleId: number) {
  return request.get<AjaxResult & { depts?: SysDept[]; checkedKeys?: number[] }>(
    `/system/role/deptTree/${roleId}`,
  )
}

/* ---------------- 分配用户（页签数据） ---------------- */

interface AuthUserQuery extends PageQuery {
  roleId: number
  userName?: string
  phonenumber?: string
}

/** GET /system/role/authUser/allocatedList — users who already hold this role */
export function allocatedUserList(query: AuthUserQuery) {
  return request.get<TableDataInfo<Record<string, unknown>>>('/system/role/authUser/allocatedList', query)
}

/** GET /system/role/authUser/unallocatedList — candidates, must carry roleId */
export function unallocatedUserList(query: AuthUserQuery) {
  return request.get<TableDataInfo<Record<string, unknown>>>('/system/role/authUser/unallocatedList', query)
}

/** PUT /system/role/authUser/cancel — body { userId, roleId } */
export function cancelAuthUser(userId: number, roleId: number) {
  return request.put<AjaxResult>('/system/role/authUser/cancel', { userId, roleId })
}

/**
 * PUT /system/role/authUser/selectAll
 * Params are query/form, NOT JSON: ?roleId=..&userIds=1,2
 */
export function selectAllAuthUser(roleId: number, userIds: Array<number | string>) {
  return request.put<AjaxResult>('/system/role/authUser/selectAll', undefined, {
    params: { roleId, userIds: userIds.join(',') },
  })
}

/** PUT /system/role/authUser/cancelAll — ?roleId=..&userIds=1,2 */
export function cancelAllAuthUser(roleId: number, userIds: Array<number | string>) {
  return request.put<AjaxResult>('/system/role/authUser/cancelAll', undefined, {
    params: { roleId, userIds: userIds.join(',') },
  })
}
