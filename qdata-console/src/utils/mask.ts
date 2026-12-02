/**
 * 脱敏规则展示与示例。
 *
 * 后端 `da_sensitive_level` 的规则是「起始位（1 基）+ 结束位 + 掩码字符」，
 * 例如 手机号 4~7 位 → 138****8000。这里统一前端预览逻辑，敏感等级页与
 * 资产详情字段列共用同一套口径。
 */
export interface MaskRule {
  /** 识别规则：1 全局 / 2 起始位 / 3 自定义（字典 da_sensitive_level_rule） */
  sensitiveRule?: string | null
  startCharLoc?: number | null
  endCharLoc?: number | null
  maskCharacter?: string | null
}

/** 按起止位把字符替换成掩码；规则不完整或越界时原样返回 */
export function maskValue(value: string | null | undefined, rule?: MaskRule | null): string {
  const text = String(value ?? '')
  if (!text || !rule) return text
  const length = text.length
  const mask = rule.maskCharacter || '*'
  const ruleCode = String(rule.sensitiveRule ?? '')
  // 1 全局：整段遮住，不看起止位
  if (ruleCode === '1') return mask.repeat(length)
  const start = Number(rule.startCharLoc ?? 0)
  const end = Number(rule.endCharLoc ?? 0)
  // 2 起始位：从 start 一直遮到末尾
  if (ruleCode === '2' && start > 0) {
    const from = Math.min(length, start - 1)
    return text.slice(0, from) + mask.repeat(length - from)
  }
  if (!start || !end || Number.isNaN(start) || Number.isNaN(end)) return text
  const from = Math.max(0, start - 1)
  const to = Math.min(length, end)
  if (to <= from) return text
  return text.slice(0, from) + mask.repeat(to - from) + text.slice(to)
}

/** 规则的中文描述，用于表格列；没有起止位视为不脱敏 */
export function maskRuleText(rule?: MaskRule | null): string {
  if (!rule) return '不脱敏'
  const start = Number(rule.startCharLoc ?? 0)
  const end = Number(rule.endCharLoc ?? 0)
  const mask = (rule.maskCharacter || '*').repeat(2)
  const ruleCode = String(rule.sensitiveRule ?? '')
  if (ruleCode === '1') return `全字段 → ${mask}`
  if (ruleCode === '2' && start) return `第 ${start} 位起 → ${mask}`
  if (start && end) return `第 ${start}~${end} 位 → ${mask}`
  if (start) return `第 ${start} 位起 → ${mask}`
  if (end) return `至第 ${end} 位 → ${mask}`
  return '不脱敏'
}
