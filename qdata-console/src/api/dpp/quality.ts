import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'

/**
 * 数据质量（后端在 dpp 模块：/dpp/qualityTask、/dpp/qualityLog）
 *
 * ⚠️ 字段名以后端 RespVO 为准（踩过坑：用了 name/ruleCount/passRate 这些并不存在的键，页面全是 —）：
 *  - 任务：taskName / taskObjNum（校验对象数）/ taskEvaluateNum（校验规则数）/ lastExecuteTime
 *          / contact / contactNumber / datasourceName / catName / status / strategy / cycle / priority
 *  - 日志：name / successFlag / startTime / endTime / qualityId / score / problemData / totalSum
 */
export interface DppQualityTask {
  id?: number
  taskName?: string
  catCode?: string
  catName?: string
  datasourceId?: number
  datasourceName?: string
  contact?: string
  contactNumber?: string
  status?: string
  description?: string
  priority?: string
  strategy?: string
  cycle?: string
  taskObjNum?: number
  taskEvaluateNum?: number
  lastExecuteTime?: string
  assetFlag?: string
  assetId?: number
  createBy?: string
  createTime?: string
  [key: string]: unknown
}

export interface DppQualityLog {
  id?: number
  name?: string
  successFlag?: string
  startTime?: string
  endTime?: string
  qualityId?: string
  score?: number
  problemData?: number
  totalSum?: number
  path?: string
  createTime?: string
  [key: string]: unknown
}

export interface QualityTaskQuery {
  pageNum?: number
  pageSize?: number
  projectId?: number
  projectCode?: string
  taskName?: string
  status?: string
  /**
   * 后端的列表默认只返回「项目级」任务；按资产编排的任务（旧壳在资产页建的）必须显式传 assetFlag=1。
   * 所以"全部"要查两次再合并，见 listAllQualityTasks。
   */
  assetFlag?: string
}

/** GET /dpp/qualityTask/list */
export function listQualityTaskPage(query: QualityTaskQuery) {
  return request.get<AjaxResult<{ rows?: DppQualityTask[]; total?: number }>>('/dpp/qualityTask/list', query, {
    headers: { hideErrorMessage: true },
  })
}

export type QualityTaskSource = 'project' | 'asset'

export interface QualityTaskWithSource extends DppQualityTask {
  __source?: QualityTaskSource
}

/**
 * 取全部质量任务：后端把「项目级」和「资产级」分成两套（assetFlag），
 * 单次请求拿不全，这里并发查两次再合并，并标记来源。
 */
export async function listAllQualityTasks(query: QualityTaskQuery): Promise<QualityTaskWithSource[]> {
  const base = { ...query, pageNum: 1, pageSize: 200 }
  const [projectRes, assetRes] = await Promise.all([
    listQualityTaskPage({ ...base }).catch(() => null),
    listQualityTaskPage({ ...base, assetFlag: '1' }).catch(() => null),
  ])
  const merged: QualityTaskWithSource[] = []
  const seen = new Set<number>()
  for (const row of projectRes?.data?.rows || []) {
    if (row.id == null || seen.has(row.id)) continue
    seen.add(row.id)
    merged.push({ ...row, __source: 'project' })
  }
  for (const row of assetRes?.data?.rows || []) {
    if (row.id == null || seen.has(row.id)) continue
    seen.add(row.id)
    merged.push({ ...row, __source: 'asset' })
  }
  return merged
}

/** GET /dpp/qualityLog/list —— 按质量任务（qualityId）查执行日志 */
export function listQualityLogPage(query: { qualityId?: number; pageNum?: number; pageSize?: number }) {
  return request.get<AjaxResult<{ rows?: DppQualityLog[]; total?: number }>>('/dpp/qualityLog/list', query, {
    headers: { hideErrorMessage: true },
  })
}

/** 检测对象（校验哪张表） */
export interface QualityTaskObj {
  id?: number
  name?: string
  datasourceId?: number
  tableName?: string
}

/** 校验规则；rule 是 JSON 字符串，结构随 ruleType 变化（见 buildQualityRule） */
export interface QualityTaskRule {
  id?: number
  name?: string
  ruleCode?: string
  ruleName?: string
  ruleType?: string
  dimensionType?: string
  warningLevel?: string
  status?: string
  evaColumn?: string
  objName?: string
  tableName?: string
  datasourceId?: number
  rule?: string
  whereClause?: string
  ruleDescription?: string
}

export interface QualityTaskSavePayload {
  id?: number
  taskName?: string
  catCode?: string
  contact?: string
  contactNumber?: string
  status?: string
  description?: string
  priority?: string
  workerGroup?: string
  strategy?: string
  cycle?: string
  dppQualityTaskObjSaveReqVO?: QualityTaskObj[]
  /** 保存时后端读的是这个字段名（RespVO 里叫 ...RespVOS，SaveReqVO 里叫 ...SaveReqVO，写错规则会存不进去） */
  dppQualityTaskEvaluateSaveReqVO?: QualityTaskRule[]
  /** 资产级标记：1=按资产编排（同资产重复新建会覆盖既有任务） */
  assetFlag?: string
  assetId?: number
}

