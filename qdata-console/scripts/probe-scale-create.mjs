/** 确认建表时 decimal 的精度/小数位是否正确（数据保真）。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const DS_ID = 13
const TABLE = `scale_probe_${Date.now().toString().slice(-6)}`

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
  const H = {
    Authorization: `Bearer ${lg.token}`,
    'accept-language': 'zh_CN',
    'Content-Type': 'application/json',
  }
  const call = async (path, init = {}) => {
    const r = await fetch(BASE + path, { headers: H, ...init })
    const t = await r.text()
    try { return JSON.parse(t) } catch { return { __raw: t.slice(0, 200) } }
  }
  const dsList = (await call('/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=141883958809440')).data?.rows || []
  const ds = dsList.find((d) => d.id === DS_ID)
  const cfg = JSON.parse(ds.datasourceConfig || '{}')
  const created = await call('/da/dataSource/createTable', {
    method: 'POST',
    body: JSON.stringify({
      datasourceType: ds.datasourceType,
      datasourceConfig: ds.datasourceConfig,
      ip: ds.ip,
      port: ds.port,
      dbname: cfg.dbname,
      tableName: TABLE,
      tableComment: '小数位探测',
      columnsList: [
        { colName: 'temp', dataType: 'decimal', dataLength: '8', dataScale: '2', nullable: true, colKey: false, colPosition: 1 },
        { colName: 'lon', dataType: 'decimal', dataLength: '10', dataScale: '6', nullable: true, colKey: false, colPosition: 2 },
      ],
    }),
  })
  console.log(`建表: code=${created.code} msg=${created.msg || created.data}`)
  const cols = (await call('/da/dataSource/columnsList', {
    method: 'POST',
    body: JSON.stringify({ id: DS_ID, type: ds.datasourceType, tableName: TABLE }),
  })).data || []
  for (const c of cols) console.log(`  ${c.engName} -> ${c.columnType}(${c.columnLength ?? ''}${c.columnScale != null ? ',' + c.columnScale : ''})`)
  console.log(`TABLE=${TABLE}`)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
