import { request } from '@/api/client'
import type { AjaxResult, PageQuery, TableDataInfo } from '@/api/types'

/** Mirrors tech.qiantong.qdata.common.core.domain.entity.SysDictData */
export interface SysDictData {
  dictCode?: number
  dictSort?: number
  dictLabel?: string
  dictValue?: string
  dictType?: string
  cssClass?: string
  listClass?: string
  isDefault?: string
  status?: string
  remark?: string
}

/** Mirrors SysDictType */
export interface SysDictType {
  dictId?: number
  dictName?: string
  dictType?: string
  status?: string
  remark?: string
  createTime?: string
}

/** GET /system/dict/data/type/{dictType} — values for one dictionary */
export function getDictByType(dictType: string) {
  return request.get<AjaxResult<SysDictData[]>>(`/system/dict/data/type/${dictType}`, undefined, {
    headers: { hideErrorMessage: true },
  })
}

/** GET /system/dict/type/list */
export function listDictType(query: PageQuery & { dictName?: string; dictType?: string; status?: string }) {
  return request.get<TableDataInfo<SysDictType>>('/system/dict/type/list', query)
}

/** GET /system/dict/data/list */
export function listDictData(query: PageQuery & { dictType?: string; dictLabel?: string; status?: string }) {
  return request.get<TableDataInfo<SysDictData>>('/system/dict/data/list', query)
}

/** GET /system/dict/type/optionselect */
export function dictTypeOptions() {
  return request.get<AjaxResult<SysDictType[]>>('/system/dict/type/optionselect')
}

/** GET /system/dict/type/{dictId} */
export function getDictType(dictId: number) {
  return request.get<AjaxResult<SysDictType>>(`/system/dict/type/${dictId}`)
}

/** POST /system/dict/type */
export function addDictType(data: SysDictType) {
  return request.post<AjaxResult>('/system/dict/type', data)
}

/** PUT /system/dict/type */
export function updateDictType(data: SysDictType) {
  return request.put<AjaxResult>('/system/dict/type', data)
}

/** DELETE /system/dict/type/{dictIds} — backend always answers success() */
export function deleteDictType(dictIds: number | number[]) {
  const ids = Array.isArray(dictIds) ? dictIds.join(',') : dictIds
  return request.delete<AjaxResult>(`/system/dict/type/${ids}`)
}

/** DELETE /system/dict/type/refreshCache */
export function refreshDictCache() {
  return request.delete<AjaxResult>('/system/dict/type/refreshCache')
}
