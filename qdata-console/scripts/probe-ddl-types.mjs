/** 检查自动建表的类型映射与字符集（DM/Oracle 风格类型能否建成 MySQL 表）。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT_CODE = '141883958809440'
const DS_ID = 13
const TABLE = `ddl_probe_${Date.now().toString().slice(-6)}`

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

  const dsList = (await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=${PROJECT_CODE}`)).json.data?.rows || []
  const ds = dsList.find((d) => d.id === DS_ID)
  const cfg = JSON.parse(ds.datasourceConfig || '{}')
  const base = {
    datasourceType: ds.datasourceType,
    datasourceConfig: ds.datasourceConfig,
    ip: ds.ip,
    port: ds.port,
    dbname: cfg.dbname,
    tableName: TABLE,
    tableComment: '类型/字符集探测',
  }

  // 故意用 DM/Oracle 风格 + 常见类型
  const columnsList = [
    { colName: 'c_varchar2', dataType: 'varchar2', dataLength: '32', nullable: true, colKey: false, colPosition: 1 },
    { colName: 'c_clob', dataType: 'clob', nullable: true, colKey: false, colPosition: 2 },
    { colName: 'c_number', dataType: 'number', dataLength: '18', dataScale: '2', nullable: true, colKey: false, colPosition: 3 },
    { colName: 'c_datetime', dataType: 'datetime', nullable: true, colKey: false, colPosition: 4 },
    { colName: 'c_text_emoji', dataType: 'varchar', dataLength: '64', nullable: true, colKey: false, colPosition: 5 },
  ]
  const created = await call('/da/dataSource/createTable', { method: 'POST', body: JSON.stringify({ ...base, columnsList }) })
  console.log(`建表结果: code=${created.json.code} msg=${created.json.msg || created.json.data}`)

  console.log(`TABLE=${TABLE}`)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
