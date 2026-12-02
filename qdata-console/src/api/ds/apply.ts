import { request } from '@/api/client'
import type { AjaxResult, PageQuery } from '@/api/types'

/**
 * 数据服务开通申请。
 * 状态：0 待审批 / 2 已通过 / 3 已拒绝 / 4 已撤回
 */
export interface DsApiApplyItem {
  id?: number
  apiId?: string
  apiName?: string
  apiUrl?: string
  applyBy?: string
  applyTime?: string
  applyReason?: string
  approverBy?: string
  approvalTime?: string
  approvalReason?: string
  validType?: string
  validStartTime?: string
  validEndTime?: string
  status?: string
  createBy?: string
  createTime?: string
}

export interface DsApiApplyQuery extends PageQuery {
  apiId?: string
  status?: string
  applyBy?: string
}

/** GET /ds/apiApply/list — 管理员 */
export function listDsApiApplies(query?: DsApiApplyQuery) {
  return request.get<AjaxResult<{ rows?: DsApiApplyItem[]; total?: number }>>('/ds/apiApply/list', query)
}

/** GET /ds/apiApply/my — 当前用户 */
export function listMyDsApiApplies(query?: DsApiApplyQuery) {
  return request.get<AjaxResult<{ rows?: DsApiApplyItem[]; total?: number }>>('/ds/apiApply/my', query)
}

/** POST /ds/apiApply */
export function applyDsApi(data: {
  apiId: string
  applyReason: string
  validType?: string
  validStartTime?: string
  validEndTime?: string
}) {
  return request.post<AjaxResult<number>>('/ds/apiApply', data)
}

/** POST /ds/apiApply/approve/{id} */
export function approveDsApiApply(
  id: number,
  data: { approved: boolean; approvalReason?: string; validStartTime?: string; validEndTime?: string },
) {
  return request.post<AjaxResult<{ status: string; authorizedApps: number }>>(`/ds/apiApply/approve/${id}`, data)
}

/** POST /ds/apiApply/cancel/{id} */
export function cancelDsApiApply(id: number) {
  return request.post<AjaxResult<number>>(`/ds/apiApply/cancel/${id}`)
}
