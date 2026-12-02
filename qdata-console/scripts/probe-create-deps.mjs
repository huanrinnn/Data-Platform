/** 逐个探测"新建任务"页面会调用的接口，找出返回 500 且没有 msg 的那个。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT_CODE = '141883958809440'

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

  const cases = [
    ['数据同步列表', 'GET', `/dpp/etlTask/getDppEtlTaskPage?pageNum=1&pageSize=20&type=1&projectCode=${PROJECT_CODE}`],
    ['数据开发列表', 'GET', `/dpp/etlTask/getDppEtlTaskPage?pageNum=1&pageSize=20&type=3&projectCode=${PROJECT_CODE}`],
    ['数据加工列表', 'GET', `/dpp/etlTask/getDppEtlTaskPage?pageNum=1&pageSize=20&type=3&catCode=A02&projectCode=${PROJECT_CODE}`],
    ['数据源列表', 'GET', `/da/dataSource/dpp/list?pageNum=1&pageSize=100&projectCode=${PROJECT_CODE}`],
    ['同步类目', 'GET', '/att/taskCat/list'],
    ['开发类目', 'GET', '/att/dataDevCat/list'],
    ['用户列表', 'GET', '/system/user/list?pageNum=1&pageSize=200&status=0'],
    ['节点唯一键', 'GET', `/dpp/etlTask/getNodeUniqueKey?projectCode=${PROJECT_CODE}`],
    ['实例列表', 'GET', '/dpp/etlTaskInstance/list?pageNum=1&pageSize=10'],
  ]

  for (const [label, method, path] of cases) {
    const r = await fetch(BASE + path, { method, headers: H })
    const t = await r.text()
    let parsed = null
    try { parsed = JSON.parse(t) } catch { /* raw */ }
    const codeValue = parsed?.code
    const ok = r.status >= 200 && r.status < 300 && (codeValue === 200 || codeValue === undefined)
    const detail = ok ? '' : ` ← msg=${JSON.stringify(parsed?.msg)} raw=${t.slice(0, 200)}`
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${label.padEnd(12)} HTTP ${r.status} code=${codeValue}${detail}`)
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
