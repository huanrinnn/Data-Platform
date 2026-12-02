/**
 * Feedback bridge — lets the axios layer surface errors without importing Naive UI
 * inside a plain .ts module (which would create a second Vue app instance per import).
 * `main.ts` wires the real implementation once.
 */
import type { MessageApi } from 'naive-ui'

let messageApi: MessageApi | null = null

export function registerFeedback(api: MessageApi) {
  messageApi = api
}

export function notifyError(content: string) {
  messageApi?.error(content, { duration: 5000, closable: true })
}

export function notifyWarning(content: string) {
  messageApi?.warning(content, { duration: 4000, closable: true })
}

export function notifySuccess(content: string) {
  messageApi?.success(content, { duration: 2500 })
}
