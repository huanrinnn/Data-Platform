/** 看 columnsList 返回的 nullableFlag 语义（确认能否做"必填列"预检）。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const DS_ID = Number(process.env.DS_ID || 12)
const TABLE = process.env.TABLE || 'ods_app_customers'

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
    try { return JSON.parse(t) } catch { return { __raw: t.slice(0, 200) } }
  }
  const dsList = (await call('/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=141883958809440')).data?.rows || []
  const ds = dsList.find((d) => d.id === DS_ID)
  const cols = (await call('/da/dataSource/columnsList', {
    method: 'POST',
    body: JSON.stringify({ id: DS_ID, type: ds.datasourceType, tableName: TABLE }),
  })).data || []
  console.log(`数据源 ${DS_ID} 表 ${TABLE} 共 ${cols.length} 列`)
  for (const c of cols) {
    console.log(`  ${String(c.engName).padEnd(16)} nullableFlag=${String(c.nullableFlag)} pkFlag=${String(c.pkFlag)} type=${c.columnType}`)
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
