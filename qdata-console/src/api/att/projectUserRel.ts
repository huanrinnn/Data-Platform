import { request } from '@/api/client'
import type { AjaxResult, TableDataInfo } from '@/api/types'

/** 项目成员（后端把用户信息 join 进来了） */
export interface ProjectMember {
  id?: number
  projectId?: number
  userId?: number
  nickName?: string
  userName?: string
  phoneNumber?: string
  deptName?: string
  /** 角色名，逗号分隔 */
  roleStr?: string
  roleIdList?: number[]
  userIdList?: number[]
  remark?: string
  createTime?: string
}

/** 项目角色（后端直接用 SysRole 承载） */
export interface ProjectRole {
  roleId?: number
  roleName?: string
  roleKey?: string
  roleSort?: number
  /** 数据范围：1 全部 / 2 自定义 / 3 本部门 / 4 本部门及以下 / 5 仅本人 */
  dataScope?: string
  status?: string
  projectId?: number
  remark?: string
  createTime?: string
}

export interface MemberQuery {
  pageNum?: number
  pageSize?: number
  projectId?: number
  nickName?: string
  userName?: string
}

/** GET /att/projectUserRel/list —— data.{rows,total} */
export function listMembers(query: MemberQuery) {
  return request.get<AjaxResult<{ rows?: ProjectMember[]; total?: number }>>(
    '/att/projectUserRel/list',
    query,
  )
}

/** GET /att/projectUserRel/{id} */
export function getMember(id: number) {
  return request.get<AjaxResult<ProjectMember>>(`/att/projectUserRel/${id}`)
}

/** POST /att/projectUserRel/addUserListAndRoleList —— 批量给项目加成员并指定角色 */
export function addMembers(data: {
  projectId: number
  userIdList: number[]
  roleIdList?: number[]
  remark?: string
}) {
  return request.post<AjaxResult<boolean>>('/att/projectUserRel/addUserListAndRoleList', data, {
    headers: { hideErrorMessage: true },
  })
}

/** PUT /att/projectUserRel/editUserListAndRoleList */
export function updateMembers(data: {
  id?: number
  projectId: number
  userIdList: number[]
  roleIdList?: number[]
}) {
  return request.put<AjaxResult<number>>('/att/projectUserRel/editUserListAndRoleList', data, {
    headers: { hideErrorMessage: true },
  })
}

/** DELETE /att/projectUserRel/{ids} */
export function removeMember(id: number | number[]) {
  const value = Array.isArray(id) ? id.join(',') : id
  return request.delete<AjaxResult>(`/att/projectUserRel/${value}`)
}

// ---------- 项目角色 ----------

/** GET /att/projectUserRel/role/list —— 顶层 rows/total */
export function listProjectRoles(query: { pageNum?: number; pageSize?: number; projectId?: number; roleName?: string }) {
  return request.get<TableDataInfo<ProjectRole>>('/att/projectUserRel/role/list', query)
}

/** POST /att/projectUserRel/role —— 入参是 SysRole */
export function addProjectRole(role: ProjectRole) {
  return request.post<AjaxResult>('/att/projectUserRel/role', role, {
    headers: { hideErrorMessage: true },
  })
}

/** PUT /att/projectUserRel/role */
export function updateProjectRole(role: ProjectRole) {
  return request.put<AjaxResult>('/att/projectUserRel/role', role, {
    headers: { hideErrorMessage: true },
  })
}

/** DELETE /att/projectUserRel/role/{roleIds} */
export function removeProjectRole(roleIds: number | number[]) {
  const value = Array.isArray(roleIds) ? roleIds.join(',') : roleIds
  return request.delete<AjaxResult>(`/att/projectUserRel/role/${value}`)
}

/** PUT /att/projectUserRel/role/changeStatus */
export function changeProjectRoleStatus(data: { roleId: number; status: string }) {
  return request.put<AjaxResult>('/att/projectUserRel/role/changeStatus', data)
}

/** 角色已分配用户 */
export function listAllocatedUsers(query: { roleId: number; pageNum?: number; pageSize?: number }) {
  return request.get<TableDataInfo<{ userId: number; nickName?: string; userName?: string }>>(
    '/att/projectUserRel/role/authUser/allocatedList',
    query,
  )
}

/** 角色未分配用户 */
export function listUnallocatedUsers(query: { roleId: number; pageNum?: number; pageSize?: number }) {
  return request.get<TableDataInfo<{ userId: number; nickName?: string; userName?: string }>>(
    '/att/projectUserRel/role/authUser/unallocatedList',
    query,
  )
}

/** 给角色批量授权用户 */
export function selectAllUsers(data: { roleId: number; userIds: number[] }) {
  return request.put<AjaxResult>('/att/projectUserRel/role/authUser/selectAll', null, {
    params: { roleId: data.roleId, userIds: data.userIds.join(',') },
  })
}

/** 取消角色下某批用户 */
export function cancelUsers(data: { roleId: number; userIds: number[] }) {
  return request.put<AjaxResult>('/att/projectUserRel/role/authUser/cancelAll', null, {
    params: { roleId: data.roleId, userIds: data.userIds.join(',') },
  })
}

/** 项目角色下拉（给"新增成员"用） */
export function listProjectRoleOptions(projectId: number) {
  return request.get<AjaxResult<ProjectRole[]>>('/att/projectUserRel/role/optionselect', { projectId })
}
