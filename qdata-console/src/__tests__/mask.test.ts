import { describe, expect, it } from 'vitest'
import { maskRuleText, maskValue } from '@/utils/mask'

/** 脱敏预览：敏感等级页和资产字段共用，边角规则必须有确定行为 */
describe('maskValue', () => {
  it('按 4~7 位脱敏手机号', () => {
    expect(maskValue('13800138000', { startCharLoc: 4, endCharLoc: 7 })).toBe('138****8000')
  })

  it('支持多位掩码字符', () => {
    expect(maskValue('abcdef', { startCharLoc: 2, endCharLoc: 3, maskCharacter: '#' })).toBe('a##def')
  })

  it('没有起止位时不脱敏', () => {
    expect(maskValue('13800138000', {})).toBe('13800138000')
    expect(maskValue('13800138000', null)).toBe('13800138000')
  })

  it('结束位超过长度时截断到末尾', () => {
    expect(maskValue('12345', { startCharLoc: 3, endCharLoc: 99 })).toBe('12***')
  })

  it('起止位颠倒时原样返回', () => {
    expect(maskValue('12345', { startCharLoc: 5, endCharLoc: 2 })).toBe('12345')
  })

  it('空值返回空串', () => {
    expect(maskValue('', { startCharLoc: 1, endCharLoc: 2 })).toBe('')
    expect(maskValue(null, { startCharLoc: 1, endCharLoc: 2 })).toBe('')
  })

  it('识别规则 1 全局：整段遮住', () => {
    expect(maskValue('abcdef', { sensitiveRule: '1' })).toBe('******')
    expect(maskValue('abcdef', { sensitiveRule: '1', startCharLoc: 2, endCharLoc: 3 })).toBe('******')
  })

  it('识别规则 2 起始位：从起始位遮到末尾', () => {
    expect(maskValue('13800138000', { sensitiveRule: '2', startCharLoc: 4 })).toBe('138********')
  })
})

describe('maskRuleText', () => {
  it('同时有起止位', () => {
    expect(maskRuleText({ startCharLoc: 4, endCharLoc: 7, maskCharacter: '*' })).toBe('第 4~7 位 → **')
  })

  it('只有起始位或结束位', () => {
    expect(maskRuleText({ startCharLoc: 4 })).toBe('第 4 位起 → **')
    expect(maskRuleText({ endCharLoc: 7 })).toBe('至第 7 位 → **')
  })

  it('没有规则视为不脱敏', () => {
    expect(maskRuleText({})).toBe('不脱敏')
    expect(maskRuleText(null)).toBe('不脱敏')
  })

  it('规则 1 展示为全字段', () => {
    expect(maskRuleText({ sensitiveRule: '1' })).toBe('全字段 → **')
  })

  it('规则 2 即使填了结束位也按「起始位到末尾」展示', () => {
    expect(maskRuleText({ sensitiveRule: '2', startCharLoc: 4, endCharLoc: 7 })).toBe('第 4 位起 → **')
  })
})
