import { describe, expect, it } from 'vitest'
import { formatRelativeTime } from '@/utils/format'

/**
 * 时间要用自然语言展示（质量任务的「最近执行」等），
 * 这里固定 now 保证离线可重复。
 */
describe('formatRelativeTime', () => {
  const now = new Date('2026-11-05T12:00:00+08:00')

  it('空值显示未执行', () => {
    expect(formatRelativeTime(null, now)).toBe('未执行')
    expect(formatRelativeTime('', now)).toBe('未执行')
  })

  it('1 分钟内显示刚刚', () => {
    expect(formatRelativeTime('2026-11-05T11:59:40+08:00', now)).toBe('刚刚')
  })

  it('1 小时内显示 N 分钟前', () => {
    expect(formatRelativeTime('2026-11-05T11:45:00+08:00', now)).toBe('15 分钟前')
    expect(formatRelativeTime('2026-11-05T11:00:30+08:00', now)).toBe('59 分钟前')
  })

  it('今天显示今天 HH:mm', () => {
    expect(formatRelativeTime('2026-11-05T08:05:00+08:00', now)).toBe('今天 08:05')
  })

  it('昨天显示昨天 HH:mm', () => {
    expect(formatRelativeTime('2026-11-04T22:30:00+08:00', now)).toBe('昨天 22:30')
  })

  it('今年更早显示 MM-DD HH:mm', () => {
    expect(formatRelativeTime('2026-09-01T07:08:00+08:00', now)).toBe('09-01 07:08')
  })

  it('跨年显示完整日期', () => {
    expect(formatRelativeTime('2025-12-31T23:59:00+08:00', now)).toBe('2025-12-31 23:59')
  })

  it('未来时间按日期显示', () => {
    expect(formatRelativeTime('2026-11-06T09:00:00+08:00', now)).toBe('11-06 09:00')
  })

  it('无法解析时原样返回', () => {
    expect(formatRelativeTime('not-a-date', now)).toBe('not-a-date')
  })
})
