import { request } from '@/api/client'
import type { AjaxResult, PageQuery } from '@/api/types'

/** 数据服务应用（att_client）与授权关系（att_client_api_rel） */
export interface DsClientItem {
  id?: number
  name?: string
  type?: string
  secret?: string
  homepageUrl?: string
  allowUrl?: string
  syncUrl?: string
  logo?: string
  description?: string
  publicFlag?: string
  createBy?: string
  createTime?: string
  updateTime?: string
  [key: string]: unknown
}

export interface DsClientApiRel {
  id?: number
  clientId?: number
  apiId?: number
  pvFlag?: string
  startTime?: string
  endTime?: string
  status?: string
  [key: string]: unknown
}

/** GET /att/client/list */
export function listDsClients(query?: PageQuery & { name?: string }) {
  return request.get<AjaxResult<{ rows?: DsClientItem[]; total?: number }>>('/att/client/list', query)
}

/** POST /att/client */
export function createDsClient(data: Partial<DsClientItem>) {
  return request.post<AjaxResult<number>>('/att/client', data)
}

/** PUT /att/client */
export function updateDsClient(data: Partial<DsClientItem>) {
  return request.put<AjaxResult<number>>('/att/client', data)
}

/** DELETE /att/client/{ids} */
export function deleteDsClient(id: number | number[]) {
  const value = Array.isArray(id) ? id.join(',') : id
  return request.delete<AjaxResult<number>>(`/att/client/${value}`)
}

/** POST /att/client/reset/secret?id= */
export function resetDsClientSecret(id: number) {
  return request.post<AjaxResult<string>>(`/att/client/reset/secret?id=${id}`)
}

/** GET /att/clientApiRel/list?clientId= */
export function listDsClientApiRels(clientId: number) {
  return request.get<AjaxResult<{ rows?: DsClientApiRel[]; total?: number }>>('/att/clientApiRel/list', {
    clientId,
    pageNum: 1,
    pageSize: 100,
  })
}

/** POST /att/clientApiRel */
export function addDsClientApiRel(data: Partial<DsClientApiRel>) {
  return request.post<AjaxResult<number>>('/att/clientApiRel', data)
}

/** DELETE /att/clientApiRel/{ids} */
export function deleteDsClientApiRel(id: number) {
  return request.delete<AjaxResult<number>>(`/att/clientApiRel/${id}`)
}
