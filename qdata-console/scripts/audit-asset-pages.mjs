/** 收尾核查：各页面接口的真实字段与数据量（确保页面不会整列显示 —）。 */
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
  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN', 'Content-Type': 'application/json' }

  const probe = async (label, path) => {
    const r = await fetch(BASE + path, { headers: H })
    const j = await r.json().catch(() => ({}))
    const rows = j.data?.rows || []
    console.log(`\n[${label}] code=${j.code} total=${j.data?.total ?? '-'} rows=${rows.length}`)
    if (rows[0]) {
      console.log('  keys:', Object.keys(rows[0]).join(', '))
      console.log('  first:', JSON.stringify(rows[0]).slice(0, 320))
    }
  }

  await probe('质量任务', `/dpp/qualityTask/list?pageNum=1&pageSize=3&projectCode=${PROJECT_CODE}`)
  await probe('质量日志', '/dpp/qualityLog/list?pageNum=1&pageSize=3')
  await probe('资产申请', '/da/assetOperateApply/list?pageNum=1&pageSize=3')
  await probe('敏感等级', '/da/sensitiveLevel/list?pageNum=1&pageSize=3')
  await probe('资产列表', `/da/asset/list?pageNum=1&pageSize=2&projectCode=${PROJECT_CODE}`)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
