/**
 * 由「可视化加工配置」生成 SQL（数据加工页用，用户不需要会写 SQL）。
 *
 * 支持的加工方式：
 * - plain     原样输出
 * - rename    只改目标列名（数据原样）
 * - concat    CONCAT_WS 拼接多列
 * - map       CASE WHEN 值映射
 * - coalesce  COALESCE 空值替换
 * - const     常量列
 *
 * 目标表两种模式：
 * - new      先 DROP 再 CREATE TABLE ... AS SELECT（执行时自动建表）
 * - existing 先清空再 INSERT ... SELECT（写入已有表，按列名对齐）
 */
export type FieldKind = 'plain' | 'rename' | 'concat' | 'map' | 'coalesce' | 'const' | 'clean'
export type ProcessTargetMode = 'new' | 'existing'

export interface FieldRule {
  key: string
  enabled: boolean
  /** 源列名；常量列为空 */
  sourceName: string
  /** 源列类型，仅用于展示 */
  sourceType?: string
  targetName: string
  kind: FieldKind
  /** kind=clean 时：清洗配方编译出的 SQL 表达式 */
  expr?: string
  /** kind=clean 时：配方步骤（规则码+参数），保存/执行时用它重新编译，保证规则改动自动生效 */
  cleanSteps?: Array<{ code: string; params?: Record<string, string> }>
  /** concat：要拼接的源列 */
  concatColumns?: string[]
  /** concat：分隔符，默认 "-" */
  separator?: string
  /** map：映射规则 */
  mapRules?: Array<{ from: string; to: string }>
  /** map/coalesce：兜底值 */
  mapDefault?: string
  nullDefault?: string
  /** const：常量值 */
  constValue?: string
}

export interface ProcessSqlInput {
  sourceTable: string
  targetTable: string
  targetMode: ProcessTargetMode
  fields: FieldRule[]
  distinct?: boolean
  /** 行级过滤表达式（拼进 WHERE） */
  rowFilters?: string[]
  /** 行级取一条表达式（ROW_NUMBER()...=1） */
  rowWindows?: string[]
}

/**
 * SQL 字符串字面量转义。
 *
 * 目标库是 MySQL 语法（生成器本身就用反引号和 DELETE/INSERT），而 MySQL 默认会话里
 * **反斜杠也是转义符**：常量 `C:\temp` 直接写成 'C:\temp' 会被解析成制表符，末尾单个
 * 反斜杠还会让整条语句语法错误。所以先双写反斜杠，再双写单引号。
 *
 * （若目标会话启用了 NO_BACKSLASH_ESCAPES，反斜杠应保持单个 —— 届时按方言分支处理即可。）
 */
const quote = (value: string): string =>
  `'${String(value ?? '').replace(/\\/g, '\\\\').replace(/'/g, "''")}'`

/** 列名加反引号（避免关键字冲突） */
const col = (name: string): string => `\`${name}\``

