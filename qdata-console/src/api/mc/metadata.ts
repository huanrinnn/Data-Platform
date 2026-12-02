import { request } from '@/api/client'
import type { AjaxResult, PageQuery } from '@/api/types'

/**
 * 元数据台账（数据治理 → 元数据）
 *
 * 采集任务把数据源里的表和字段登记进来，这里负责"治理 + 发布"：
 *  补全负责人/描述/安全等级 → 发布 → 生成数据资产（da_asset.table_id 回连）。
 * 发布后 status 置 1，资产目录立刻可见。
 */
export interface McTableItem {
  id: number
  tableName?: string
  tableComment?: string
  dbName?: string
  datasourceId?: number
  datasourceName?: string
  datasourceType?: string
  columnCount?: number
  rowCount?: number
  status?: string
  portalVisible?: string
  businessLeader?: number
  businessLeaderName?: string
  techLeader?: number
  techLeaderName?: string
  safetyLevelId?: number
  safetyLevelName?: string
  description?: string
  createTime?: string
  dataUpdateTime?: string
}

export interface McTableQuery extends PageQuery {
  tableName?: string
  datasourceId?: number
  status?: string
  projectId?: number
  projectCode?: string
}

/** GET /mc/table/list */
export function listMcTable(query?: McTableQuery) {
  return request.get<AjaxResult<{ rows?: McTableItem[]; total?: number }>>('/mc/table/list', query)
}

/** POST /mc/table/publish —— 把元数据表发布成资产（created/updated/skipped/failed/reasons） */
export function publishMcTables(ids: number[]) {
  return request.post<
    AjaxResult<{ created: number; updated: number; skipped: number; failed: number[]; reasons?: Record<string, string> }>
  >('/mc/table/publish', { ids })
}

/** PUT /mc/table —— 补全元数据信息（描述、负责人、安全等级等） */
export function updateMcTable(data: Partial<McTableItem>) {
  return request.put<AjaxResult<number>>('/mc/table', data)
}

/** GET /mc/table/{id} */
export function getMcTable(id: number) {
  return request.get<AjaxResult<McTableItem>>(`/mc/table/${id}`)
}

/** 元数据字段（字段级浏览 / 补中文名用） */
export interface McColumnItem {
  id: number
  tableId?: number
  columnName?: string
  columnComment?: string
  columnType?: string
  columnLength?: number | null
  columnPrecision?: number | null
  columnScale?: number | null
  defaultValue?: string
  pkFlag?: string
  fkFlag?: string
  nullableFlag?: string
  businessDefinition?: string
  safetyLevelId?: number | null
  safetyLevelName?: string
  version?: number
  createTime?: string
}

export interface McColumnQuery extends PageQuery {
  tableId?: number
  columnName?: string
}

/** GET /mc/column/list —— 按 tableId 取字段清单 */
export function listMcColumns(query?: McColumnQuery) {
  return request.get<AjaxResult<{ rows?: McColumnItem[]; total?: number }>>('/mc/column/list', query)
}

/** PUT /mc/column/sensitiveLevel —— 发布前给元数据字段分级（null 取消分级） */
export function updateMcColumnSensitiveLevel(id: number, levelId: number | null) {
  return request.put<AjaxResult<number>>('/mc/column/sensitiveLevel', {
    id,
    safetyLevelId: levelId,
  })
}
