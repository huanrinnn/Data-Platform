import { request } from '@/api/client'
import type { AjaxResult, PageQuery, TableDataInfo } from '@/api/types'

export interface SysConfig {
  configId?: number
  configName?: string
  configKey?: string
  configValue?: string
  configType?: string
  createTime?: string
  remark?: string
}

export interface SysNotice {
  noticeId?: number
  noticeTitle?: string
  noticeType?: string
  noticeContent?: string
  status?: string
  topFlag?: string
  alertFlag?: string
  alertStartTime?: string
  alertEndTime?: string
  noticeContentText?: string
  createBy?: string
  createTime?: string
  remark?: string
}

/** GET /system/config/list */
export function listConfig(query: PageQuery & { configName?: string; configKey?: string; configType?: string }) {
  return request.get<TableDataInfo<SysConfig>>('/system/config/list', query)
}

/** GET /system/config/{configId} */
export function getConfig(configId: number) {
  return request.get<AjaxResult<SysConfig>>(`/system/config/${configId}`)
}

/** GET /system/config/configKey/{configKey} — returns the raw value as a String */
export function getConfigValue(configKey: string) {
  return request.get<AjaxResult<string>>(`/system/config/configKey/${configKey}`)
}

/** POST /system/config */
export function addConfig(data: SysConfig) {
  return request.post<AjaxResult>('/system/config', data)
}

/** PUT /system/config */
export function updateConfig(data: SysConfig) {
  return request.put<AjaxResult>('/system/config', data)
}

/** DELETE /system/config/{configIds} */
export function deleteConfig(configIds: number | number[]) {
  const ids = Array.isArray(configIds) ? configIds.join(',') : configIds
  return request.delete<AjaxResult>(`/system/config/${ids}`)
}

/** DELETE /system/config/refreshCache */
export function refreshConfigCache() {
  return request.delete<AjaxResult>('/system/config/refreshCache')
}

/** GET /system/notice/list */
export function listNotice(query: PageQuery & { noticeTitle?: string; noticeType?: string; createBy?: string }) {
  return request.get<TableDataInfo<SysNotice>>('/system/notice/list', query)
}

/** GET /system/notice/one?noticeId= — note: query param, not a path param */
export function getNotice(noticeId: number) {
  return request.get<AjaxResult<SysNotice>>('/system/notice/one', { noticeId })
}

/** GET /system/notice/alertNotice — may resolve with no data; callers must null-check */
export function alertNotice() {
  return request.get<AjaxResult<SysNotice | undefined>>('/system/notice/alertNotice', undefined, {
    headers: { hideErrorMessage: true },
  })
}

/** POST /system/notice */
export function addNotice(data: SysNotice) {
  return request.post<AjaxResult>('/system/notice', data)
}

/** PUT /system/notice */
export function updateNotice(data: SysNotice) {
  return request.put<AjaxResult>('/system/notice', data)
}

/** DELETE /system/notice/{noticeIds} */
export function deleteNotice(noticeIds: number | number[]) {
  const ids = Array.isArray(noticeIds) ? noticeIds.join(',') : noticeIds
  return request.delete<AjaxResult>(`/system/notice/${ids}`)
}
