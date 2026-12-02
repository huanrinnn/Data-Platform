/** 探测选择数据源后要调的表/列接口，找出 500。 */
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
  const H = {
    Authorization: `Bearer ${lg.token}`,
    'accept-language': 'zh_CN',
    'Content-Type': 'application/json',
  }
  const probe = async (label, path, init = {}) => {
    const r = await fetch(BASE + path, { headers: H, ...init })
    const t = await r.text()
    let parsed = null
    try { parsed = JSON.parse(t) } catch { /* raw */ }
    const cv = parsed?.code
    const ok = r.status >= 200 && r.status < 300 && (cv === 200 || cv === undefined)
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${label.padEnd(26)} HTTP ${r.status} code=${cv}${ok ? '' : ' msg=' + JSON.stringify(parsed?.msg) + ' raw=' + t.slice(0, 160)}`)
    return parsed
  }

  for (const dsId of [12, 13]) {
    await probe(`表列表 ds=${dsId}`, `/da/dataSource/tableList/${dsId}`)
    await probe(`列列表 ds=${dsId}`, '/da/dataSource/columnsList', {
      method: 'POST',
      body: JSON.stringify({ id: dsId, type: 'MySql', tableName: 'app_customers' }),
    })
  }
  // 建表语句预览相关（前端本地生成，不调接口）；DDL 执行接口
  await probe('建表接口连通 /createTable（空表名应报业务错）', '/da/dataSource/createTable', {
    method: 'POST',
    body: JSON.stringify({ datasourceType: 'MySql', tableName: '', columnsList: [] }),
  })
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
