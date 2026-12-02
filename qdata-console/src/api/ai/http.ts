/**
 * HTTP client for the standalone AI service (`qdata-ai`, default :8087).
 *
 * It is a separate Spring Boot 3 application, so it gets its own base path
 * (`/ai-api` in dev, rewritten by the vite proxy) and its own envelope:
 * `{ code, msg, data }`, where a non-200 code carries a human readable `msg`
 * (the backend may answer 500 with an English sentence and no data).
 *
 * Auth is shared with the main backend: both read the same Redis token store,
 * so the `Authorization: Bearer <token>` header from `@/api/client` works here
 * unchanged.
 */
import axios, { type AxiosInstance } from 'axios'
import { getStoredLang, getToken } from '@/api/client'

export const AI_BASE = import.meta.env.VITE_AI_API_BASE || '/ai-api'

interface AiEnvelope<T> {
  code: number
  msg?: string
  data?: T
}

export const aiHttp: AxiosInstance = axios.create({
  baseURL: AI_BASE,
  // AI answers can take a while (LLM + SQL); the streaming endpoint uses fetch instead.
  timeout: 180_000,
  headers: { 'Content-Type': 'application/json;charset=utf-8' },
})

aiHttp.interceptors.request.use((config) => {
  const headers = config.headers as Record<string, unknown>
  if (getToken()) headers.Authorization = `Bearer ${getToken()}`
  headers['accept-language'] = getStoredLang()
  return config
})

aiHttp.interceptors.response.use(
  (response) => {
    if (response.config.responseType === 'blob') return response.data
    const body = response.data as AiEnvelope<unknown>
    // Some endpoints (e.g. file export) answer with a raw body.
    if (body === null || typeof body !== 'object' || body.code === undefined) return body
    if (body.code === 200) return body.data
    return Promise.reject(new Error(body.msg || `AI 服务返回 ${body.code}`))
  },
  (error) => {
    const status = error?.response?.status as number | undefined
    const serverMsg = error?.response?.data?.msg as string | undefined
    if (serverMsg) return Promise.reject(new Error(serverMsg))
    if (status === 401) return Promise.reject(new Error('登录状态已失效，请重新登录后再使用智能问数'))
    if (status) return Promise.reject(new Error(`AI 服务异常（HTTP ${status}）`))
    if (String(error?.message || '').includes('Network Error')) {
      return Promise.reject(new Error('AI 服务未启动（127.0.0.1:8087），请先启动 qdata-ai'))
    }
    return Promise.reject(error instanceof Error ? error : new Error(String(error)))
  },
)

export const aiRequest = {
  get<T>(url: string, params?: unknown): Promise<T> {
    return aiHttp.get(url, { params }) as unknown as Promise<T>
  },
  post<T>(url: string, data?: unknown): Promise<T> {
    return aiHttp.post(url, data) as unknown as Promise<T>
  },
  put<T>(url: string, data?: unknown): Promise<T> {
    return aiHttp.put(url, data) as unknown as Promise<T>
  },
  delete<T>(url: string, params?: unknown): Promise<T> {
    return aiHttp.delete(url, { params }) as unknown as Promise<T>
  },
}
