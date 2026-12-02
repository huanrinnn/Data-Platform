import { describe, expect, it } from 'vitest'
import { looksSensitive, unclassifiedSensitiveFields } from '@/utils/sensitive-field'

/** 发布前门禁：只识别明显的 PII 字段名，避免误伤普通业务字段 */
describe('looksSensitive', () => {
  it('命中常见 PII 字段', () => {
    expect(looksSensitive('phone')).toBe(true)
    expect(looksSensitive('customer_phone')).toBe(true)
    expect(looksSensitive('id_card')).toBe(true)
    expect(looksSensitive('email_address')).toBe(true)
    expect(looksSensitive('bank_card_no')).toBe(true)
  })

  it('普通字段不误判', () => {
    expect(looksSensitive('amount')).toBe(false)
    expect(looksSensitive('order_id')).toBe(false)
    expect(looksSensitive('note')).toBe(false)
    expect(looksSensitive('')).toBe(false)
    expect(looksSensitive(null)).toBe(false)
  })
})

describe('unclassifiedSensitiveFields', () => {
  it('只挑未分级的疑似敏感字段', () => {
    const names = unclassifiedSensitiveFields([
      { columnName: 'phone', safetyLevelId: null },
      { columnName: 'customer_phone', safetyLevelId: '13' },
      { columnName: 'email', safetyLevelId: undefined },
      { columnName: 'amount' },
    ])
    expect(names).toEqual(['phone', 'email'])
  })

  it('全部分级后返回空数组', () => {
    expect(unclassifiedSensitiveFields([{ columnName: 'phone', safetyLevelId: 13 }])).toEqual([])
  })
})
