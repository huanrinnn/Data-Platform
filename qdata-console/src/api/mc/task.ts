import { request } from '@/api/client'
import type { AjaxResult, PageQuery } from '@/api/types'

/**
 * 元数据采集（数据治理）
 *
 * 采集任务 + 采集实例 + 实例日志。
 * 采集只读取数据源的结构信息（库/表/字段），不改数据本身。
 */
export interface McTaskItem {
  id: number
  name?: string
  projectId?: number
  projectCode?: string
  sourceSystemId?: number
  sourceSystemName?: string
  datasourceId?: number
  dbType?: string
  leader?: number
  leaderPhone?: string
  collectionMode?: string
  collectionScope?: string
  collectType?: string
  status?: string
  scheduler?: string
  description?: string
  taskCode?: string
  createTime?: string
}

export interface McInstanceItem {
  id: number
  taskId?: number
  projectId?: number
  projectCode?: string
  sourceSystemId?: number
  sourceSystemName?: string
  collectionMode?: string
  collectionScope?: string
  totalCount?: number
  successCount?: number
  failCount?: number
  failCause?: string
  addCount?: number
  updateCount?: number
  delCount?: number
  startTime?: string
  endTime?: string
  duration?: number
  status?: string
}

export interface McInstanceLogItem {
  id: number
  taskId?: number
  logContent?: string
  createTime?: string
}

/** GET /mc/task/list */
export function listMcTask(query?: PageQuery & { name?: string; datasourceId?: number; projectId?: number; projectCode?: string }) {
  return request.get<AjaxResult<{ rows?: McTaskItem[]; total?: number }>>('/mc/task/list', query)
}

/** POST /mc/task/runJobOnce —— 立即执行一次采集 */
export function runMcTaskOnce(id: number) {
  return request.post<AjaxResult<unknown>>('/mc/task/runJobOnce', { id })
}


/** GET /mc/taskInstance/list */
export function listMcInstance(query?: PageQuery & { taskId?: number; status?: string; projectId?: number; projectCode?: string }) {
  return request.get<AjaxResult<{ rows?: McInstanceItem[]; total?: number }>>('/mc/taskInstance/list', query)
}

/** GET /mc/taskInstanceLog/list */
export function listMcInstanceLog(query?: PageQuery & { taskId?: number }) {
  return request.get<AjaxResult<{ rows?: McInstanceLogItem[]; total?: number }>>('/mc/taskInstanceLog/list', query)
}

export interface McTaskScope {
  dbName?: string
  schemaName?: string
}

/** 新建/编辑采集任务的入参（后端 McTaskSaveReqVO） */
export interface McTaskPayload {
  id?: number
  name: string
  datasourceId: number
  projectId?: number
  projectCode?: string
  sourceSystemId?: number
  sourceSystemName?: string
  dbType?: string
  leader?: number
  leaderPhone?: string
  /** 0 全量采集 / 1 增量采集 */
  collectionMode?: string
  /** 1 自定义库 / 2 全部库 */
  collectionScope?: string
  /** 1 采集 / 2 DDL */
  collectType?: string
  scheduler?: string
  cronExpression?: string
  description?: string
  /** 自定义库时的采集范围 */
  scopeSaveReqVOS?: McTaskScope[]
}

/** POST /mc/task —— 新建采集任务 */
export function createMcTask(data: McTaskPayload) {
  return request.post<AjaxResult<number>>('/mc/task', data)
}

/** PUT /mc/task —— 编辑采集任务 */
export function updateMcTask(data: McTaskPayload) {
  return request.put<AjaxResult<number>>('/mc/task', data)
}

/** GET /mc/task/{id} */
export function getMcTask(id: number) {
  return request.get<AjaxResult<McTaskItem & { scopeSaveReqVOS?: McTaskScope[] }>>(`/mc/task/${id}`)
}

/** DELETE /mc/task/{ids} */
export function deleteMcTask(ids: number | number[]) {
  const value = Array.isArray(ids) ? ids.join(',') : ids
  return request.delete<AjaxResult<number>>(`/mc/task/${value}`)
}

/** GET /mc/task/getRealtimeMcTaskScopeList/{datasourceId} —— 数据源里可选的库/schema */
export function listMcTaskScopes(datasourceId: number) {
  return request.get<AjaxResult<McTaskScope[]>>(`/mc/task/getRealtimeMcTaskScopeList/${datasourceId}`)
}

/** POST /mc/task/updateReleaseJobTask —— 任务上下线（status: 1 启用 / 0 停用） */
export function updateMcTaskRelease(id: number, status: string) {
  return request.post<AjaxResult<{ rows?: number }>>('/mc/task/updateReleaseJobTask', { id, status })
}

/** POST /mc/task/updateReleaseSchedule —— 调度上下线（停用任务前先停调度） */
export function updateMcTaskScheduleRelease(id: number, status: string) {
  return request.post<AjaxResult<unknown>>('/mc/task/updateReleaseSchedule', { id, status })
}