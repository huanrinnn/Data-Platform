/**
 * HTTP client for qdata-server.
 *
 * Implements the contracts the backend actually requires (verified against
 * qdata-ui/src/utils/request.js and the Java controllers):
 *  - Authorization: Bearer <token>
 *  - accept-language header (backend resolves i18n messages from it)
 *  - GET params serialised as a[]=1&a[]=2&obj[key]=value (RuoYi style tansParams)
 *  - optional PUT/DELETE -> POST + X-HTTP-Method-Override (gov intranet switch)
 *  - blob passthrough for export/download endpoints
 *  - code 401 -> drop session and bounce to /login
 */
import axios, { type AxiosRequestConfig, type AxiosInstance } from 'axios'
import { notifyError, notifyWarning } from './feedback'

export const TOKEN_KEY = 'qdata_console_token'
export const PROJECT_KEY = 'qdata_console_project_id'
export const LANG_KEY = 'qdata_console_lang'

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || ''
}
export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token)
}
export function removeToken() {
  localStorage.removeItem(TOKEN_KEY)
}
export function getStoredLang(): string {
  return localStorage.getItem(LANG_KEY) || 'zh_CN'
}

let reloginShowing = false

function onUnauthorized() {
  if (reloginShowing) return
  reloginShowing = true
  removeToken()
  const redirect = encodeURIComponent(window.location.pathname + window.location.search)
  // Hard navigation: guarantees in-memory stores are dropped as well.
  window.location.replace(`/login?redirect=${redirect}`)
}

/**
 * Serialise nested params exactly like the legacy shell so the same Java
 * `@RequestParam` signatures keep working (arrays -> `key[0]=`, objects -> `obj[a]=`).
 */
export function serializeParams(params: Record<string, unknown>): string {
  const parts: string[] = []
  const walk = (value: unknown, prefix: string) => {
    if (value === null || value === undefined) return
    if (Array.isArray(value)) {
      value.forEach((item, index) => walk(item, `${prefix}[${index}]`))
      return
    }
    if (typeof value === 'object' && !(value instanceof Date)) {
      Object.entries(value as Record<string, unknown>).forEach(([key, item]) =>
        walk(item, prefix ? `${prefix}[${key}]` : key),
      )
      return
    }
    const encoded = encodeURIComponent(value instanceof Date ? value.toISOString() : String(value))
    parts.push(`${encodeURIComponent(prefix)}=${encoded}`)
  }
  Object.entries(params).forEach(([key, value]) => walk(value, key))
  return parts.join('&')
}

const http: AxiosInstance = axios.create({
  baseURL: import.meta.env.VITE_API_BASE || '/api',
  timeout: 600_000,
  headers: { 'Content-Type': 'application/json;charset=utf-8' },
})

http.interceptors.request.use((config) => {
  const headers = config.headers as Record<string, unknown>
  const skipToken = headers.isToken === false || headers.isToken === 'false'
  if (!skipToken && getToken()) {
    headers.Authorization = `Bearer ${getToken()}`
  }
  headers['accept-language'] = getStoredLang()

  const override = import.meta.env.VITE_METHOD_OVERRIDE === 'true'
  if (override && (config.method === 'put' || config.method === 'delete')) {
    headers['X-HTTP-Method-Override'] = config.method.toUpperCase()
    config.method = 'post'
  }

  // Serialise GET params ourselves: axios' default array encoding differs from
  // what the Java @RequestParam list bindings expect.
  if (config.method === 'get' && config.params && typeof config.params === 'object') {
    const qs = serializeParams(config.params as Record<string, unknown>)
    if (qs) {
      config.url = `${config.url}${config.url?.includes('?') ? '&' : '?'}${qs}`
    }
    config.params = undefined
  }
  return config
})

