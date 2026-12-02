import { request } from '@/api/client'
import type { AjaxResult, PageQuery } from '@/api/types'

/**
 * 数据服务（API 服务）。
 *
 * 后端把 SQL、数据源、参数都塞在两个 JSON 字符串里：
 *  - `configJson`：执行配置（sourceId / apiServiceType / sqlText / …）
 *  - `reqParams` / `resParams`：参数数组的 JSON
 * 前端负责拆装这两个字段，保存时再序列化回去。
 */
export interface DsReqParam {
  paramId?: number | null
  paramName: string
  paramComment?: string | null
  paramType?: string
  nullable?: string
  exampleValue?: string | null
  defaultValue?: string | null
  whereType?: string | null
}

export interface DsResParam {
  fieldId?: number | null
  fieldName: string
  fieldComment?: string
  dataType?: string
  dateFormat?: string | null
  exampleValue?: string | null
  fieldAliasName?: string
}

export interface DsExecuteConfig {
  sourceId?: string
  apiServiceType?: string
  tableId?: string
  tableName?: string
  dbName?: string
  dbType?: string
  sid?: string
  sqlText?: string
  reqParams?: DsReqParam[]
  resParams?: DsResParam[]
  headerJson?: unknown[]
  [key: string]: unknown
}

export interface DsApiItem {
  id?: number
  catId?: number
  catCode?: string
  catName?: string
  name?: string
  apiVersion?: string
  apiUrl?: string
  reqMethod?: string
  apiServiceType?: string
  resDataType?: string
  denyIp?: string
  configJson?: string
  reqParams?: string
  resParams?: string
  headerJson?: string
  description?: string
  status?: string
  createBy?: string
  createTime?: string
  updateTime?: string
  [key: string]: unknown
}

export interface DsApiQuery extends PageQuery {
  name?: string
  status?: string
  catCode?: string
}

/** GET /ds/api/list */
export function listDsApis(query?: DsApiQuery) {
  return request.get<AjaxResult<{ rows?: DsApiItem[]; total?: number }>>('/ds/api/list', query)
}

/** GET /ds/api/{id} */
export function getDsApi(id: number) {
  return request.get<AjaxResult<DsApiItem>>(`/ds/api/${id}`)
}

/** POST /ds/api —— 保存草稿/发布 */
export function createDsApi(data: Record<string, unknown>) {
  return request.post<AjaxResult<number>>('/ds/api', data)
}

/** PUT /ds/api */
export function updateDsApi(data: Record<string, unknown>) {
  return request.put<AjaxResult<number>>('/ds/api', data)
}

/** DELETE /ds/api/{id} */
export function deleteDsApi(id: number) {
  return request.delete<AjaxResult<number>>(`/ds/api/${id}`)
}

/** GET /ds/api/release/{id} */
export function releaseDsApi(id: number) {
  return request.get<AjaxResult>(`/ds/api/release/${id}`)
}

/** GET /ds/api/cancel/{id} */
export function cancelDsApi(id: number) {
  return request.get<AjaxResult>(`/ds/api/cancel/${id}`)
}

/** POST /ds/api/repeatFlag —— 名称/版本/路径重复校验 */
export function repeatFlagDsApi(data: { name?: string; apiVersion?: string; apiUrl?: string; id?: number }) {
  return request.post<AjaxResult<DsApiItem | null>>('/ds/api/repeatFlag', data)
}

/** POST /ds/api/sqlParse —— 从 SQL 解析请求参数与响应字段 */
export function sqlParseDsApi(data: { sourceId: string; sqlText: string }) {
  return request.post<AjaxResult<{ reqParams?: DsReqParam[]; resParams?: DsResParam[] }>>('/ds/api/sqlParse', data)
}

/** POST /ds/api/serviceTesting —— 接口调试（管理端，可提交整段 SQL） */
export function testDsApi(data: Record<string, unknown>) {
  return request.post<AjaxResult<unknown>>('/ds/api/serviceTesting', data)
}

/** POST /ds/api/trial/{id} —— 普通用户试用：只执行该 API 自己的 SQL */
export function trialDsApi(id: number, params: Record<string, unknown>) {
  return request.post<AjaxResult<unknown>>(`/ds/api/trial/${id}`, params)
}
