/**
 * 疑似敏感字段识别（发布前检查用）。
 *
 * 只做「明显 PII」的提示，不做自动分级：命中后要求人工确认/分级，
 * 避免把普通字段误判为敏感数据。
 */
const SENSITIVE_PATTERN =
  /(^|_)(phone|mobile|tel|telephone|email|mail|id_card|idcard|id_no|passport|bank_card|card_no|account_no|address)(_|$)/i

export function looksSensitive(columnName?: string | null): boolean {
  const name = String(columnName || '').trim()
  return !!name && SENSITIVE_PATTERN.test(name)
}

/** 从字段列表里挑出「疑似敏感但未分级」的字段名 */
export function unclassifiedSensitiveFields(
  columns: Array<{ columnName?: string | null; safetyLevelId?: number | string | null }>,
): string[] {
  return columns
    .filter((column) => !column.safetyLevelId && looksSensitive(column.columnName))
    .map((column) => String(column.columnName))
}
