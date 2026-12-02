/**
 * 调度的自然语言化：普通用户只选「多久一次 + 几点」，由前端生成 Quartz cron。
 *
 * 之所以需要这一层：Quartz cron 是 6 位（秒 分 时 日 月 周），
 * 对非技术用户基本不可用；这里提供
 *   buildCron(结构化配置)  → cron
 *   describeCron(cron)     → 自然语言（"每天 02:00 执行"）
 *   nextRunTimes(cron, n)  → 下次执行时间（用于"下次执行：今天 02:00"这种提示）
 */

export type ScheduleMode =
  | 'manual'
  | 'everyMinute'
  | 'everyNMinutes'
  | 'hourly'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'custom'

/**
 * 「仅手动执行」用的哨兵 cron：2099 年 1 月 1 日 00:00 触发一次。
 *
 * 为什么还要给一个 cron：后端 dpp_etl_scheduler.cron_expression 是 NOT NULL，
 * 且「上线」时一定会按 cron 建本地 Quartz 任务。用一个远期时间点可以保证：
 * 任务能正常上线（上线后也能手动执行），但实际不会自动跑。
 */
export const MANUAL_CRON = '0 0 0 1 1 ? 2099'

export interface ScheduleConfig {
  mode: ScheduleMode
  /** 每 N 分钟 / 每 N 小时 */
  interval?: number
  /** 小时 0-23 */
  hour?: number
  /** 分钟 0-59 */
  minute?: number
  /** 星期（1=周一 … 7=周日，与界面展示一致） */
  weekdays?: number[]
  /** 每月几号 1-31 */
  dayOfMonth?: number
  /** 自定义 cron（mode='custom' 时使用） */
  cron?: string
}

const pad = (value: number): string => String(value).padStart(2, '0')

/** 结构化配置 → Quartz cron（6 位：秒 分 时 日 月 周） */
export function buildCron(config: ScheduleConfig): string {
  const minute = config.minute ?? 0
  const hour = config.hour ?? 2

  switch (config.mode) {
    case 'manual':
      return MANUAL_CRON
    case 'everyMinute':
      return '0 * * * * ?'
    case 'everyNMinutes': {
      const n = Math.max(1, Math.min(59, config.interval ?? 5))
      return `0 */${n} * * * ?`
    }
    case 'hourly':
      return `0 ${minute} * * * ?`
    case 'daily':
      return `0 ${minute} ${hour} * * ?`
    case 'weekly': {
      // Quartz 周字段：1=周日 … 7=周六；界面用 1=周一 … 7=周日，需要换算
      const days = (config.weekdays?.length ? config.weekdays : [1]).map((d) => (d === 7 ? 1 : d + 1))
      return `0 ${minute} ${hour} ? * ${days.join(',')}`
    }
    case 'monthly': {
      const day = Math.max(1, Math.min(28, config.dayOfMonth ?? 1))
      return `0 ${minute} ${hour} ${day} * ?`
    }
    case 'custom':
    default:
      return (config.cron || '0 0 2 * * ?').trim()
  }
}

const WEEKDAY_NAMES = ['一', '二', '三', '四', '五', '六', '日']

/** cron → 自然语言（覆盖我们生成的常见形态，其它原样展示） */
export function describeCron(cron?: string): string {
  const text = String(cron || '').trim()
  if (!text) return '未配置调度'
  if (text === MANUAL_CRON) return '仅手动执行（不自动触发）'
  const parts = text.split(/\s+/)
  if (parts.length < 6) return `自定义：${text}`

  const [sec, min, hour, dom, mon, dow] = parts

  if (sec !== '0') return `自定义：${text}`
  if (min === '*' && hour === '*' && dom === '*' && dow === '?') return '每分钟执行一次'
  if (/^\*\/\d+$/.test(min) && hour === '*' && dom === '*' && dow === '?') {
    return `每 ${min.slice(2)} 分钟执行一次`
  }
  if (/^\d+$/.test(min) && hour === '*' && dom === '*' && dow === '?') {
    return `每小时的第 ${min} 分钟执行一次`
  }
  if (/^\d+$/.test(min) && /^\d+$/.test(hour) && dom === '*' && dow === '?') {
    return `每天 ${pad(Number(hour))}:${pad(Number(min))} 执行`
  }
  if (/^\d+$/.test(min) && /^\d+$/.test(hour) && dom === '?' && /^\d+$/.test(dow)) {
    const qDow = Number(dow)
    const uiDow = qDow === 1 ? 7 : qDow - 1
    return `每周${WEEKDAY_NAMES[uiDow - 1]} ${pad(Number(hour))}:${pad(Number(min))} 执行`
  }
  if (/^\d+$/.test(min) && /^\d+$/.test(hour) && dom === '?' && /^[\d,\-]+$/.test(dow)) {
    const names = dow
      .split(',')
      .map((d) => {
        const n = Number(d)
        const ui = n === 1 ? 7 : n - 1
        return WEEKDAY_NAMES[ui - 1]
      })
      .join('、')
    return `每周${names} ${pad(Number(hour))}:${pad(Number(min))} 执行`
  }
  if (/^\d+$/.test(min) && /^\d+$/.test(hour) && /^\d+$/.test(dom) && dow === '?') {
    return `每月 ${dom} 号 ${pad(Number(hour))}:${pad(Number(min))} 执行`
  }
  return `自定义：${text}`
}

