/**
 * 调度器依赖错误的友好提示。
 *
 * 实测：任务的「下线」与「复制」在后端要调用 DolphinScheduler 的 API
 * （`dsEtlTaskService.releaseTask` / `batchCopy`），DS 未部署时会抛
 * `ConnectException: Connection refused`，直接透传对用户毫无意义。
 */
const SCHEDULER_HINT = '该操作需要 DolphinScheduler 调度服务（默认 127.0.0.1:12345），当前连接不上'

/** 把后端/网络的原始错误翻译成能指导排查的一句话 */
export function describeActionError(error: unknown): string {
  const raw = extractMessage(error)

  if (/ConnectException|Connection refused|ECONNREFUSED|Failed to connect/i.test(raw)) {
    return `${SCHEDULER_HINT}。请先启动调度器后再试。`
  }
  if (/scheduler info not found/i.test(raw)) {
    return '该任务缺少调度配置（dpp_etl_scheduler 无记录），无法上下线；请重新保存一次调度配置。'
  }
  if (/No data available/i.test(raw)) {
    return '任务缺少扩展信息（dpp_etl_task_ext），无法完成该操作。'
  }
  if (/不允删除|请先下线|上线任务/i.test(raw)) {
    return '任务处于「已上线」状态，需先下线才能删除（点任务行的「下线」即可，Quartz 本地调度不依赖 DS）。'
  }
  if (/timeout|timed out/i.test(raw)) {
    return '调度器响应超时，请确认 DolphinScheduler 是否正常。'
  }
  return raw || '操作失败'
}

function extractMessage(error: unknown): string {
  if (!error) return ''
  if (typeof error === 'string') return error
  const err = error as { message?: string; response?: { data?: { msg?: string } } }
  return err.response?.data?.msg || err.message || ''
}
