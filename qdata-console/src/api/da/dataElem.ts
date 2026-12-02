import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'

/**
 * 标准数据元 & 资产字段绑定（后端在 dp 模块）
 *
 * - 数据元列表：GET /dp/dataElem/getDpDataElemList（不分页，适合下拉）
 * - 绑定关系：  POST /dp/dataElemAssetRel  { dataElemId, assetId, tableName, columnId, columnName }
 *               GET  /dp/dataElemAssetRel/list?assetId=xx
 *               DELETE /dp/dataElemAssetRel/{ids}
 *
 * 业务约定：一个数据元可以被多个字段绑定（多对一），所以这里按"字段"逐条绑。
 */
export interface DataElem {
  id?: number
  name?: string
  engName?: string
  dataElemCode?: string
  columnType?: string
  [key: string]: unknown
}

export interface DataElemAssetRel {
  id?: number
  dataElemId?: string | number
  dataElemType?: string
  assetId?: string | number
  tableName?: string
  columnId?: string | number
  columnName?: string
  [key: string]: unknown
}

/** GET /dp/dataElem/getDpDataElemList —— 全部数据元（下拉用） */
export function listDataElems() {
  return request.get<AjaxResult<DataElem[]>>('/dp/dataElem/getDpDataElemList', {}, {
    headers: { hideErrorMessage: true },
  })
}

/** GET /dp/dataElemAssetRel/list?assetId= —— 某资产已绑定的字段-数据元关系 */
export function listAssetColumnRels(assetId: number) {
  return request.get<AjaxResult<{ rows?: DataElemAssetRel[] }>>(
    '/dp/dataElemAssetRel/list',
    { pageNum: 1, pageSize: 500, assetId },
    { headers: { hideErrorMessage: true } },
  )
}

/** POST /dp/dataElemAssetRel —— 绑定 */
export function bindColumnDataElem(payload: {
  dataElemId: number
  assetId: number
  tableName: string
  columnId?: number
  columnName: string
}) {
  return request.post<AjaxResult>('/dp/dataElemAssetRel', {
    dataElemType: '1',
    dataElemId: String(payload.dataElemId),
    assetId: String(payload.assetId),
    tableName: payload.tableName,
    columnId: payload.columnId != null ? String(payload.columnId) : undefined,
    columnName: payload.columnName,
  })
}

/** DELETE /dp/dataElemAssetRel/{ids} —— 解绑 */
export function unbindColumnDataElem(relId: number) {
  return request.delete<AjaxResult>(`/dp/dataElemAssetRel/${relId}`)
}

/** GET /dp/dataElemRuleRel/list?dataElemId= —— 数据元上预设的规则（用于自动生成质量任务） */
export function listDataElemRules(dataElemId: number) {
  return request.get<AjaxResult<{ rows?: Array<Record<string, unknown>> }>>(
    '/dp/dataElemRuleRel/list',
    { pageNum: 1, pageSize: 200, dataElemId },
    { headers: { hideErrorMessage: true } },
  )
}
