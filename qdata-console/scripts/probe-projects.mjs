/** 列出项目，并检查每个项目在研发侧（dpp）能看到多少数据源。 */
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
  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN' }

  const pj = await (await fetch(`${BASE}/att/project/list?pageNum=1&pageSize=50`, { headers: H })).json()
  const rows = pj.data?.rows || []
  console.log(`项目共 ${rows.length} 个\n`)

  for (const p of rows) {
    const url = `${BASE}/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=${encodeURIComponent(p.code || '')}`
    const r = await (await fetch(url, { headers: H })).json()
    const n = r.data?.rows ? r.data.rows.length : 0
    console.log(`id=${p.id}  code=${p.code}  name=${p.name}  valid=${p.validFlag}  → dpp 数据源 ${n} 个`)
  }

  // 任务里出现的 projectCode 是否在项目列表里
  const task = await (await fetch(`${BASE}/dpp/etlTask/list?pageNum=1&pageSize=1`, { headers: H })).json()
  const t = task.data?.rows?.[0]
  if (t) {
    const inList = rows.some((p) => p.code === t.projectCode)
    console.log(`\n任务侧 projectId=${t.projectId} projectCode=${t.projectCode} 是否在项目列表中: ${inList}`)
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
