import { request, download } from '@/api/client'
import type { AjaxResult, PageQuery, TableDataInfo } from '@/api/types'

/** Mirrors qdata-generator GenTable (subset the UI needs). */
export interface GenTable {
  tableId?: number
  tableName?: string
  tableComment?: string
  className?: string
  tplCategory?: string
  tplWebType?: string
  packageName?: string
  moduleName?: string
  businessName?: string
  functionName?: string
  functionAuthor?: string
  genType?: string
  genPath?: string
  createTime?: string
  updateTime?: string
  columns?: GenTableColumn[]
}

export interface GenTableColumn {
  columnId?: number
  columnName?: string
  columnComment?: string
  columnType?: string
  javaType?: string
  javaField?: string
  isPk?: string
  isIncrement?: string
  isRequired?: string
  isInsert?: string
  isEdit?: string
  isList?: string
  isQuery?: string
  queryType?: string
  htmlType?: string
  dictType?: string
  sort?: number
}

/** GET /tool/gen/list — already imported tables */
export function listGenTable(query: PageQuery & { tableName?: string; tableComment?: string }) {
  return request.get<TableDataInfo<GenTable>>('/tool/gen/list', query)
}

/** GET /tool/gen/db/list — tables in the current database, not yet imported */
export function listDbTable(query: PageQuery & { tableName?: string; tableComment?: string }) {
  return request.get<TableDataInfo<GenTable>>('/tool/gen/db/list', query)
}

/** GET /tool/gen/{tableId} */
export function getGenTable(tableId: number) {
  return request.get<AjaxResult<GenTable>>(`/tool/gen/${tableId}`)
}

/** GET /tool/gen/column/{tableId} */
export function listGenColumns(tableId: number) {
  return request.get<TableDataInfo<GenTableColumn>>(`/tool/gen/column/${tableId}`)
}

/** PUT /tool/gen */
export function updateGenTable(data: GenTable) {
  return request.put<AjaxResult>('/tool/gen', data)
}

/** DELETE /tool/gen/{tableIds} */
export function deleteGenTable(tableIds: number | number[]) {
  const ids = Array.isArray(tableIds) ? tableIds.join(',') : tableIds
  return request.delete<AjaxResult>(`/tool/gen/${ids}`)
}

/** POST /tool/gen/importTable?tables=a,b — query string, not JSON body */
export function importTable(tables: string[]) {
  return request.post<AjaxResult>('/tool/gen/importTable', undefined, {
    params: { tables: tables.join(',') },
  })
}

/** GET /tool/gen/preview/{tableId} — Map<templateName, code> */
export function previewCode(tableId: number) {
  return request.get<AjaxResult<Record<string, string>>>(`/tool/gen/preview/${tableId}`)
}

/** GET /tool/gen/synchDb/{tableName} */
export function syncTable(tableName: string) {
  return request.get<AjaxResult>(`/tool/gen/synchDb/${encodeURIComponent(tableName)}`)
}

/** GET /tool/gen/download/{tableName} — zip stream */
export function downloadCode(tableName: string) {
  return download(`/tool/gen/download/${encodeURIComponent(tableName)}`, {}, `${tableName}.zip`, 'get')
}

/** GET /tool/gen/batchGenCode?tables=a,b — zip stream */
export function batchGenCode(tables: string[]) {
  return download('/tool/gen/batchGenCode', { tables: tables.join(',') }, 'qdata-gen.zip', 'get')
}
