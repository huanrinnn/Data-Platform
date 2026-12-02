/**
 * 把老加工任务的 SQL 反推成可视化配置（processConfig），用于写回 draft_json。
 *
 * 用法：
 *   node scripts/reconstruct-process-config.mjs            # 只反推 + 打印，不改库
 *   APPLY=1 node scripts/reconstruct-process-config.mjs     # 生成 update.sql（用 hex 避免转义问题）
 */
import { writeFileSync } from 'node:fs'

const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const TASK_ID = Number(process.env.TASK_ID || 84)
const APPLY = process.env.APPLY === '1'

async function redisGet(key) {
  const net = await import('node:net')
  const cmd = (...p) => `*${p.length}\r\n` + p.map((x) => `$${Buffer.byteLength(x)}\r\n${x}\r\n`).join('')
  return new Promise((res, rej) => {
    const s = net.connect(16379, '127.0.0.1')
    let b = ''
    let a = false
    s.setTimeout(5000)
    s.on('connect', () => s.write(cmd('AUTH', PW)))
    s.on('data', (c) => {
      b += c.toString()
      if (!a) { if (b.includes('+OK')) { a = true; b = ''; s.write(cmd('GET', key)) } return }
      const m = b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/)
      if (m) { s.end(); res(m[2]) }
    })
    s.on('timeout', () => { s.destroy(); rej(new Error('redis timeout')) })
    s.on('error', rej)
  })
}

const unquote = (s) => String(s || '').trim().replace(/^`|`$/g, '')
const unlit = (s) => String(s || '').trim().replace(/^'/, '').replace(/'$/, '').replace(/''/g, "'")

/** 解析 SELECT 列表（按顶层逗号切分） */
function splitTopLevel(text) {
  const parts = []
  let depth = 0
  let current = ''
  for (const ch of text) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) {
      parts.push(current)
      current = ''
      continue
    }
    current += ch
  }
  if (current.trim()) parts.push(current)
  return parts.map((p) => p.trim()).filter(Boolean)
}

