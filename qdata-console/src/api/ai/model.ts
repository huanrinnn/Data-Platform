/**
 * 模型管理（主后端 qdata-server，`/ai/model`）。
 *
 * 为什么和问数不在同一个服务：模型配置是平台元数据，落在主库 `ai_model`，
 * 由主后端维护；qdata-ai 只读取它来构造 ChatModel。前端因此有两套 base：
 *   - 本文件：`@/api/client`（/api → 8080）
 *   - 问数：`@/api/ai/chat`（/ai-api → 8087）
 */
import { request } from '@/api/client'
import type { AjaxResult, PageQuery } from '@/api/types'

/** 后端 AiPlatformEnum 的 platform 值（不是中文显示名） */
export const AI_PLATFORMS = [
  { label: 'DeepSeek', value: 'DeepSeek', hint: '模型名填 deepseek-chat / deepseek-reasoner' },
  { label: '通义千问', value: 'TongYi', hint: '模型名填 qwen-plus / qwen-max' },
  { label: 'OpenAI', value: 'OpenAI', hint: '需要可访问的 api_url' },
  { label: 'Ollama', value: 'Ollama', hint: '本地模型，填 Ollama 服务地址' },
]

export interface AiModelItem {
  id?: number
  /** 模型名，直接传给平台，如 deepseek-chat */
  name?: string
  platform?: string
  apiUrl?: string
  apiKey?: string
  sortOrder?: number
  description?: string
  validFlag?: boolean
  delFlag?: boolean
  createBy?: string
  createTime?: string
  remark?: string
}

/** GET /ai/model/list */
export function listAiModelPage(query?: PageQuery & { name?: string; platform?: string }) {
  return request.get<AjaxResult<{ rows?: AiModelItem[]; total?: number }>>('/ai/model/list', query)
}

/** GET /ai/model/enableList —— 只返回启用项，供选择器使用 */
export function listEnabledAiModels() {
  return request.get<AjaxResult<AiModelItem[]>>('/ai/model/enableList')
}

/** POST /ai/model */
export function createAiModel(data: Partial<AiModelItem>) {
  return request.post<AjaxResult<number>>('/ai/model', data)
}

/** PUT /ai/model */
export function updateAiModel(data: Partial<AiModelItem>) {
  return request.put<AjaxResult<number>>('/ai/model', data)
}

/** DELETE /ai/model/{ids} */
export function deleteAiModel(ids: number | number[]) {
  const value = Array.isArray(ids) ? ids.join(',') : ids
  return request.delete<AjaxResult<number>>(`/ai/model/${value}`)
}
