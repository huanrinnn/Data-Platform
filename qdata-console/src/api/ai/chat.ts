/**
 * 智能问数（Chat BI）前端契约。
 *
 * 后端是独立的 Spring Boot 3 服务 `qdata-ai`（:8087，代理前缀 /ai-api），
 * 与主后端共享 Redis 里的登录态，所以直接复用同一个 Bearer token。
 *
 * 数据模型（ai_chat_conversation）决定了"问数范围"是**会话级**的：
 * 一个会话绑定 数据源 + 事实表 + 可选维表 + 关联关系，之后所有提问都在这个范围里生成 SQL。
 * 这是本页与"随便问一句"最大的区别，也是首屏必须先选数据范围的原因。
 */
import { AI_BASE } from '@/api/ai/http'
import { aiRequest } from '@/api/ai/http'
import { getStoredLang, getToken } from '@/api/client'
import { consumeSse, parseStreamFrame, type AiStreamFrame } from '@/api/ai/sse'

export type { AiStreamFrame }

/** 模型（AI 服务的 /model/list，只返回启用项） */
export interface AiModel {
  id: number
  name: string
  platform: string
  sortOrder?: number
}

export interface AiDimensionTable {
  tableName: string
  tableComment?: string
}

export interface AiAssociation {
  dimensionTable: string
  factColumnName: string
  dimensionColumnName: string
  matchReason?: string
}

export interface AiConversation {
  id: number
  title: string
  pinned?: boolean
  pinnedTime?: string
  userId?: number
  datasourceId: number
  datasourceType?: string
  factTableName: string
  factTableComment?: string
  /** JSON 字符串：[{tableName, tableComment}] */
  dimensionTable?: string
  /** JSON 字符串：[{dimensionTable, factColumnName, dimensionColumnName}] */
  associations?: string
  /** false 时后端会拒绝提问（要求先配置关联关系） */
  joinConditionMatchFlag?: boolean
  joinConditionMatchType?: string
  createTime?: string
  updateTime?: string
}

export interface AiMessage {
  id?: number | null
  conversationId?: number
  replyId?: number
  /** 1=用户 2=助手 */
  type: string
  replyType?: string | null
  content: string
  createTime?: string
}

/** 助手回复 content 解析后的结构（后端把整段 JSON 存进 content） */
export interface AiAnswerPayload {
  success?: boolean
  msg?: string
  sql?: string
  selectColumn?: string[]
  selectColumnDescription?: string[]
  explanation?: string
  dimension?: string
  measure?: string[] | string
  timeGrain?: string
  type?: string
  detailData?: { label?: string[]; list?: Array<Record<string, unknown>> }
  chatData?: { xAxisData?: Array<string | number>; yAxisDataArr?: Array<Array<string | number>> }
}

export function parseAnswerContent(content: string): { text: string; answer: AiAnswerPayload | null } {
  if (!content) return { text: '', answer: null }
  const trimmed = content.trim()
  if (!trimmed.startsWith('{')) return { text: trimmed, answer: null }
  try {
    const answer = JSON.parse(trimmed) as AiAnswerPayload
    return { text: answer.msg || answer.explanation || '', answer }
  } catch {
    // 流式过程中的半截 JSON，先当纯文本展示
    return { text: trimmed, answer: null }
  }
}

// ---------------------------------------------------------------- 模型

export function listAiModels() {
  return aiRequest.get<AiModel[]>('/model/list')
}

// ---------------------------------------------------------------- 会话

export function listConversations() {
  return aiRequest.get<AiConversation[]>('/chat/conversation/myList')
}

export function getConversation(id: number) {
  return aiRequest.get<AiConversation>(`/chat/conversation/${id}`)
}

export interface CreateConversationPayload {
  title?: string
  modelId: number
  datasourceId: number
  factTableName: string
  factTableComment?: string
  /** JSON 字符串 */
  dimensionTable?: string
}

export interface CreateConversationResult {
  id: number
  /** 200=关联关系自动匹配成功；10001=未匹配，需要人工确认 */
  code: number
}

export function createConversation(payload: CreateConversationPayload) {
  return aiRequest.post<CreateConversationResult>('/chat/conversation', payload)
}

export function updateConversation(payload: Partial<AiConversation> & { id: number }) {
  return aiRequest.put<number>('/chat/conversation', payload)
}

export function deleteConversation(id: number) {
  return aiRequest.delete<number>(`/chat/conversation/${id}`)
}

export function setConversationAssociations(payload: {
  id: number
  associations: string
  joinConditionMatchFlag?: boolean
}) {
  return aiRequest.post<number>('/chat/conversation/setAssociations', payload)
}

// ---------------------------------------------------------------- 消息

export function listMessages(conversationId: number) {
  return aiRequest.get<AiMessage[]>('/chat/message/list-by-conversation-id', { conversationId })
}

export function clearMessages(conversationId: number) {
  return aiRequest.delete<number>('/chat/message/deleteByConversationId', { conversationId })
}

export function deleteMessage(id: number) {
  return aiRequest.delete<number>(`/chat/message/${id}`)
}

export interface SendMessagePayload {
  conversationId: number
  /** 后端约定：内容是 JSON 字符串 {"msg": "..."} */
  content: string
  contextFlag: boolean
  /** 1=知识问答 2=知识图表 */
  replyType: string
  modelId?: number
}

/**
 * 流式发送。用 fetch 而不是 axios：axios 拿不到增量 chunk。
 *
 * 帧结构（实测）：
 *   - 过程帧：data.send = 用户消息（id 稳定），data.receive.content = 增量片段，receive.id = null
 *   - 结束帧：data.send = null，data.receive.id = 已落库的助手消息 id，content = 完整 JSON
 *   - 错误帧：{ code: 500, msg: "..." }
 */
export async function sendMessageStream(
  payload: SendMessagePayload,
  handlers: {
    onFrame: (frame: AiStreamFrame) => void
    onError?: (message: string) => void
  },
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(`${AI_BASE}/chat/message/send-stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json;charset=utf-8',
      Accept: 'text/event-stream',
      Authorization: `Bearer ${getToken()}`,
      'accept-language': getStoredLang(),
    },
    body: JSON.stringify(payload),
    signal,
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    handlers.onError?.(`AI 服务异常（HTTP ${response.status}）${text ? '：' + text.slice(0, 200) : ''}`)
    return
  }
  if (!response.body) {
    handlers.onError?.('浏览器不支持流式响应')
    return
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let carry = ''

  const dispatch = (raw: string) => {
    const frame = parseStreamFrame(raw)
    if (frame) handlers.onFrame(frame)
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    const result = consumeSse(decoder.decode(value, { stream: true }), carry)
    carry = result.carry
    result.events.forEach(dispatch)
  }
  // 末尾可能残留一帧（流结束时没有补空行）
  const tail = carry.trim()
  if (tail) {
    const lastEvent = tail
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).replace(/^ /, ''))
      .join('\n')
      .trim()
    if (lastEvent) dispatch(lastEvent)
  }
}

/** 导出智能图表的明细数据（Excel） */
export async function exportAnswerDetail(conversationId: number, messageId: number) {
  const response = await fetch(
    `${AI_BASE}/chat/message/exportDetailData?conversationId=${conversationId}&messageId=${messageId}`,
    {
      headers: {
        Authorization: `Bearer ${getToken()}`,
        'accept-language': getStoredLang(),
      },
    },
  )
  if (!response.ok) throw new Error(`导出失败（HTTP ${response.status}）`)
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `智能问数明细-${messageId}.xlsx`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
