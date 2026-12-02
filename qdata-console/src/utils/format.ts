import dayjs from 'dayjs'

/** Backend stores 'YYYY-MM-DD HH:mm:ss'; tolerate ISO and epoch too. */
export function formatDateTime(value?: string | number | null, pattern = 'YYYY-MM-DD HH:mm:ss'): string {
  if (value === null || value === undefined || value === '') return '—'
  const date = dayjs(value)
  return date.isValid() ? date.format(pattern) : String(value)
}

export function formatDate(value?: string | number | null): string {
  return formatDateTime(value, 'YYYY-MM-DD')
}

/**
 * 时间用自然语言展示，避免表格里出现难读的时间戳。
 *
 * 规则：
 *  - 1 分钟内      → 刚刚
 *  - 1 小时内      → N 分钟前
 *  - 今天          → 今天 HH:mm
 *  - 昨天          → 昨天 HH:mm
 *  - 今年内        → MM-DD HH:mm
 *  - 更早          → YYYY-MM-DD HH:mm
 *  - 未来时间      → 按原时间显示（如「11-06 09:00」）
 */
export function formatRelativeTime(value?: string | number | null, now: Date = new Date()): string {
  if (value === null || value === undefined || value === '') return '未执行'
  const date = dayjs(value)
  if (!date.isValid()) return String(value)

  const diffMs = now.getTime() - date.valueOf()
  if (diffMs >= 0) {
    if (diffMs < 60_000) return '刚刚'
    if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)} 分钟前`
  }

  const today = dayjs(now).startOf('day')
  if (date.isSame(today, 'day')) return `今天 ${date.format('HH:mm')}`
  if (date.isSame(today.subtract(1, 'day'), 'day')) return `昨天 ${date.format('HH:mm')}`
  if (date.year() === dayjs(now).year()) return date.format('MM-DD HH:mm')
  return date.format('YYYY-MM-DD HH:mm')
}

/** Render an empty value as an em dash so tables never show blank cells. */
export function display(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (Array.isArray(value)) return value.length ? value.join('、') : '—'
  return String(value)
}

/** Comma separated ids <-> array, matching the backend's `{ids}` path params. */
export function toIdString(ids: number | number[]): string {
  return Array.isArray(ids) ? ids.join(',') : String(ids)
}

export function isBlank(value: unknown): boolean {
  return value === null || value === undefined || value === ''
}
