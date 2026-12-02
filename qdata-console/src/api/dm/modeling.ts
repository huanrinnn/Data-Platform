import { request } from '@/api/client'
import type { AjaxResult, PageQuery } from '@/api/types'

/**
 * 数据建模 → 分类设置（轻量编目）
 *
 * 只保留三个维度：
 *  - 数据域：业务边界（客户域 / 订单域），资产目录的左侧树
 *  - 主题域：数据域下的业务主题，给后续模型使用；资产可按它筛选
 *  - 数仓分层：ODS/DWD/DWS/ADS 等技术属性，模型与资产各标一个
 *
 * 说明：`/dm/dataDomain`、`/dm/themeDomain`、`/dm/dataLayer` 的分页接口是
 * CommonResult 嵌套 `{ code, msg, data: { rows, total } }`，由 pageOf() 统一归一化。
 */
export interface DataDomain {
  id: number
  name?: string
  engName?: string
  ownerUserId?: number
  ownerUserName?: string
  description?: string
  validFlag?: boolean
  createTime?: string
}

export interface ThemeDomain {
  id: number
  code?: string
  name?: string
  engName?: string
  parentId?: number
  /** 所属数据域：数据域 → 主题域 两级树 */
  dataDomainId?: number
  ownerUserId?: number
  ownerUserName?: string
  dataLayerId?: number
  dataLayerName?: string
  description?: string
  validFlag?: boolean
  createTime?: string
}

export interface DataLayer {
  id: number
  name?: string
  engName?: string
  category?: string
  description?: string
  validFlag?: boolean
  createTime?: string
}

interface DomainQuery extends PageQuery {
  name?: string
}

function crud<T>(base: string) {
  return {
    list: (query?: Record<string, unknown>) => request.get<AjaxResult<{ rows?: T[]; total?: number }>>(`${base}/list`, query),
    /** 主题域接口返回的是普通数组，不是分页 */
    listArray: (query?: Record<string, unknown>) => request.get<AjaxResult<T[]>>(`${base}/list`, query),
    get: (id: number) => request.get<AjaxResult<T>>(`${base}/${id}`),
    add: (data: Partial<T>) => request.post<AjaxResult<number>>(base, data),
    update: (data: Partial<T>) => request.put<AjaxResult<number>>(base, data),
    remove: (ids: number | number[]) => {
      const value = Array.isArray(ids) ? ids.join(',') : ids
      return request.delete<AjaxResult<number>>(`${base}/${value}`)
    },
  }
}

const dataDomainApi = crud<DataDomain>('/dm/dataDomain')
const themeDomainApi = crud<ThemeDomain>('/dm/themeDomain')
const dataLayerApi = crud<DataLayer>('/dm/dataLayer')

/** GET /dm/dataDomain/list */
export const listDataDomain = (query?: DomainQuery) => dataDomainApi.list(query as Record<string, unknown>)
/** POST/PUT/DELETE /dm/dataDomain */
export const addDataDomain = dataDomainApi.add
export const updateDataDomain = dataDomainApi.update
export const deleteDataDomain = dataDomainApi.remove

/** GET /dm/themeDomain/list —— 这个接口返回的是普通数组，不是分页 */
export const listThemeDomain = (query?: DomainQuery) => themeDomainApi.listArray(query as Record<string, unknown>)
export const addThemeDomain = themeDomainApi.add
export const updateThemeDomain = themeDomainApi.update
export const deleteThemeDomain = themeDomainApi.remove

/** GET /dm/dataLayer/list */
export const listDataLayer = (query?: DomainQuery) => dataLayerApi.list(query as Record<string, unknown>)
export const addDataLayer = dataLayerApi.add
export const updateDataLayer = dataLayerApi.update
export const deleteDataLayer = dataLayerApi.remove