function fieldExpression(rule: FieldRule): string | null {
  const alias = rule.targetName?.trim()
  if (!alias) return null

  switch (rule.kind) {
    case 'const':
      return `${quote(rule.constValue ?? '')} AS ${col(alias)}`
    case 'concat': {
      const cols = (rule.concatColumns || []).filter(Boolean)
      if (!cols.length) return `${col(rule.sourceName)} AS ${col(alias)}`
      const sep = quote(rule.separator ?? '-')
      const parts = cols.map((c) => col(c)).join(`, ${sep}, `)
      return `CONCAT(${parts}) AS ${col(alias)}`
    }
    case 'map': {
      const rules = (rule.mapRules || []).filter((r) => r.from !== '' || r.to !== '')
      if (!rules.length) return `${col(rule.sourceName)} AS ${col(alias)}`
      const whens = rules.map((r) => `WHEN ${col(rule.sourceName)} = ${quote(r.from)} THEN ${quote(r.to)}`).join(' ')
      const fallback =
        rule.mapDefault !== undefined && rule.mapDefault !== ''
          ? quote(rule.mapDefault)
          : col(rule.sourceName)
      return `CASE ${whens} ELSE ${fallback} END AS ${col(alias)}`
    }
    case 'coalesce': {
      if (rule.nullDefault === undefined || rule.nullDefault === '') {
        return `${col(rule.sourceName)} AS ${col(alias)}`
      }
      return `COALESCE(${col(rule.sourceName)}, ${quote(rule.nullDefault)}) AS ${col(alias)}`
    }
    case 'clean':
      // 清洗配方：用编译好的表达式，但**必须补上目标列别名**，
      // 否则 CREATE TABLE AS SELECT 出来的列名是 `TRIM(phone)` 这样的表达式本身，
      // 与用户配置的输出列名不一致（写入已有表时也会按位置错位）。
      return `${rule.expr && rule.expr.trim() ? rule.expr.trim() : col(rule.sourceName)} AS ${col(alias)}`
    case 'rename':
    case 'plain':
    default:
      return rule.sourceName === alias
        ? col(rule.sourceName)
        : `${col(rule.sourceName)} AS ${col(alias)}`
  }
}

/** 源表与目标表是否是同一张表（忽略大小写与首尾空格） */
export function isSameTable(source?: string | null, target?: string | null): boolean {
  const a = String(source ?? '').trim().toLowerCase()
  const b = String(target ?? '').trim().toLowerCase()
  return !!a && !!b && a === b
}

export function buildProcessSql(input: ProcessSqlInput): string {
  const fields = (input.fields || []).filter((f) => f.enabled && f.targetName?.trim())
  if (!input.sourceTable || !input.targetTable || !fields.length) return ''
  // 源表 = 目标表时脚本会先把目标表清空（新建表模式直接删表），再回读同一张表 —— 必然丢数据。
  // 这里直接返回空串，编辑器据此拦住提交；后端执行器也有一道同样的校验。
  if (isSameTable(input.sourceTable, input.targetTable)) return ''

  const exprs = fields.map(fieldExpression).filter((e): e is string => !!e)
  if (!exprs.length) return ''

  const distinct = input.distinct ? 'DISTINCT ' : ''
  const filters = (input.rowFilters || []).filter((f) => !!f && f.trim())
  const windows = (input.rowWindows || []).filter((w) => !!w && w.trim())
  const whereSql = filters.length ? `\nWHERE ${filters.map((f) => `(${f})`).join('\n  AND ')}` : ''
  const fromSql = `FROM ${col(input.sourceTable)}`

  let select: string
  if (windows.length) {
    // 窗口函数必须在「源表行」上算：
    // 行级规则参数里写的是源列名（PARTITION BY `id`），而字段加工可能把 id 改名成 customer_id，
    // 如果在外层对"已改名的子查询"算窗口，PARTITION BY `id` 就会报未知列；排序字段即使不输出也同理。
    // 这里先用 src.* 把整行带进子查询，再在外层按目标列投影，两件事互不影响。
    // 多条"取一条"规则同时生效语义不明确，按第一条算 rn。
    const rnExpr = windows[0].replace(/\s*=\s*1\s*$/, '')
    select =
      `SELECT ${distinct}${exprs.join(',\n       ')}\n` +
      `FROM (\nSELECT __src.*, (${rnExpr}) AS __rn\n${fromSql} __src${whereSql}\n) __base\nWHERE __rn = 1`
  } else {
    select = `SELECT ${distinct}${exprs.join(',\n       ')}\n${fromSql}${whereSql}`
  }

  if (input.targetMode === 'new') {
    return `DROP TABLE IF EXISTS ${col(input.targetTable)};\nCREATE TABLE ${col(input.targetTable)} AS\n${select};\n`
  }

  const columns = fields.map((f) => col(f.targetName.trim())).join(', ')
  return `DELETE FROM ${col(input.targetTable)};\nINSERT INTO ${col(input.targetTable)} (${columns})\n${select};\n`
}

