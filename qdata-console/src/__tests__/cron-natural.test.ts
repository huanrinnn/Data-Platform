import { describe, expect, it } from 'vitest'
import {
  MANUAL_CRON,
  buildCron,
  describeCron,
  formatNextRun,
  nextRunTimes,
  parseCron,
} from '@/views/dpp/task/components/cron-natural'

describe('buildCron（自然语言 → cron）', () => {
  it('每分钟 / 每 N 分钟 / 每小时', () => {
    expect(buildCron({ mode: 'everyMinute' })).toBe('0 * * * * ?')
    expect(buildCron({ mode: 'everyNMinutes', interval: 5 })).toBe('0 */5 * * * ?')
    expect(buildCron({ mode: 'hourly', minute: 15 })).toBe('0 15 * * * ?')
  })

  it('每天 / 每周 / 每月', () => {
    expect(buildCron({ mode: 'daily', hour: 2, minute: 0 })).toBe('0 0 2 * * ?')
    // 界面 1=周一 → Quartz 2
    expect(buildCron({ mode: 'weekly', hour: 9, minute: 30, weekdays: [1] })).toBe('0 30 9 ? * 2')
    // 界面 7=周日 → Quartz 1
    expect(buildCron({ mode: 'weekly', hour: 9, minute: 0, weekdays: [7] })).toBe('0 0 9 ? * 1')
    expect(buildCron({ mode: 'monthly', hour: 1, minute: 0, dayOfMonth: 5 })).toBe('0 0 1 5 * ?')
  })

  it('自定义模式原样返回', () => {
    expect(buildCron({ mode: 'custom', cron: '0 0 8 ? * 2,3,4,5,6' })).toBe('0 0 8 ? * 2,3,4,5,6')
  })
})

describe('describeCron（cron → 人话）', () => {
  it('常见形态都能读出来', () => {
    expect(describeCron('0 * * * * ?')).toBe('每分钟执行一次')
    expect(describeCron('0 */5 * * * ?')).toBe('每 5 分钟执行一次')
    expect(describeCron('0 15 * * * ?')).toBe('每小时的第 15 分钟执行一次')
    expect(describeCron('0 0 2 * * ?')).toBe('每天 02:00 执行')
    expect(describeCron('0 30 9 ? * 2')).toBe('每周一 09:30 执行')
    expect(describeCron('0 0 1 5 * ?')).toBe('每月 5 号 01:00 执行')
  })

  it('看不懂的形态原样展示，不臆造', () => {
    expect(describeCron('0 0 8 ? * 2,3,4,5,6')).toContain('每周')
    expect(describeCron('30 0 2 * * ?')).toBe('自定义：30 0 2 * * ?')
    expect(describeCron('')).toBe('未配置调度')
  })
})

describe('parseCron（cron → 结构化，编辑回填用）', () => {
  it('能和 buildCron 往返一致', () => {
    const cases = [
      '0 * * * * ?',
      '0 */5 * * * ?',
      '0 15 * * * ?',
      '0 0 2 * * ?',
      '0 0 1 5 * ?',
      '0 30 9 ? * 2',
    ]
    for (const cron of cases) {
      const parsed = parseCron(cron)
      expect(parsed.mode).not.toBe('custom')
      expect(buildCron(parsed)).toBe(cron)
    }
  })

  it('复杂表达式落回 custom', () => {
    const parsed = parseCron('0 0 8 ? * 2,3,4,5,6')
    expect(parsed.mode).toBe('custom')
    expect(parsed.cron).toBe('0 0 8 ? * 2,3,4,5,6')
  })
})

describe('nextRunTimes（下次执行时间）', () => {
  it('每天 02:00：从 01:00 起算应是当天 02:00', () => {
    const from = new Date(2026, 9, 31, 1, 0, 0)
    const [next] = nextRunTimes('0 0 2 * * ?', 1, from)
    expect(next.getMonth()).toBe(9)
    expect(next.getDate()).toBe(31)
    expect(next.getHours()).toBe(2)
    expect(next.getMinutes()).toBe(0)
  })

  it('每天 02:00：从 03:00 起算应跳过当天，落到次日', () => {
    const from = new Date(2026, 9, 31, 3, 0, 0)
    const [next] = nextRunTimes('0 0 2 * * ?', 1, from)
    expect(next.getDate()).toBe(1)
    expect(next.getMonth()).toBe(10)
  })

  it('每 5 分钟能算出 3 个连续的整 5 分', () => {
    const from = new Date(2026, 9, 31, 10, 1, 0)
    const times = nextRunTimes('0 */5 * * * ?', 3, from)
    expect(times).toHaveLength(3)
    expect(times.map((d) => d.getMinutes())).toEqual([5, 10, 15])
  })

  it('每周一 09:30 只会落在周一', () => {
    const from = new Date(2026, 9, 31, 0, 0, 0) // 2026-10-31 是周六
    const [next] = nextRunTimes('0 30 9 ? * 2', 1, from)
    expect(next.getDay()).toBe(1) // 周一
    expect(next.getHours()).toBe(9)
    expect(next.getMinutes()).toBe(30)
  })
})

describe('formatNextRun', () => {
  it('今天 / 明天 / 具体日期', () => {
    const now = new Date(2026, 9, 31, 1, 0, 0)
    expect(formatNextRun(new Date(2026, 9, 31, 2, 0, 0), now)).toBe('今天 02:00')
    expect(formatNextRun(new Date(2026, 10, 1, 2, 0, 0), now)).toBe('明天 02:00')
    expect(formatNextRun(new Date(2026, 10, 5, 9, 30, 0), now)).toBe('11-05 09:30')
  })
})

describe('仅手动执行（不自动触发）', () => {
  it('生成的是一个远期占位 cron，不会真的按时间跑', () => {
    const cron = buildCron({ mode: 'manual' })
    expect(cron).toBe(MANUAL_CRON)
    expect(cron).toContain('2099')
  })

  it('人话描述明确是"仅手动执行"', () => {
    expect(describeCron(MANUAL_CRON)).toBe('仅手动执行（不自动触发）')
  })

  it('不给出"下次执行时间"（避免显示 2099 年误导用户）', () => {
    expect(nextRunTimes(MANUAL_CRON, 3)).toEqual([])
  })

  it('能反解回"仅手动执行"模式（编辑回填）', () => {
    expect(parseCron(MANUAL_CRON).mode).toBe('manual')
    expect(buildCron(parseCron(MANUAL_CRON))).toBe(MANUAL_CRON)
  })
})