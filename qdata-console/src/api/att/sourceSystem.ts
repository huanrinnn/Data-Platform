import { request } from '@/api/client'
import type { AjaxResult, PageQuery, TableDataInfo } from '@/api/types'

/**
 * 来源系统（基础配置 → 来源系统）
 *
 * 资产目录里"数据来自哪个业务系统"就是这张表；`responsiblePerson` / `contactPerson`
 * 在库里存的是用户 id，列表里返回的 `*Name` 是后端 join 出来的昵称。
 */
export interface SourceSystemItem {
  id: number
  name?: string
  type?: string
  sortOrder?: number
  description?: string
  /** 负责人用户 id / 昵称 */
  responsiblePerson?: string
  responsiblePersonName?: string
  /** 联系人用户 id / 昵称 */
  contactPerson?: string
  contactPersonName?: string
  validFlag?: boolean
  createBy?: string
  createTime?: string
  remark?: string
}

export interface SourceSystemQuery extends PageQuery {
  name?: string
  type?: string
  responsiblePerson?: string
}

/** GET /att/sourceSystem/list —— CommonResult 嵌套分页：{ code, msg, data: { rows, total } } */
export function listSourceSystem(query?: SourceSystemQuery) {
  return request.get<AjaxResult<{ rows?: SourceSystemItem[]; total?: number }>>('/att/sourceSystem/list', query)
}

/** GET /att/sourceSystem/{id} */
export function getSourceSystem(id: number) {
  return request.get<AjaxResult<SourceSystemItem>>(`/att/sourceSystem/${id}`)
}

/** POST /att/sourceSystem */
export function addSourceSystem(data: Partial<SourceSystemItem>) {
  return request.post<AjaxResult<number>>('/att/sourceSystem', data)
}

/** PUT /att/sourceSystem */
export function updateSourceSystem(data: Partial<SourceSystemItem>) {
  return request.put<AjaxResult<number>>('/att/sourceSystem', data)
}

/** DELETE /att/sourceSystem/{ids} */
export function deleteSourceSystem(ids: number | number[]) {
  const value = Array.isArray(ids) ? ids.join(',') : ids
  return request.delete<AjaxResult<number>>(`/att/sourceSystem/${value}`)
}
