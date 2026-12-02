/** 定位质量任务列表 total=1 的原因：分别试不同参数。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const P = '141883958809440'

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

  const cases = [
    ['无任何参数', '/dpp/qualityTask/list?pageNum=1&pageSize=50'],
    ['仅分页', '/dpp/qualityTask/list?pageNum=1&pageSize=50&pageNum=1'],
    ['带 projectCode', `/dpp/qualityTask/list?pageNum=1&pageSize=50&projectCode=${P}`],
    ['带 status=1', '/dpp/qualityTask/list?pageNum=1&pageSize=50&status=1'],
    ['带 status=0', '/dpp/qualityTask/list?pageNum=1&pageSize=50&status=0'],
    ['带 status=-1', '/dpp/qualityTask/list?pageNum=1&pageSize=50&status=-1'],
    ['带 assetFlag=1', '/dpp/qualityTask/list?pageNum=1&pageSize=50&assetFlag=1'],
    ['带 taskName 模糊', '/dpp/qualityTask/list?pageNum=1&pageSize=50&taskName=ODS'],
  ]
  for (const [label, path] of cases) {
    const j = await fetch(BASE + path, { headers: H }).then((r) => r.json()).catch(() => ({}))
    const rows = j.data?.rows || []
    console.log(`${String(j.data?.total ?? '-').padStart(3)} 条  ${label}  code=${j.code}`)
    if (rows.length && label === '无任何参数') {
      console.log('   前几条:', rows.map((r) => `${r.id}:${r.status}:${r.taskName}`.slice(0, 40)).join(' | '))
    }
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
