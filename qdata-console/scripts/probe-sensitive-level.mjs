/** 敏感等级列表实测（确认页面字段映射正确）。 */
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

;(async () => {
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  const code = cap.captchaEnabled ? (await redisGet(`captcha_codes:${cap.uuid}`)).replace(/^"|"$/g, '') : ''
  const lg = await (await fetch(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'qData123', code, uuid: cap.uuid }),
  })).json()
  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN', 'Content-Type': 'application/json' }

  const r = await fetch(`${BASE}/da/sensitiveLevel/list?pageNum=1&pageSize=10`, { headers: H })
  const j = await r.json()
  const rows = j.data?.rows || []
  console.log(`敏感等级 list：code=${j.code} total=${j.data?.total} rows=${rows.length}`)
  if (rows[0]) console.log('字段:', Object.keys(rows[0]).join(', '))
  if (rows[0]) console.log('样例:', JSON.stringify(rows[0]).slice(0, 260))

  // 数据查询接口的入参是否可直传明文 SQL
  const q = await fetch(
    `${BASE}/da/dataSource/executeSqlQuery?datasourceId=13&sqlText=${encodeURIComponent('select 1 as ok')}&pageNum=1&pageSize=5`,
    { headers: H },
  )
  const qj = await q.json().catch(() => ({}))
  const qData = String(JSON.stringify(qj.data)).slice(0, 160)
  console.log(`\n数据查询 executeSqlQuery：code=${qj.code} msg=${JSON.stringify(qj.msg)} data=${qData}`)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
