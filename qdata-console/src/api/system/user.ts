import { request } from '@/api/client'
import type { AjaxResult, DeptTreeNode, PageQuery, TableDataInfo } from '@/api/types'

/** Fields present on every entity extending BaseEntity. */
export interface BaseEntityFields {
  createBy?: string
  createTime?: string
  updateBy?: string
  updateTime?: string
  remark?: string
  params?: Record<string, unknown>
}

/** Mirrors tech.qiantong.qdata.common.core.domain.entity.SysUser */
export interface SysUser extends BaseEntityFields {
  userId?: number
  authId?: string
  deptId?: number
  userName?: string
  nickName?: string
  email?: string
  phonenumber?: string
  sex?: string
  avatar?: string
  password?: string
  status?: string
  delFlag?: string
  loginIp?: string
  loginDate?: string
  dept?: SysDept
  roleStr?: string
  roles?: SysRoleSummary[]
  roleIds?: number[]
  postIds?: number[]
  /** present on some list responses so tables can render role labels without a second call */
  roleId?: number
}

export interface SysRoleSummary {
  roleId: number
  roleName?: string
  roleKey?: string
}

export interface SysDept extends BaseEntityFields {
  deptId?: number
  parentId?: number
  ancestors?: string
  deptName?: string
  orderNum?: number
  leader?: string
  phone?: string
  email?: string
  status?: string
  delFlag?: string
  parentName?: string
  children?: SysDept[]
}

export interface SysUserQuery extends PageQuery {
  userName?: string
  phonenumber?: string
  status?: string
  deptId?: number
  roleId?: number
}

/** GET /system/user/list — paginated (TableDataInfo{rows,total}) */
/**
 * GET /system/user/list —— 用户列表（也用于「负责人」下拉候选）
 *
 * 静默处理错误：该接口需要 `system:user:list` 权限，而业务角色（如「项目管理员」）通常没有。
 * 之前这里会把 403 直接弹成"接口异常"，导致非管理员新建任务时被一个下拉数据卡住。
 * 现在由调用方决定降级策略（见 views/dpp/shared/assignees.ts）。
 */
export function listUser(query: SysUserQuery) {
  // hideErrorMessage 同时放在 header 和 config 顶层：axios 会把 header 名小写规范化，
  // 只放 header 时"静默"可能失效（见 api/client.ts 的 isQuietRequest）
  return request.get<TableDataInfo<SysUser>>(
    '/system/user/list',
    query,
    { headers: { hideErrorMessage: true }, hideErrorMessage: true } as never,
  )
}

/**
 * GET /system/user/{userId}
 * Verified against the running backend: `data` IS the SysUser object itself
 * (with `roles` populated, `roleIds`/`postIds` null), NOT `{ user, roles }`.
 */
export function getUser(userId: number) {
  return request.get<AjaxResult<SysUser>>(`/system/user/${userId}`)
}

/** POST /system/user */
export function addUser(data: SysUser) {
  return request.post<AjaxResult>('/system/user', data)
}

/** PUT /system/user */
export function updateUser(data: SysUser) {
  return request.put<AjaxResult>('/system/user', data)
}

/** DELETE /system/user/{userIds} — comma separated ids */
export function deleteUser(userIds: number | number[]) {
  const ids = Array.isArray(userIds) ? userIds.join(',') : userIds
  return request.delete<AjaxResult>(`/system/user/${ids}`)
}

/** PUT /system/user/resetPwd — body { userId, password } */
export function resetUserPwd(userId: number, password: string) {
  return request.put<AjaxResult>('/system/user/resetPwd', { userId, password })
}

/** PUT /system/user/changeStatus — body { userId, status } */
export function changeUserStatus(userId: number, status: string) {
  return request.put<AjaxResult>('/system/user/changeStatus', { userId, status })
}

/**
 * GET /system/user/deptTree
 * Returns TreeSelect nodes ({id,label,children}), NOT SysDept rows.
 */
export function userDeptTree() {
  return request.get<AjaxResult<DeptTreeNode[]>>('/system/user/deptTree')
}

/**
 * GET /system/user/authRole/{userId}
 * Flattened on the envelope: `{ code, msg, user, roles }` — read with flatPayload.
 */
export function getUserAuthRole(userId: number) {
  return request.get<AjaxResult & { user?: SysUser; roles?: SysRoleSummary[] }>(`/system/user/authRole/${userId}`)
}

/** PUT /system/user/authRole — body { userId, roleIds: number[] } */
export function updateUserAuthRole(userId: number, roleIds: number[]) {
  return request.put<AjaxResult>('/system/user/authRole', { userId, roleIds })
}

/** POST /system/user/export */
export function exportUser(query: SysUserQuery, filename = '用户数据.xlsx') {
  return { url: '/system/user/export', params: query, filename }
}

/**
 * GET /system/user/profile
 * `data` IS the SysUser (no `{ user, roleGroup }` wrapper) — roleGroup/postGroup
 * are not part of this response and are derived client-side from `roles`.
 */
export function getProfile() {
  return request.get<AjaxResult<SysUser>>('/system/user/profile')
}

/** PUT /system/user/profile — body is the SysUser fields being edited */
export function updateProfile(data: SysUser) {
  return request.put<AjaxResult>('/system/user/profile', data)
}

/** PUT /system/user/profile/updatePwd — body { oldPassword, newPassword } */
export function updateUserPwd(oldPassword: string, newPassword: string) {
  return request.put<AjaxResult>('/system/user/profile/updatePwd', { oldPassword, newPassword })
}
