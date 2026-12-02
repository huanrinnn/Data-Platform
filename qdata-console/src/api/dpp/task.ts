import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'

/**
 * 任务状态（`dpp_etl_task.status`）—— 上下线生命周期。
 * 证据：DppEtlTaskServiceImpl 中 `updateReleaseTask` 在 DS 上线/下线失败时写入 `-2`/`-3`；
 * 老前端把 `-1` 视为不可切换（禁用开关），`1` 上线、`0` 下线。
 */
export const TASK_RELEASE_STATUS: Record<string, { label: string; tone: 'success' | 'default' | 'warning' | 'error' | 'info' }> = {
  '1': { label: '已上线', tone: 'success' },
  '0': { label: '已下线', tone: 'default' },
  '-1': { label: '未发布', tone: 'info' },
  '-2': { label: '下线失败', tone: 'error' },
  '-3': { label: '上线失败', tone: 'error' },
}

/**
 * 实例执行状态 —— 与后端 `tech.qiantong.qdata.common.enums.TaskExecutionStatus` 一一对应
 * （数值与 DolphinScheduler 对齐，但 code 有本项目自己的映射，勿凭 DS 文档猜）。
 */
export const EXECUTION_STATUS: Record<string, { label: string; tone: 'success' | 'default' | 'warning' | 'error' | 'info' }> = {
  '0': { label: '提交成功', tone: 'info' },
  '1': { label: '运行中', tone: 'info' },
  '3': { label: '已暂停', tone: 'warning' },
  '5': { label: '已停止', tone: 'default' },
  '6': { label: '失败', tone: 'error' },
  '7': { label: '成功', tone: 'success' },
  '8': { label: '需容错', tone: 'warning' },
  '9': { label: '已终止', tone: 'default' },
  '12': { label: '延迟执行', tone: 'warning' },
  '13': { label: '强制成功', tone: 'success' },
  '17': { label: '派发中', tone: 'info' },
}

export function releaseStatusLabel(value?: string | number | null): string {
  if (value === null || value === undefined) return '—'
  return TASK_RELEASE_STATUS[String(value)]?.label || `未知(${value})`
}

export function releaseStatusTone(value?: string | number | null) {
  return TASK_RELEASE_STATUS[String(value)]?.tone || 'default'
}

export function executionStatusLabel(value?: string | number | null): string {
  if (value === null || value === undefined || value === '') return '—'
  return EXECUTION_STATUS[String(value)]?.label || `未知(${value})`
}

export function executionStatusTone(value?: string | number | null) {
  return EXECUTION_STATUS[String(value)]?.tone || 'default'
}

export interface DppEtlTask {
  id?: number
  name?: string
  code?: string
  /** '1' 离线集成 / '2' 实时 / '3' 数据开发 / '4' 作业（后端注释原样） */
  type?: string
  catCode?: string
  catName?: string
  version?: number
  projectId?: number
  projectCode?: string
  personCharge?: string
  personChargeName?: string
  contactNumber?: string
  locations?: string
  description?: string
  executionType?: string
  timeout?: number
  extractionCount?: number
  writeCount?: number
  status?: string
  scheduler?: string
  actuator?: string
  quartzId?: number
  dsId?: number
  schedulerState?: string
  cronExpression?: string
  crontab?: string
  lastExecuteTime?: string
  lastExecuteStatus?: string
  draftJson?: string
  taskDefinitionList?: string
  taskRelationJson?: string
  /** 仅 getDppEtlTaskPage 返回：数据开发任务的连接类型（取自 DRAFT_JSON.typaCode） */
  datasourceType?: string
  /** 仅 getDppEtlTaskPage 返回：运行中的实例 id（无则 null） */
  taskInstanceId?: number | null
  createBy?: string
  createTime?: string
  updateTime?: string
}

export interface DppEtlTaskQuery {
  pageNum?: number
  pageSize?: number
  name?: string
  catCode?: string
  status?: string
  scheduler?: string
  actuator?: string
  /** '1' 集成 / '3' 开发（后端注释：1 离线 2 实时 3 数据开发 4 作业） */
  type?: string
  projectId?: number
  projectCode?: string
}

