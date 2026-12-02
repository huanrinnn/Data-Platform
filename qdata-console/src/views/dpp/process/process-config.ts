/**
 * 加工任务的 draft_json 序列化 / 回填。
 *
 * 从 ProcessEditor.vue 抽出来的纯函数：这里只管"存什么、怎么读回来"，
 * 不碰 Vue 的响应式对象，方便单测覆盖"保存 → 再打开 → 再保存"的往返一致性。
 *
 * 存的内容分两类：
 * - 可视化配置：源表、目标表、字段加工方式
 * - 行级规则：只存"规则码 + 参数"，编译后的 SQL 表达式不存（回填时按规则库最新模板重编译）
 * - advanced / sql：手写 SQL 模式标记与快照，否则再次编辑会被可视化配置覆盖
 */
export type ProcessTargetMode = 'new' | 'existing'

import type { FieldRule } from './build-process-sql'

export interface SavedRowRule {
  code: string
  kind?: 'filter' | 'window'
  params?: Record<string, string>
}

export interface SavedProcessConfig {
  sourceTable?: string | null
  targetMode?: ProcessTargetMode
  targetTable?: string
  distinct?: boolean
  fields?: FieldRule[]
  /** 行级规则的规则码与参数（编译结果不存） */
  rowRules?: SavedRowRule[]
  /** 是否"手写 SQL"模式 */
  advanced?: boolean
  /** 手写 SQL 快照（仅回填展示用） */
  sql?: string
}

/** 行级规则的元数据（来自规则库 scope=row） */
export interface RowRuleMeta {
  name: string
  kind: 'filter' | 'window'
  schema: Array<{ key: string; label?: string; type?: string; default?: unknown; required?: boolean }>
}

/** 编辑器里的一行行级规则 */
export interface RowRuleState extends RowRuleMeta {
  code: string
  params: Record<string, string>
  /** 编译后的 SQL 表达式，保存时不落库 */
  expr: string
}

/** 从 draft_json 里取出 processConfig；没有或格式不对返回 null */
export function parseProcessConfig(draftJson?: string | null): SavedProcessConfig | null {
  if (!draftJson) return null
  try {
    const parsed = JSON.parse(draftJson) as { processConfig?: unknown }
    const config = parsed?.processConfig
    if (!config || typeof config !== 'object') return null
    return config as SavedProcessConfig
  } catch {
    return null
  }
}

/** 组装 processConfig（保留 draft_json 里其它字段，如执行延迟/重试配置） */
export function buildProcessConfigSnapshot(input: {
  sourceTable: string | null
  targetMode: ProcessTargetMode
  targetTable: string
  distinct: boolean
  fields: FieldRule[]
  rowRules: RowRuleState[]
  advanced: boolean
  sql: string
}): Record<string, unknown> {
  return {
    sourceTable: input.sourceTable,
    targetMode: input.targetMode,
    targetTable: input.targetTable,
    distinct: input.distinct,
    // 编译结果也留一份，便于排查历史任务；回填以 rowRules 为准
    rowFilters: input.rowRules.filter((r) => r.kind === 'filter').map((r) => r.expr),
    rowWindows: input.rowRules.filter((r) => r.kind === 'window').map((r) => r.expr),
    rowRules: input.rowRules.map((r) => ({ code: r.code, kind: r.kind, params: { ...r.params } })),
    advanced: input.advanced,
    sql: input.advanced ? input.sql : '',
    fields: input.fields,
  }
}

/** 把快照写回 draft_json（保留原有其它字段） */
export function buildDraftJson(
  baseDraftJson: string | null | undefined,
  snapshot: Record<string, unknown>,
): string {
  let base: Record<string, unknown> = {}
  if (baseDraftJson) {
    try {
      base = (JSON.parse(baseDraftJson) as Record<string, unknown>) || {}
    } catch {
      base = {}
    }
  }
  return JSON.stringify({ ...base, processConfig: snapshot })
}

/**
 * 回填行级规则：按规则码找元数据（名称、类型、参数表单），参数沿用保存值。
 *
 * 找不到元数据（规则被删）时保留 code 并退化成 filter，参数仍带回来，用户能看到并处理。
 */
export function hydrateRowRules(
  saved: SavedProcessConfig | null,
  metaByCode: Record<string, RowRuleMeta | undefined>,
): RowRuleState[] {
  const list = saved?.rowRules || []
  return list.map((rule) => {
    const meta = metaByCode[rule.code]
    return {
      code: rule.code,
      name: meta?.name || rule.code,
      kind: (rule.kind || meta?.kind || 'filter') as 'filter' | 'window',
      params: { ...(rule.params || {}) },
      schema: meta?.schema || [],
      expr: '',
    }
  })
}
