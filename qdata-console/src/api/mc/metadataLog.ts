import { request } from '@/api/client'
import type { AjaxResult, PageQuery } from '@/api/types'

/**
 * 元数据变更记录（采集任务写下的版本快照）。
 *
 * 后端两套日志接口都是标准分页 `{ data: { rows, total } }`：
 *   GET /mc/mcTableLog/list   —— 表级变更（表注释 / 字段结构 / 索引 / 存储大小）
 *   GET /mc/mcColumnLog/list  —— 字段级变更（注释 / 类型 / 长度 / 精度 / 主键 / 可空 …）
 * 字段日志没有 tableName 列，按表筛选要传 `tableId`。
 */
export interface McTableLogItem {
  id: number
  tableId?: number
  tableName?: string
  tableComment?: string
  dbName?: string
  version?: string
  storageSize?: number | null
  updateType?: string | null
  updateMsg?: string | null
  createBy?: string
  createTime?: string
  remark?: string
}

export interface McTableLogQuery extends PageQuery {
  tableName?: string
  updateType?: string
  projectId?: number
  projectCode?: string
  /** true 时排除「仅存储大小变化」的例行记录 */
  excludeStorageOnly?: boolean
}

export interface McColumnLogItem {
  id: number
  columnId?: number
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
  version?: number | null
  updateType?: string | null
  updateMsg?: string | null
  createBy?: string
  createTime?: string
}

export interface McColumnLogQuery extends PageQuery {
  tableId?: number
  columnName?: string
  updateType?: string
  projectId?: number
  projectCode?: string
}

/** GET /mc/mcTableLog/list */
export function listMcTableLogs(query?: McTableLogQuery) {
  return request.get<AjaxResult<{ rows?: McTableLogItem[]; total?: number }>>('/mc/mcTableLog/list', query)
}

/** GET /mc/mcColumnLog/list */
export function listMcColumnLogs(query?: McColumnLogQuery) {
  return request.get<AjaxResult<{ rows?: McColumnLogItem[]; total?: number }>>('/mc/mcColumnLog/list', query)
}