/**
 * GET /dpp/etlTask/getDppEtlTaskPage —— 两个任务页统一的列表接口。
 *
 * 注意：不要用 `/dpp/etlTask/list`。那个接口内部走 `selectPage` 并把 type 默认成 '1'，
 * 且**忽略传入的 type**（实测 type=3 仍返回集成任务）；而本接口按 `type` 过滤，
 * 开发任务必须传 `type=3`（不是 2，2 是实时任务）。
 * 返回形态为 `data.{rows,total}`。
 */
export function listEtlTaskPage(query: DppEtlTaskQuery) {
  return request.get<AjaxResult<{ rows?: DppEtlTask[]; total?: number }>>(
    '/dpp/etlTask/getDppEtlTaskPage',
    query,
  )
}

/** GET /dpp/etlTask/{id} */
export function getEtlTask(id: number) {
  return request.get<AjaxResult<DppEtlTask>>(`/dpp/etlTask/${id}`)
}

/** DELETE /dpp/etlTask/{ids} */
export function deleteEtlTask(ids: number | number[]) {
  const value = Array.isArray(ids) ? ids.join(',') : ids
  return request.delete<AjaxResult>(`/dpp/etlTask/${value}`)
}

/** 写操作统一隐藏请求层的自动提示，由页面给出更具体的原因（见 describeActionError） */
const QUIET = { headers: { hideErrorMessage: true } }

/** PUT /dpp/etlTask/startDppEtlTask/{id} —— 立即触发一次执行 */
export function triggerEtlTask(id: number) {
  return request.put<AjaxResult>(`/dpp/etlTask/startDppEtlTask/${id}`, undefined, QUIET)
}

/** POST /dpp/etlTask/updateReleaseTask —— 上下线：releaseState '1' 上线 / '0' 下线（依赖 DS） */
export function releaseEtlTask(payload: { id: number; code?: string; releaseState: '0' | '1'; projectCode?: string }) {
  return request.post<AjaxResult>('/dpp/etlTask/updateReleaseTask', payload, QUIET)
}

/** POST /dpp/etlTask/releaseTaskCrontab —— 修改调度 cron */
export function updateEtlTaskCrontab(payload: { id: number; crontab: string; projectCode?: string }) {
  return request.post<AjaxResult>('/dpp/etlTask/releaseTaskCrontab', payload, QUIET)
}

/** POST /dpp/etlTask/copyCreateEtl —— 复制任务（依赖 DS） */
export function copyEtlTask(payload: { id: number; name?: string }) {
  return request.post<AjaxResult>('/dpp/etlTask/copyCreateEtl', payload, QUIET)
}

/**
 * 新建任务的第一步：建草稿（status=-1）。
 *
 * 实测要点：
 *  - 必须用 `createEtlTaskFront`；`createEtlTask` 是"往已有任务里加节点"，需要已存在的 id；
 *  - **`crontab` 必填**：后端写 `dpp_etl_scheduler` 时该表 `cron_expression` NOT NULL 且无默认值，
 *    不传会直接 500（Field 'cron_expression' doesn't have a default value）；
 *  - `projectCode` 在这个 VO 里是 Long，必须传数字；
 *  - `scheduler=QUARTZ` 走本地调度，不需要 DolphinScheduler；`DS` 才依赖 DS。
 */
export interface CreateEtlTaskPayload {
  name: string
  type: '1' | '3'
  catCode?: string
  projectId?: number
  projectCode?: number
  personCharge?: string
  contactNumber?: string
  description?: string
  executionType?: string
  /** 必填，如 '0 0 2 * * ?' */
  crontab: string
  scheduler?: 'QUARTZ' | 'DS'
  actuator?: string
  draftJson?: string
}

export function createEtlTaskFront(payload: CreateEtlTaskPayload) {
  return request.post<AjaxResult<DppEtlTask>>('/dpp/etlTask/createEtlTaskFront', payload, QUIET)
}
