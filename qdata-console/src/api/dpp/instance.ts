import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'

export interface DppEtlTaskInstance {
  id?: number
  name?: string
  taskId?: number
  taskCode?: string
  taskVersion?: number
  statusHistory?: string
  personCharge?: string
  personChargeName?: string
  projectId?: number
  projectCode?: string
  startTime?: string
  endTime?: string
  /** CommandType 枚举：0 启动 / 7 重跑 / 8 暂停 / 9 停止 ... */
  commandType?: string
  runTimes?: number
  maxTryTimes?: number
  failureStrategy?: string
  subTaskFlag?: string
  /** TaskExecutionStatus 枚举值 */
  status?: string
  dsId?: number
  createTime?: string
}

export interface DppEtlNodeInstance {
  id?: number
  name?: string
  taskInstanceId?: number
  taskInstanceName?: string
  nodeType?: string
  /** '1' 读组件 / '91' 写组件 */
  componentType?: string
  status?: string
  submitTime?: string
  startTime?: string
  endTime?: string
  duration?: number
  priority?: string
  retryTimes?: number
  [key: string]: unknown
}

/** 实例执行日志 + 节点列表（后端一次返回） */
export interface InstanceLogResult {
  status?: string
  log?: string
  nodeInstanceList?: DppEtlNodeInstance[]
}

export interface DppEtlTaskInstanceQuery {
  pageNum?: number
  pageSize?: number
  /** 任务实例名称 */
  name?: string
  /** 实例状态（TaskExecutionStatus） */
  status?: string
  taskId?: number
  taskCode?: string
  personCharge?: string
  projectCode?: string
}

/** GET /dpp/etlTaskInstance/list —— data.{rows,total} */
export function listTaskInstance(query: DppEtlTaskInstanceQuery) {
  return request.get<AjaxResult<{ rows?: DppEtlTaskInstance[]; total?: number }>>(
    '/dpp/etlTaskInstance/list',
    query,
  )
}

/** GET /dpp/etlTaskInstance/{id} */
export function getTaskInstance(id: number) {
  return request.get<AjaxResult<DppEtlTaskInstance>>(`/dpp/etlTaskInstance/${id}`)
}

/** GET /dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId= —— 日志 + 节点状态 */
export function getTaskInstanceLog(taskInstanceId: number) {
  return request.get<AjaxResult<InstanceLogResult>>('/dpp/etlTaskInstance/getLogByTaskInstanceId', {
    taskInstanceId,
  })
}

/** GET /dpp/etlTaskInstance/subNodeList —— 子节点执行明细 */
export function listSubNodes(taskInstanceId: number, nodeInstanceId: number) {
  return request.get<AjaxResult<DppEtlNodeInstance[]>>('/dpp/etlTaskInstance/subNodeList', {
    taskInstanceId,
    nodeInstanceId,
  })
}

/**
 * GET /dpp/etlNodeInstance/{id} —— 单个节点实例的完整信息。
 *
 * 注意：`getLogByTaskInstanceId` 返回的 nodeInstanceList 只 select 了
 * `id / nodeCode / name / status` 四列（其余为 null），而
 * `/dpp/etlNodeInstance/list` 在这个构建里是坏的（不带过滤也返回 0 条），
 * 所以节点详情只能逐条按 id 拉。
 */
export function getNodeInstance(id: number) {
  return request.get<AjaxResult<DppEtlNodeInstance>>(`/dpp/etlNodeInstance/${id}`)
}