/** 单列表达式 → FieldRule */
function parseField(expr, index) {
  const aliasMatch = expr.match(/\s+AS\s+(`?[\w\u4e00-\u9fa5]+`?)$/i)
  const alias = aliasMatch ? unquote(aliasMatch[1]) : ''
  const body = aliasMatch ? expr.slice(0, aliasMatch.index).trim() : expr.trim()

  // 常量
  if (/^'/.test(body)) {
    return { key: alias || `const_${index}`, enabled: true, sourceName: '', targetName: alias || `const_${index}`, kind: 'const', constValue: unlit(body) }
  }
  // COALESCE(col, 'x')
  const coalesce = body.match(/^COALESCE\(\s*`?([\w\u4e00-\u9fa5]+)`?\s*,\s*'([\s\S]*)'\s*\)$/i)
  if (coalesce) {
    return {
      key: alias || coalesce[1], enabled: true, sourceName: coalesce[1],
      targetName: alias || coalesce[1], kind: 'coalesce', nullDefault: unlit(`'${coalesce[2]}'`),
    }
  }
  // CONCAT(col, '-', col ...)
  const concat = body.match(/^CONCAT\(([\s\S]*)\)$/i)
  if (concat) {
    const args = splitTopLevel(concat[1])
    const cols = []
    let separator = ''
    for (const arg of args) {
      if (/^'/.test(arg)) separator = unlit(arg)
      else cols.push(unquote(arg))
    }
    return {
      key: alias || cols[0] || `concat_${index}`, enabled: true, sourceName: '',
      targetName: alias || `concat_${index}`, kind: 'concat', concatColumns: cols, separator: separator || '-',
    }
  }
  // CASE WHEN col = 'a' THEN 'b' ... ELSE col END
  if (/^CASE\s/i.test(body)) {
    const whenRe = /WHEN\s+`?([\w\u4e00-\u9fa5]+)`?\s*=\s*'([\s\S]*?)'\s+THEN\s+'([\s\S]*?)'/gi
    const rules = []
    let m
    let sourceName = ''
    while ((m = whenRe.exec(body))) {
      sourceName = sourceName || m[1]
      rules.push({ from: unlit(`'${m[2]}'`), to: unlit(`'${m[3]}'`) })
    }
    const elseMatch = body.match(/ELSE\s+'([\s\S]*?)'\s*END/i) || body.match(/ELSE\s+`?([\w\u4e00-\u9fa5]+)`?\s*END/i)
    const mapDefault = elseMatch && /^'/.test(elseMatch[0].replace(/^ELSE\s+/i, '')) ? unlit(elseMatch[1]) : undefined
    return {
      key: alias || sourceName || `map_${index}`, enabled: true, sourceName,
      targetName: alias || sourceName, kind: 'map', mapRules: rules, mapDefault,
    }
  }
  // 裸列
  return {
    key: alias || unquote(body), enabled: true, sourceName: unquote(body),
    targetName: alias || unquote(body), kind: alias && alias !== unquote(body) ? 'rename' : 'plain',
  }
}

/** SQL → processConfig */
function parseSql(sql) {
  const text = String(sql || '').replace(/\r/g, '')
  const targetMode = /CREATE\s+TABLE/i.test(text) ? 'new' : 'existing'
  // 源表必须取 SELECT ... FROM 的那个 FROM（DELETE FROM 也会匹配到 FROM）
  const selectMatch = text.match(/SELECT\s+(?:DISTINCT\s+)?([\s\S]*?)\s+FROM\s+`?([\w.]+)`?/i)
  const listText = selectMatch ? selectMatch[1] : ''
  const sourceTable = selectMatch ? selectMatch[2] : ''
  const targetMatch =
    text.match(/INSERT\s+INTO\s+`?([\w.]+)`?/i) || text.match(/CREATE\s+TABLE\s+`?([\w.]+)`?/i)
  const targetTable = targetMatch ? targetMatch[1] : ''

  const distinct = /SELECT\s+DISTINCT/i.test(text)
  const fields = splitTopLevel(listText).map((expr, i) => parseField(expr, i))

  return { sourceTable, targetMode, targetTable, distinct, fields }
}

/** 用与前端一致的规则重新生成 SQL（用于校验反推是否等价） */
const quote = (v) => `'${String(v ?? '').replace(/'/g, "''")}'`
const col = (n) => `\`${n}\``
function field7Expression(rule) {
  const alias = rule.targetName?.trim()
  if (!alias) return null
  switch (rule.kind) {
    case 'const': return `${quote(rule.constValue ?? '')} AS ${col(alias)}`
    case 'concat': {
      const cols = (rule.concatColumns || []).filter(Boolean)
      if (!cols.length) return `${col(rule.sourceName)} AS ${col(alias)}`
      const sep = quote(rule.separator ?? '-')
      return `CONCAT(${cols.map((c) => col(c)).join(`, ${sep}, `)}) AS ${col(alias)}`
    }
    case 'map': {
      const rules = (rule.mapRules || []).filter((r) => r.from !== '' || r.to !== '')
      if (!rules.length) return `${col(rule.sourceName)} AS ${col(alias)}`
      const whens = rules.map((r) => `WHEN ${col(rule.sourceName)} = ${quote(r.from)} THEN ${quote(r.to)}`).join(' ')
      const fallback = rule.mapDefault ? quote(rule.mapDefault) : col(rule.sourceName)
      return `CASE ${whens} ELSE ${fallback} END AS ${col(alias)}`
    }
    case 'coalesce':
      if (!rule.nullDefault) return `${col(rule.sourceName)} AS ${col(alias)}`
      return `COALESCE(${col(rule.sourceName)}, ${quote(rule.nullDefault)}) AS ${col(alias)}`
    default:
      return rule.sourceName === alias ? col(rule.sourceName) : `${col(rule.sourceName)} AS ${col(alias)}`
  }
}
function buildSql(cfg) {
  const fields = cfg.fields.filter((f) => f.enabled && f.targetName?.trim())
  const exprs = fields.map(field7Expression).filter(Boolean)
  const select = `SELECT ${cfg.distinct ? 'DISTINCT ' : ''}${exprs.join(',\n       ')}\nFROM ${col(cfg.sourceTable)}`
  if (cfg.targetMode === 'new') {
    return `DROP TABLE IF EXISTS ${col(cfg.targetTable)};\nCREATE TABLE ${col(cfg.targetTable)} AS\n${select};\n`
  }
  const columns = fields.map((f) => col(f.targetName.trim())).join(', ')
  return `DELETE FROM ${col(cfg.targetTable)};\nINSERT INTO ${col(cfg.targetTable)} (${columns})\n${select};\n`
}

const normalizeSql = (s) => String(s || '').replace(/\s+/g, ' ').replace(/;\s*/g, '; ').trim()

;(async () => {
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  const code = cap.captchaEnabled ? (await redisGet(`captcha_codes:${cap.uuid}`)).replace(/^"|"$/g, '') : ''
  const lg = await (await fetch(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'qData123', code, uuid: cap.uuid }),
  })).json()
  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN' }
  const graph = (await (await fetch(`${BASE}/dpp/etlTask/updateQuery/${TASK_ID}`, { headers: H })).json()).data || {}
  const node = (graph.taskDefinitionList || [])[0] || {}
  const sql = String(node.taskParams?.sql || '')
  if (!sql) { console.log('任务没有 SQL，无法反推'); process.exit(1) }

  const cfg = parseSql(sql)
  console.log('=== 原 SQL ===')
  console.log(sql)
  console.log('\n=== 反推出的 processConfig ===')
  console.log(JSON.stringify(cfg, null, 2))

  const regenerated = buildSql(cfg)
  console.log('\n=== 用反推配置重新生成的 SQL ===')
  console.log(regenerated)
  const same = normalizeSql(regenerated) === normalizeSql(sql)
  console.log(`\n与原 SQL 是否等价：${same ? '是（逐字符规整后一致）' : '否（需要人工确认）'}`)
  if (!same) {
    console.log('原：      ', normalizeSql(sql).slice(0, 300))
    console.log('重新生成：', normalizeSql(regenerated).slice(0, 300))
  }

  if (!APPLY) {
    console.log('\n（未写库；确认无误后加 APPLY=1 再跑）')
    return
  }

  // 保留 draft_json 里其它字段
  let base = {}
  try { base = JSON.parse(graph.draftJson || '{}') || {} } catch { base = {} }
  const nextDraft = JSON.stringify({ ...base, processConfig: cfg })
  const hex = Buffer.from(nextDraft, 'utf8').toString('hex')
  const sqlFile = `UPDATE qdata.dpp_etl_task
   SET draft_json = CONVERT(UNHEX('${hex}') USING utf8mb4)
 WHERE id = ${TASK_ID};
`
  writeFileSync('scripts/apply-draft-config.sql', sqlFile, 'utf8')
  console.log(`\n已生成 scripts/apply-draft-config.sql（${nextDraft.length} 字符 draft_json）`)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