/** 单个字段是否匹配（支持 * ? 数字 列表 范围 步长） */
function matchField(field: string, value: number, min: number, max: number): boolean {
  if (field === '*' || field === '?') return true
  return field.split(',').some((segment) => {
    const [rangePart, stepPart] = segment.split('/')
    const step = stepPart ? Number(stepPart) : 1
    let from = min
    let to = max
    if (rangePart !== '*') {
      if (rangePart.includes('-')) {
        const [a, b] = rangePart.split('-')
        from = Number(a)
        to = Number(b)
      } else {
        from = Number(rangePart)
        to = Number(rangePart)
      }
    }
    if (Number.isNaN(from) || Number.isNaN(to) || step <= 0) return false
    return value >= from && value <= to && (value - from) % step === 0
  })
}

/** Quartz 周字段（1=周日…7=周六）→ JS getDay（0=周日…6=周六） */
function quartzDowToJs(dow: number): number {
  return dow === 1 ? 0 : dow - 1
}

/** 计算接下来 n 次执行时间（分钟精度；秒字段非 0 时退化为按分钟判断） */
export function nextRunTimes(cron: string | undefined, count = 3, from: Date = new Date()): Date[] {
  const text = String(cron || '').trim()
  // 「仅手动执行」不返回下次时间，避免界面上出现"下次执行 2099-01-01"这种误导
  if (text === MANUAL_CRON) return []
  const parts = text.split(/\s+/)
  if (parts.length < 6) return []
  const [, min, hour, dom, mon, dow] = parts
  const result: Date[] = []
  const cursor = new Date(from.getTime())
  // 从下一分钟开始找，避免同一分钟内重复
  cursor.setSeconds(0, 0)
  cursor.setMinutes(cursor.getMinutes() + 1)
  const limit = 366 * 24 * 60 // 最多往后找一年
  for (let i = 0; i < limit && result.length < count; i++) {
    const jsDow = cursor.getDay() === 0 ? 1 : cursor.getDay() + 1 // → Quartz 1..7
    const matched =
      matchField(min, cursor.getMinutes(), 0, 59) &&
      matchField(hour, cursor.getHours(), 0, 23) &&
      matchField(mon, cursor.getMonth() + 1, 1, 12) &&
      (dom === '*' || dom === '?' || matchField(dom, cursor.getDate(), 1, 31)) &&
      (dow === '*' || dow === '?' || matchField(dow, jsDow, 1, 7))
    if (matched) result.push(new Date(cursor.getTime()))
    cursor.setMinutes(cursor.getMinutes() + 1)
  }
  return result
}

/** 把 Date 格式化成「今天 02:00 / 明天 02:00 / 11-02 02:00」 */
export function formatNextRun(date: Date, now: Date = new Date()): string {
  const sameDay = date.toDateString() === now.toDateString()
  const tomorrow = new Date(now.getTime())
  tomorrow.setDate(tomorrow.getDate() + 1)
  const isTomorrow = date.toDateString() === tomorrow.toDateString()
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  if (sameDay) return `今天 ${time}`
  if (isTomorrow) return `明天 ${time}`
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${time}`
}

/** 从已有 cron 反推结构化配置（编辑回填用） */
export function parseCron(cron?: string): ScheduleConfig {
  const text = String(cron || '').trim()
  if (text === MANUAL_CRON) return { mode: 'manual' }
  const parts = text.split(/\s+/)
  if (parts.length < 6) return { mode: 'custom', cron: text || '0 0 2 * * ?' }
  const [sec, min, hour, dom, mon, dow] = parts

  if (sec === '0' && min === '*' && hour === '*' && dom === '*' && dow === '?') {
    return { mode: 'everyMinute' }
  }
  if (sec === '0' && /^\*\/\d+$/.test(min) && hour === '*' && dom === '*' && dow === '?') {
    return { mode: 'everyNMinutes', interval: Number(min.slice(2)) }
  }
  if (sec === '0' && /^\d+$/.test(min) && hour === '*' && dom === '*' && dow === '?') {
    return { mode: 'hourly', minute: Number(min) }
  }
  if (sec === '0' && /^\d+$/.test(min) && /^\d+$/.test(hour) && dom === '*' && dow === '?') {
    return { mode: 'daily', hour: Number(hour), minute: Number(min) }
  }
  if (sec === '0' && /^\d+$/.test(min) && /^\d+$/.test(hour) && dom === '?' && /^\d+$/.test(dow)) {
    const q = Number(dow)
    const ui = q === 1 ? 7 : q - 1
    return { mode: 'weekly', hour: Number(hour), minute: Number(min), weekdays: [ui] }
  }
  if (sec === '0' && /^\d+$/.test(min) && /^\d+$/.test(hour) && /^\d+$/.test(dom) && dow === '?') {
    return { mode: 'monthly', hour: Number(hour), minute: Number(min), dayOfMonth: Number(dom) }
  }
  return { mode: 'custom', cron: text }
}

/** 供外部使用：Quartz 周字段换算（保留导出，便于测试与复用） */
export const toQuartzDow = (uiDay: number): number => (uiDay === 7 ? 1 : uiDay + 1)
export const fromQuartzDow = (quartzDay: number): number => (quartzDay === 1 ? 7 : quartzDay - 1)
export { quartzDowToJs }
