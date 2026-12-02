/**
 * 验证「给已有表补列」接口：POST /da/dataSource/alterTable
 * 1) 建一张只含 id 的表 → 2) 补两列（期望新增 2）→ 3) 再补一次（期望 0，已存在自动跳过）→ 4) 读回列结构
 *
 * 需要后端包含该接口（重新打包后运行）。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT_CODE = '141883958809440'
const DS_ID = 13
const TABLE = process.env.TABLE || `alter_probe_${Date.now().toString().slice(-6)}`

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

;(async () => {
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  const code = cap.captchaEnabled ? (await redisGet(`captcha_codes:${cap.uuid}`)).replace(/^"|"$/g, '') : ''
  const lg = await (await fetch(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'qData123', code, uuid: cap.uuid }),
  })).json()
  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN', 'Content-Type': 'application/json' }
  const call = async (path, init = {}) => {
    const r = await fetch(BASE + path, { headers: H, ...init })
    const t = await r.text()
    try { return { status: r.status, json: JSON.parse(t) } } catch { return { status: r.status, json: { __raw: t.slice(0, 200) } } }
  }

  let fails = 0
  const check = (label, ok, detail = '') => {
    if (!ok) fails++
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`)
  }

  const dsList = (await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=${PROJECT_CODE}`)).json.data?.rows || []
  const ds = dsList.find((d) => d.id === DS_ID)
  if (!ds) {
    console.log('数据源 13 不存在，退出')
    process.exit(1)
  }
  const base = {
    datasourceType: ds.datasourceType,
    datasourceConfig: ds.datasourceConfig,
    ip: ds.ip,
    port: ds.port,
    dbname: JSON.parse(ds.datasourceConfig).dbname,
    tableName: TABLE,
  }

  // 1) 建只有 id 的表
  const created = await call('/da/dataSource/createTable', {
    method: 'POST',
    body: JSON.stringify({ ...base, tableComment: '补列验证', columnsList: [{ colName: 'id', dataType: 'bigint', dataLength: '20', colKey: true, nullable: false }] }),
  })
  check('建探测表', created.json.code === 200, `code=${created.json.code} msg=${created.json.msg || ''}`)

  // 2) 补两列
  const columnsList = [
    { colName: 'etl_source', dataType: 'varchar', dataLength: '32', nullable: true },
    { colName: 'amount', dataType: 'decimal', dataLength: '18', dataScale: '2', nullable: true },
  ]
  const first = await call('/da/dataSource/alterTable', { method: 'POST', body: JSON.stringify({ ...base, columnsList }) })
  check('第一次补列：新增 2 列', first.json.code === 200 && Number(first.json.data) === 2, `data=${first.json.data} msg=${first.json.msg || ''}`)

  // 3) 再补一次，应跳过
  const second = await call('/da/dataSource/alterTable', { method: 'POST', body: JSON.stringify({ ...base, columnsList }) })
  check('第二次补列：新增 0 列（已存在跳过）', second.json.code === 200 && Number(second.json.data) === 0, `data=${second.json.data}`)

  // 4) 读回结构
  const cols = (await call('/da/dataSource/columnsList', {
    method: 'POST',
    body: JSON.stringify({ id: DS_ID, type: ds.datasourceType, tableName: TABLE }),
  })).json.data || []
  const names = cols.map((c) => String(c.engName).toLowerCase())
  check('表里已有 id / etl_source / amount', ['id', 'etl_source', 'amount'].every((n) => names.includes(n)), names.join(','))

  console.log(`\nTABLE=${TABLE}（验证后可删除）`)
  console.log(`=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