http.interceptors.response.use(
  (response) => {
    const { config, data, request } = response
    if (config.responseType === 'blob' || config.responseType === 'arraybuffer') {
      return data
    }
    const hideError = isQuietRequest(config)

    const code = Number((data as { code?: number })?.code ?? 200)
    const serverMsg = (data as { msg?: string })?.msg || ''
    // 403 时后端常返回"系统内部错误，请联系管理员"这种误导性文案，
    // 这里统一换成"无权限 + 具体接口"，方便判断是缺哪个权限。
    const method = String(config.method || 'GET').toUpperCase()
    const url = String(config.url || '')
    const msg =
      code === 403
        ? `当前账号无权限访问：${method} ${url}（请联系管理员分配权限）`
        : serverMsg || defaultMessage(code)

    if (code === 200 || code === 0) return data

    if (code === 401) {
      onUnauthorized()
      return Promise.reject(new Error(msg || '登录状态已过期'))
    }
    if (!hideError) {
      if (code === 500 || code === 403) notifyError(msg)
      else notifyWarning(msg)
    }
    return Promise.reject(new Error(msg))
  },
  (error) => {
    const config = error?.config as AxiosRequestConfig | undefined
    const hideError = isQuietRequest(config)
    const status = error?.response?.status as number | undefined
    const serverMsg = error?.response?.data?.msg as string | undefined

    if (status === 401) {
      onUnauthorized()
      return Promise.reject(error)
    }

    let message = serverMsg || ''
    if (!message) {
      const method = String(error?.config?.method || 'GET').toUpperCase()
      const url = String(error?.config?.url || '')
      if (error?.message === 'Network Error') message = '网络连接异常，请检查服务是否已启动'
      else if (String(error?.message || '').includes('timeout')) message = '接口请求超时，请稍后重试'
      // 5xx 且后端没给 msg 时，把接口地址带上，否则只看到"服务器内部错误"无法排查
      else if (status && status >= 500) message = `服务器内部错误：${method} ${url}`
      else if (status) message = `接口异常（HTTP ${status}）：${method} ${url}`
      else message = error?.message || '未知错误'
    }
    if (!hideError) notifyError(message)
    return Promise.reject(error)
  },
)

/**
 * 是否静默请求（不弹错误提示）。
 *
 * 注意：我们是通过自定义 header `hideErrorMessage` 传的，但 axios 会把 header 名**小写规范化**，
 * 直接读 `headers.hideErrorMessage` 会拿不到（这正是"静默"一直没生效、403 仍然弹窗的原因）。
 * 这里兼容三处来源：原始属性、小写属性、AxiosHeaders 的 get()。
 */
function isQuietRequest(config?: AxiosRequestConfig): boolean {
  if (!config) return false
  if ((config as { hideErrorMessage?: boolean }).hideErrorMessage === true) return true
  const headers = config.headers as unknown as
    | { hideErrorMessage?: unknown; hideerrormessage?: unknown; get?: (name: string) => unknown }
    | undefined
  if (!headers) return false
  const read = (value: unknown) => value === true || String(value ?? '').toLowerCase() === 'true'
  if (read(headers.hideErrorMessage) || read(headers.hideerrormessage)) return true
  if (typeof headers.get === 'function') {
    return read(headers.get('hideErrorMessage')) || read(headers.get('hideerrormessage'))
  }
  return false
}

function defaultMessage(code: number): string {
  const table: Record<number, string> = {
    401: '登录状态已过期，请重新登录',
    403: '没有权限访问该资源',
    500: '服务器内部错误',
    601: '业务校验未通过',
  }
  return table[code] || '请求失败'
}

/** Typed helpers — callers get the unwrapped body, not the axios envelope. */
export const request = {
  get<T>(url: string, params?: unknown, config?: AxiosRequestConfig): Promise<T> {
    return http.get(url, { params: params as Record<string, unknown>, ...config }) as Promise<T>
  },
  post<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    return http.post(url, data, config) as Promise<T>
  },
  put<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    return http.put(url, data, config) as Promise<T>
  },
  delete<T>(url: string, params?: unknown, config?: AxiosRequestConfig): Promise<T> {
    return http.delete(url, { params: params as Record<string, unknown>, ...config }) as Promise<T>
  },
}

/**
 * Download helper mirroring the legacy `download()`: the backend answers either
 * with a binary blob or with a JSON error body wrapped in a blob.
 */
export async function download(
  url: string,
  params: unknown,
  filename: string,
  method: 'post' | 'get' = 'post',
): Promise<void> {
  const config: AxiosRequestConfig = { responseType: 'blob' }
  const data =
    method === 'post'
      ? await http.post(url, params, config)
      : await http.get(url, { params: params as Record<string, unknown>, ...config })

  const blob = data as unknown as Blob
  if (blob.type && blob.type.includes('json')) {
    const text = await blob.text()
    try {
      const parsed = JSON.parse(text) as { msg?: string }
      notifyWarning(parsed.msg || '下载失败')
    } catch {
      notifyWarning('下载失败')
    }
    return
  }
  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(objectUrl)
}

export default http
