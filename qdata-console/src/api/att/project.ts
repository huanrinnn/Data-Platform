import { request } from '@/api/client'
import type { AjaxResult, PageQuery, TableDataInfo } from '@/api/types'

/**
 * 项目（基础配置 → 项目管理）
 *
 * `code` 不用前端填：后端创建时没传会生成一个雪花 id 风格的编码（见 AttProjectServiceImpl）。
 * `managerId` 是负责人用户 id，后端会顺带建"项目成员 + 项目内角色"关系，所以不能随便填。
 */
export interface ProjectItem {
  id: number
  name?: string
  code?: string
  managerId?: number
  /** 负责人昵称，后端 join 出来的 */
  nickName?: string
  managerPhone?: string
  description?: string
  validFlag?: boolean
  createBy?: string
  createTime?: string
  remark?: string
}

export interface ProjectQuery extends PageQuery {
  name?: string
  managerId?: number
  validFlag?: boolean
}

/** GET /att/project/list —— 分页形态是 CommonResult 嵌套：{ code, msg, data: { rows, total } } */
export function listProject(query?: ProjectQuery) {
  return request.get<AjaxResult<{ rows?: ProjectItem[]; total?: number }>>('/att/project/list', query)
}

/** GET /att/project/{id} */
export function getProject(id: number) {
  return request.get<AjaxResult<ProjectItem>>(`/att/project/${id}`)
}

/** POST /att/project —— 后端自动生成 code，并给负责人建成员/角色关系 */
export function addProject(data: Partial<ProjectItem>) {
  return request.post<AjaxResult<number>>('/att/project', data)
}

/** PUT /att/project */
export function updateProject(data: Partial<ProjectItem>) {
  return request.put<AjaxResult<number>>('/att/project', data)
}

/** DELETE /att/project/{ids} */
export function deleteProject(ids: number | number[]) {
  const value = Array.isArray(ids) ? ids.join(',') : ids
  return request.delete<AjaxResult<number>>(`/att/project/${value}`)
}

/** GET /att/project/editProjectStatus/{id}/{status} —— 1 启用 / 0 停用 */
export function editProjectStatus(id: number, status: 0 | 1) {
  return request.get<AjaxResult>(`/att/project/editProjectStatus/${id}/${status}`)
}

/** GET /att/project/currentUser/list —— 当前用户可见的项目（选择器用，不分页） */
export function listCurrentUserProjects() {
  return request.get<TableDataInfo<ProjectItem>>('/att/project/currentUser/list')
}