/** 目标表列信息（只用到名字与可空标记） */
export interface TargetColumnInfo {
  engName: string
  /** 后端约定：'1' = NOT NULL（必填），'0' = 可为空 */
  nullableFlag?: string
}

/**
 * 找出「写入已有表」时没有被输出列覆盖的必填列。
 *
 * 这些列是 NOT NULL 且没有默认值，INSERT 时拿不到值，数据库会直接报
 * `Field 'xxx' doesn't have a default value` —— 与其让用户跑一次才看到失败，不如提交前拦住。
 */
export function findUncoveredRequiredColumns(
  fields: FieldRule[],
  targetColumns: TargetColumnInfo[],
): string[] {
  if (!targetColumns?.length) return []
  const required = targetColumns
    .filter((c) => String(c.nullableFlag) === '1')
    .map((c) => c.engName)
  const covered = new Set(
    (fields || []).filter((f) => f.enabled).map((f) => f.targetName?.trim()).filter(Boolean) as string[],
  )
  return required.filter((name) => !covered.has(name))
}

/**
 * 找出「源列可能为 NULL、但目标列必填」的风险列。
 *
 * 这类列即使列名对得上，跑起来也会报 `Column 'x' cannot be null`（源表有脏数据）。
 * 前端据此提示用户给这些列配置「空值替换」，或改用新建表（新表列允许为空）。
 */
export function findNullRiskColumns(
  fields: FieldRule[],
  sourceColumns: Array<{ engName: string; nullableFlag?: string }>,
  targetColumns: TargetColumnInfo[],
): string[] {
  if (!sourceColumns?.length || !targetColumns?.length) return []
  // 源端 nullableFlag：'0' = 可为空（后端 columnsList 约定 '1' = NOT NULL）
  const sourceNullable = new Map(sourceColumns.map((c) => [c.engName, String(c.nullableFlag) === '0']))
  const required = new Set(
    targetColumns.filter((c) => String(c.nullableFlag) === '1').map((c) => c.engName),
  )
  return (fields || [])
    .filter((f) => f.enabled && !!f.targetName?.trim() && !!f.sourceName)
    .filter((f) => f.kind !== 'coalesce' && f.kind !== 'const' && f.kind !== 'concat' && f.kind !== 'map')
    .filter((f) => required.has(f.targetName.trim()) && sourceNullable.get(f.sourceName) === true)
    .map((f) => f.targetName.trim())
}

/** 按列类型给出空值替换的默认值（数字给 0，其余给 '-'） */
export function defaultNullReplacement(columnType?: string): string {
  const type = String(columnType || '').toUpperCase()
  if (/INT|DECIMAL|NUMERIC|BIGINT|SMALLINT|TINYINT|FLOAT|DOUBLE|NUMBER/.test(type)) return '0'
  return '-'
}

/**
 * 找出「应该重命名目标列」的项。
 *
 * 判定：输出列名变了（targetName ≠ sourceName），且**源列名在目标表里存在**、**新列名不存在**。
 * 这种情况用户的意图是"把这列改名"，而不是"新增一列"（新增会留下原列，且原列可能 NOT NULL 无人填）。
 */
export function findRenameCandidates(
  fields: FieldRule[],
  targetColumns: TargetColumnInfo[],
): Array<{ oldName: string; newName: string }> {
  if (!targetColumns?.length) return []
  const targets = new Set(targetColumns.map((c) => c.engName))
  return (fields || [])
    .filter((f) => f.enabled && !!f.sourceName && !!f.targetName?.trim())
    .filter((f) => f.targetName.trim() !== f.sourceName)
    .filter((f) => targets.has(f.sourceName) && !targets.has(f.targetName.trim()))
    .map((f) => ({ oldName: f.sourceName, newName: f.targetName.trim() }))
}
