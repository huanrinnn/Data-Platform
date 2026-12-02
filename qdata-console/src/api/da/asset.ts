import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'

/**
 * 数据资产（/da/asset）
 *
 * 契约速记（已按运行中的后端核对）：
 *  - 列表 `/da/asset/list` 返回 `data = { rows, total }`
 *  - 单条 `/da/asset/{id}` 与列表行同构
 *  - 资产树 `/da/asset/getTreeData` 返回 `data = [3 个根节点]`（业务分类 / 数据域 / 主题域），
 *    节点形如 `{ id, parentId, name, type, otherData:{code,engName,tooltipStr}, children[] }`
 *  - 字段 `/da/assetColumn/getColumnByAssetId?assetId=` 直接返回数组
 */
export interface DaAsset {
  id?: number
  name?: string
  type?: string
  tableType?: string
  tableName?: string
  tableComment?: string
  dataCount?: number
  fieldCount?: number
  status?: string
  source?: string
  description?: string
  datasourceId?: number
  datasourceName?: string
  datasourceIp?: string
  datasourceType?: string
  dataLayerId?: number
  dataLayerName?: string
  dataLayerEngName?: string
  businessCategoryId?: number
  businessCategoryName?: string
  dataDomainId?: number
  dataDomainName?: string
  themeDomainId?: number
  themeDomainName?: string
  themeDomainCode?: string
  /** 标签多选：后端字段是 tagIdList（List<Long>） */
  tagIdList?: number[]
  /** 已打标签 id / 名称（列表接口直接返回，批量打标用它们算并集） */
  tagIds?: Array<number | string>
  tagNames?: string | string[]
  createBy?: string
  createTime?: string
  updateBy?: string
  updateTime?: string
  projectId?: number
  projectCode?: string
  [key: string]: unknown
}

export interface DaAssetColumn {
  id?: number
  assetId?: number
  /** 后端字段名是 columnName / columnComment，不是 engName / cnName */
  columnName?: string
  columnComment?: string
  columnType?: string
  columnLength?: number
  columnScale?: number
  pkFlag?: string
  nullableFlag?: string
  sensitiveLevelId?: string | number | null
  sensitiveLevelName?: string
  description?: string
  [key: string]: unknown
}

export interface AssetTreeNode {
  id?: number | null
  parentId?: number | null
  name?: string
  type?: string
  otherData?: { code?: string; engName?: string; tooltipStr?: string }
  children?: AssetTreeNode[]
}

export interface AssetQuery {
  pageNum?: number
  pageSize?: number
  projectId?: number
  projectCode?: string
  keyword?: string
  name?: string
  datasourceId?: number
  dataLayerId?: number
  datasourceCategoryId?: number
  businessCategoryId?: number
  dataDomainId?: number
  themeDomainId?: number
  /** 标签多选：后端字段是 tagIdList（List<Long>） */
  tagIdList?: number[]
  status?: string
  type?: string
}

/** GET /da/asset/list —— 资产分页（data 里是 {rows,total}） */
export function listAssetPage(query: AssetQuery) {
  return request.get<AjaxResult<{ rows?: DaAsset[]; total?: number }>>('/da/asset/list', query)
}

/** GET /da/asset/{id} */
export function getAsset(id: number) {
  return request.get<AjaxResult<DaAsset>>(`/da/asset/${id}`)
}

/** GET /da/asset/getTreeData —— 三种视图的分类树 */
export function getAssetTree() {
  return request.get<AjaxResult<AssetTreeNode[]>>('/da/asset/getTreeData')
}

/** GET /da/assetColumn/getColumnByAssetId —— 资产字段列表 */
export function listAssetColumns(assetId: number) {
  return request.get<AjaxResult<DaAssetColumn[]>>('/da/assetColumn/getColumnByAssetId', { assetId })
}

/** GET /da/asset/dataLineage/{id} —— 血缘 */
export function getAssetLineage(id: number) {
  return request.get<AjaxResult<unknown>>(`/da/asset/dataLineage/${id}`, undefined, {
    headers: { hideErrorMessage: true },
  })
}

/** POST /da/asset/preview —— 样例数据 */
export function previewAsset(payload: { id: number; limit?: number }) {
  return request.post<AjaxResult<unknown>>('/da/asset/preview', payload, {
    headers: { hideErrorMessage: true },
  })
}

/** 样例数据的列描述（后端返回对象，不是字符串） */
export interface AssetPreviewColumn {
  field?: string
  en?: string
  cn?: string
  columnKey?: boolean
  columnNullable?: boolean
}

export interface AssetPreview {
  total?: number
  columns?: Array<AssetPreviewColumn | string>
  tableData?: Array<Record<string, unknown>>
}

/**
 * POST /da/asset/preview —— 样例数据
 * 入参必须带 pageNum/pageSize（后端 getColumnData 强校验，缺了会抛"请传分页参数"）
 */
export function previewAssetData(payload: { id: number; pageNum?: number; pageSize?: number }) {
  return request.post<AjaxResult<AssetPreview>>(
    '/da/asset/preview',
    { id: payload.id, pageNum: String(payload.pageNum ?? 1), pageSize: String(payload.pageSize ?? 5) },
    { headers: { hideErrorMessage: true } },
  )
}

export interface AssetOperateLog {
  id?: number
  assetId?: number
  operateType?: string
  operateDesc?: string
  createBy?: string
  createTime?: string
  [key: string]: unknown
}

/** GET /da/assetOperateLog/list —— 资产操作日志 */
export function listAssetOperateLogs(query: { assetId?: number; pageNum?: number; pageSize?: number }) {
  return request.get<AjaxResult<{ rows?: AssetOperateLog[]; total?: number }>>(
    '/da/assetOperateLog/list',
    query,
    { headers: { hideErrorMessage: true } },
  )
}
/** DELETE /da/asset/{id} —— 删除资产登记（不动底层库表） */
export function deleteAsset(id: number) {
  return request.delete<AjaxResult>(`/da/asset/${id}`)
}
