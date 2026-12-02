import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'
import { aesEncrypt } from '@/utils/aes'

/**
 * 数据查询（自助取数）
 *
 * 后端：`GET /da/dataSource/executeSqlQuery`
 *  - `id`：数据源 id（不是 datasourceId，传错会报"数据源详情信息查询失败"）
 *  - `sqlText`：**必须是 AES 密文**（明文直接 500「执行语句解密异常」）
 *  - `pageNum/pageSize`：分页，后端会包一层 `SELECT COUNT(*) FROM (...) TEMP`
 * 返回 `data = { data: [...], total }`。
 */
export interface QueryPageResult {
  data?: Array<Record<string, unknown>>
  total?: number
}

export function executeSqlQuery(payload: {
  datasourceId: number
  sql: string
  pageNum?: number
  pageSize?: number
}) {
  return request.get<AjaxResult<QueryPageResult>>(
    '/da/dataSource/executeSqlQuery',
    {
      id: payload.datasourceId,
      sqlText: aesEncrypt(stripTrailingLimit(payload.sql)),
      pageNum: payload.pageNum ?? 1,
      pageSize: payload.pageSize ?? 20,
    },
    { headers: { hideErrorMessage: true } },
  )
}

/**
 * 去掉用户自己写的 `LIMIT n[, m]`。
 *
 * 后端分页会拼 `... LIMIT offset, size`，SQL 里再带 LIMIT 就会变成
 * `limit 5 LIMIT 0 , 5` → MySQL 语法错误（实测踩过）。分页交给页面才对。
 */
export function stripTrailingLimit(sql: string): string {
  return sql.replace(/;?\s+limit\s+\d+(\s*,\s*\d+)?\s*;?\s*$/i, '').trim()
}