/** GET /dpp/qualityTask/{id} —— 回读任务（含对象与规则） */
export function getQualityTask(id: number) {
  return request.get<AjaxResult<QualityTaskSavePayload>>(`/dpp/qualityTask/${id}`)
}

/** POST /dpp/qualityTask */
export function createQualityTask(payload: QualityTaskSavePayload) {
  return request.post<AjaxResult<number>>('/dpp/qualityTask', payload)
}

/** PUT /dpp/qualityTask */
export function updateQualityTask(payload: QualityTaskSavePayload) {
  return request.put<AjaxResult<number>>('/dpp/qualityTask', payload)
}

/** DELETE /dpp/qualityTask/{ids} */
export function deleteQualityTask(id: number) {
  return request.delete<AjaxResult<number>>(`/dpp/qualityTask/${id}`)
}

/**
 * 规则支持的校验类型（与后端 ruleCode / ruleType 对应）。
 *
 * rule 字段是 JSON 字符串，不同类型参数不同（以下结构取自库里已有规则，不是猜的）：
 *  非空 / 唯一：{ evaColumns }
 *  长度：{ minLength, maxLength, ignoreNullValue, evaColumns }
 *  数值范围：{ minValue, maxValue, includeBoundary, evaColumns }
 *  枚举：{ useCodeTable, ignoreNullValue, ignoreCase, codeTableId, codeList, validValues, evaColumns }
 */
export const QUALITY_RULE_TYPES = [
  { value: 'NOT_NULL_VALIDATION', label: '字段非空', ruleType: 'NOT_NULL_VALIDATION', dimensionType: '1' },
  { value: 'UNIQUE_VALIDATION', label: '字段唯一', ruleType: 'COMPOSITE_UNIQUENESS_VALIDATION', dimensionType: '2' },
  { value: 'LENGTH_VALIDATION', label: '字段长度', ruleType: 'LENGTH_VALIDATION', dimensionType: '3' },
  { value: 'NUM_VALIDATION', label: '数值范围', ruleType: 'NUMERIC_RANGE_VALIDATION', dimensionType: '4' },
  { value: 'ENUM_VALIDATION', label: '枚举值', ruleType: 'ENUM_VALIDATION', dimensionType: '5' },
] as const

export type QualityRuleCode = (typeof QUALITY_RULE_TYPES)[number]['value']

export interface QualityRuleParams {
  minLength?: string
  maxLength?: string
  minValue?: string
  maxValue?: string
  enumValues?: string
}

/**
 * 生成 rule JSON。
 * evaColumns 必须是"该表的全部字段"（后端校验时会用它来展示可选列），所以传全部字段进来。
 */
export function buildQualityRule(
  ruleCode: QualityRuleCode,
  allColumns: string[],
  params: QualityRuleParams,
): string {
  const evaColumns = allColumns.map((name) => ({ name, label: name }))
  if (ruleCode === 'LENGTH_VALIDATION') {
    return JSON.stringify({
      minLength: params.minLength || '0',
      maxLength: params.maxLength || '9999',
      ignoreNullValue: '1',
      evaColumns,
    })
  }
  if (ruleCode === 'NUM_VALIDATION') {
    return JSON.stringify({
      minValue: params.minValue || '',
      maxValue: params.maxValue || '',
      includeBoundary: '1',
      evaColumns,
    })
  }
  if (ruleCode === 'ENUM_VALIDATION') {
    const values = String(params.enumValues || '')
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean)
    return JSON.stringify({
      useCodeTable: '0',
      ignoreNullValue: '0',
      ignoreCase: '0',
      codeTableId: '',
      codeList: values.map((v) => ({ codeValue: v, codeName: v })),
      validValues: values,
      evaColumns,
    })
  }
  return JSON.stringify({ evaColumns })
}
/** POST /dpp/qualityTask/updateDppQualityTaskStatus —— 上线(1)/下线(0) */
export function updateQualityTaskStatus(payload: { id: number; status: '0' | '1' }) {
  return request.post<AjaxResult>('/dpp/qualityTask/updateDppQualityTaskStatus', payload)
}

/** POST /dpp/qualityTask/updateDaDiscoveryTaskCronExpression —— 只改调度 */
export function updateQualityTaskCron(payload: { id: number; cycle: string }) {
  return request.post<AjaxResult>('/dpp/qualityTask/updateDaDiscoveryTaskCronExpression', payload)
}

/** PUT /dpp/qualityTask/startDppQualityTask/{id} —— 立即执行一次 */
export function startQualityTask(id: number) {
  return request.put<AjaxResult>(`/dpp/qualityTask/startDppQualityTask/${id}`, undefined, {
    headers: { hideErrorMessage: true },
  })
}