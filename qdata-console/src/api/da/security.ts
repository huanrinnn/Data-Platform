import { request } from '@/api/client'
import type { AjaxResult, PageQuery } from '@/api/types'

/**
 * 数据安全：敏感等级 + 资产字段分级。
 *
 * - 等级本身是「起止位 + 掩码字符」的脱敏规则（/da/sensitiveLevel）
 * - 字段绑定落在 da_asset_column.sensitive_level_id，走独立接口，
 *   避免通用编辑接口顺带改动字段上的数据元关系。
 */
export interface SensitiveLevel {
  id?: number
  sensitiveLevel?: string
  sensitiveRule?: string
  startCharLoc?: number | null
  endCharLoc?: number | null
  maskCharacter?: string
  onlineFlag?: string
  description?: string
  createBy?: string
  createTime?: string
  [key: string]: unknown
}

export interface SensitiveColumn {
  id?: number
  assetId?: string
  columnName?: string
  columnComment?: string
  columnType?: string
  columnLength?: number | null
  columnScale?: number | null
  sensitiveLevelId?: string | number | null
  sensitiveLevelName?: string
  [key: string]: unknown
}

export interface SensitiveColumnQuery extends PageQuery {
  assetId?: number | string
  sensitiveLevelId?: number | string
  onlySensitive?: boolean
}

/** GET /da/sensitiveLevel/list */
export function listSensitiveLevels(query?: PageQuery & { sensitiveLevel?: string }) {
  return request.get<AjaxResult<{ rows?: SensitiveLevel[]; total?: number }>>('/da/sensitiveLevel/list', query)
}

/** GET /da/assetColumn/list —— 带安全过滤时可跨资产查询（后端已放开 assetId 必填） */
export function listSensitiveColumns(query?: SensitiveColumnQuery) {
  return request.get<AjaxResult<{ rows?: SensitiveColumn[]; total?: number }>>('/da/assetColumn/list', query)
}

/**
 * PUT /da/assetColumn/sensitiveLevel —— 只改字段敏感等级
 * levelId 传 null 表示取消分级。
 */
export function updateColumnSensitiveLevel(id: number, levelId: number | null) {
  return request.put<AjaxResult<number>>('/da/assetColumn/sensitiveLevel', {
    id,
    sensitiveLevelId: levelId == null ? null : String(levelId),
  })
}
