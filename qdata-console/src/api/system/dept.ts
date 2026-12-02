import { request } from '@/api/client'
import type { AjaxResult, TableDataInfo } from '@/api/types'
import type { SysDept } from './user'

/** GET /system/dept/list — flat list; the client assembles the tree */
export function listDept(query?: { deptName?: string; status?: string }) {
  return request.get<AjaxResult<SysDept[]>>('/system/dept/list', query)
}

/** GET /system/dept/{deptId} */
export function getDept(deptId: number) {
  return request.get<AjaxResult<SysDept>>(`/system/dept/${deptId}`)
}

/** POST /system/dept */
export function addDept(data: SysDept) {
  return request.post<AjaxResult>('/system/dept', data)
}

/** PUT /system/dept */
export function updateDept(data: SysDept) {
  return request.put<AjaxResult>('/system/dept', data)
}

/** DELETE /system/dept/{deptId} */
export function deleteDept(deptId: number) {
  return request.delete<AjaxResult>(`/system/dept/${deptId}`)
}

/** GET /system/dept/list/exclude/{deptId} — used when re-parenting a node */
export function listDeptExcludeChild(deptId: number) {
  return request.get<AjaxResult<SysDept[]>>(`/system/dept/list/exclude/${deptId}`)
}

export type { SysDept }
export type DeptTableData = TableDataInfo<SysDept>
