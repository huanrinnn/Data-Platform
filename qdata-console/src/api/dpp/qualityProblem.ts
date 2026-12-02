import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'

/**
 * 问题数据（稽核明细）。后端：/dpp/evaluateLog，实际是转发到质量执行器（8083）。
 *
 * 实测要点（踩过坑，别再改回去）：
 *  - 汇总：`GET /dpp/evaluateLog/list?taskLogId=<dpp_quality_log.id>`，返回 `data.rows`
 *  - 明细：`GET /dpp/evaluateLog/pageErrorData`，参数是 **reportId = dpp_evaluate_log.id**
 *          （不是 taskLogId/evaluateId，传 id 会 500），返回 **`data.content`**（Spring Page）
 *  - 每条明细：`{ id, reportId, count, errorCount, dataJsonStr }`，dataJsonStr 是问题行的原始数据
 *  - 处理：`POST /dpp/evaluateLog/updateErrorData`，载荷含 reportId / dataIssueId / updatedData
 */

/** 按规则汇总的一行（dpp_evaluate_log） */
export interface QualityProblemRow {
  id?: number
  tableName?: string
  columnName?: string
  ruleCode?: string
  ruleName?: string
  dimensionType?: string
  ruleDescription?: string
  taskLogId?: string | number
  evaluateId?: string | number
  total?: number
  problemTotal?: number
  checkDate?: string
  [key: string]: unknown
}

/** 问题明细的一行（执行器返回） */
export interface QualityErrorDataRow {
  id?: string
  reportId?: string
  count?: number
  errorCount?: number
  /** 问题数据原始 JSON 字符串 */
  dataJsonStr?: string
  [key: string]: unknown
}

/** GET /dpp/evaluateLog/list?taskLogId= —— 某次执行下的问题汇总（按规则） */
export function listProblemsByLog(taskLogId: number | string) {
  return request.get<AjaxResult<{ rows?: QualityProblemRow[] }>>(
    '/dpp/evaluateLog/list',
    { pageNum: 1, pageSize: 200, taskLogId },
    { headers: { hideErrorMessage: true } },
  )
}

/** GET /dpp/evaluateLog/pageErrorData —— 问题明细；reportId 必须传规则行 id */
export function pageErrorData(query: { reportId: number | string; pageNum?: number; pageSize?: number }) {
  return request.get<AjaxResult<{ content?: QualityErrorDataRow[]; totalElements?: number }>>(
    '/dpp/evaluateLog/pageErrorData',
    { pageNum: 1, pageSize: 20, ...query },
    { headers: { hideErrorMessage: true } },
  )
}

/** POST /dpp/evaluateLog/updateErrorData —— 处理问题数据（改值/改状态同一接口） */
export function updateErrorData(payload: {
  reportId: string
  dataIssueId?: string
  updateType?: string
  remark?: string
  updatedData?: Record<string, unknown>
}) {
  return request.post<AjaxResult<boolean>>('/dpp/evaluateLog/updateErrorData', payload)
}
