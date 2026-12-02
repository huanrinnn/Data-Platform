import { request } from '@/api/client'
import type { AjaxResult, PageQuery } from '@/api/types'

/** 数据服务调用日志（ds_api_log） */
export interface DsApiLogItem {
  id?: number
  apiId?: number
  apiName?: string
  catId?: number
  catCode?: string
  catName?: string
  reqMethod?: string
  callerId?: string
  callerBy?: string
  callerIp?: string
  callerUrl?: string
  callerParams?: string
  callerStartDate?: string
  callerEndDate?: string
  callerSize?: number
  callerTime?: number
  msg?: string
  status?: number
  createTime?: string
  [key: string]: unknown
}

export interface DsApiLogQuery extends PageQuery {
  apiId?: number
  apiName?: string
  status?: string
  callerId?: string
}

/** GET /ds/apiLog/list */
export function listDsApiLogs(query?: DsApiLogQuery) {
  return request.get<AjaxResult<{ rows?: DsApiLogItem[]; total?: number }>>('/ds/apiLog/list', query)
}

/** GET /ds/apiLog/{id} */
export function getDsApiLog(id: number) {
  return request.get<AjaxResult<DsApiLogItem>>(`/ds/apiLog/${id}`)
}
