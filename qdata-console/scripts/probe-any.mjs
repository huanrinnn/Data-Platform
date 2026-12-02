/** 任意接口形状探测器：node probe-any.mjs <path> [path...] */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'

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

const shape = (o) =>
  o === null || o === undefined
    ? String(o)
    : Array.isArray(o)
      ? `Array(${o.length})`
      : typeof o === 'object'
        ? Object.keys(o).join(',')
        : typeof o

;(async () => {
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  const code = cap.captchaEnabled ? (await redisGet(`captcha_codes:${cap.uuid}`)).replace(/^"|"$/g, '') : ''
  const lg = await (await fetch(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'qData123', code, uuid: cap.uuid }),
  })).json()
  if (!lg.token) throw new Error('login failed: ' + lg.msg)

  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN' }
  for (const path of process.argv.slice(2)) {
    const r = await fetch(BASE + path, { headers: H })
    const j = await r.json()
    console.log(`\n${path} -> HTTP ${r.status} code=${j.code} msg=${j.msg} 顶层=${shape(j)}`)
    const rows = j.rows ?? (Array.isArray(j.data) ? j.data : j.data?.rows ?? null)
    if (Array.isArray(rows)) {
      console.log(`  rows/data = ${rows.length} 条${j.total !== undefined ? `，total=${j.total}` : j.data?.total !== undefined ? `，total=${j.data.total}` : ''}`)
      if (rows[0]) {
        console.log(`  行字段: ${Object.keys(rows[0]).join(',')}`)
        console.log(`  首行: ${JSON.stringify(rows[0]).slice(0, 600)}`)
      }
    } else if (j.data && typeof j.data === 'object') {
      console.log(`  data 字段: ${Object.keys(j.data).join(',')}`)
      console.log(`  内容: ${JSON.stringify(j.data).slice(0, 300)}`)
    }
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
