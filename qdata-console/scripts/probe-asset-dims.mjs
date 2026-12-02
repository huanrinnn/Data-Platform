/** 探分层/业务分类/数据域/主题域 的可选值接口。 */
const BASE = 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'

async function redisGet(key) {
  const net = await import('node:net')
  const cmd = (...p) => `*${p.length}\r\n` + p.map((x) => `$${Buffer.byteLength(x)}\r\n${x}\r\n`).join('')
  return new Promise((res, rej) => {
    const s = net.connect(16379, '127.0.0.1')
    let b = ''
    let a = false
    s.setTimeout(6000)
    s.on('connect', () => s.write(cmd('AUTH', PW)))
    s.on('data', (c) => {
      b += c.toString()
      if (!a) { if (b.includes('+OK')) { a = true; b = ''; s.write(cmd('GET', key)) } return }
      const m = b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/)
      if (m) { s.end(); res(m[2]) }
    })
    s.on('timeout', () => { s.destroy(); rej(new Error('timeout')) })
    s.on('error', rej)
  })
}

;(async () => {
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  const code = cap.captchaEnabled ? (await redisGet(`captcha_codes:${cap.uuid}`)).replace(/^"|"$/g, '') : ''
  const lg = await (await fetch(`${BASE}/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'qData123', code, uuid: cap.uuid }),
  })).json()
  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN' }

  const paths = [
    '/da/dataLayer/list', '/da/dataLayer/listAll',
    '/da/businessCategory/list', '/da/dataDomain/list', '/da/themeDomain/list',
    '/att/dataLayer/list', '/att/businessCategory/list', '/att/dataDomain/list', '/att/themeDomain/list',
    '/da/asset/getTreeData',
  ]
  for (const p of paths) {
    const r = await fetch(BASE + p, { headers: H })
    let body = {}
    try { body = await r.json() } catch { /* ignore */ }
    const rows = body.data?.rows || body.data || body.rows
    const count = Array.isArray(rows) ? rows.length : body.data?.total ?? '-'
    console.log(`${String(body.code ?? r.status).padEnd(4)} ${p.padEnd(32)} 条数=${count}`)
    if (Array.isArray(rows) && rows[0] && !p.includes('TreeData')) {
      console.log('     字段:', Object.keys(rows[0]).slice(0, 10).join(','))
    }
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
