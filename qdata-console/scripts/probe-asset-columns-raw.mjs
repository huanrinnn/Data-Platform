/** 打印资产字段与样例数据的真实返回（用于对齐前端字段映射）。 */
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

  // 字段
  const colRes = await fetch(`${BASE}/da/assetColumn/getColumnByAssetId?assetId=34`, { headers: H }).then((r) => r.json())
  console.log('=== 字段接口 ===')
  console.log('code=', colRes.code, ' data 类型=', Array.isArray(colRes.data) ? 'array' : typeof colRes.data)
  const firstCol = Array.isArray(colRes.data) ? colRes.data[0] : null
  if (firstCol) {
    console.log('字段 keys:', Object.keys(firstCol).join(', '))
    console.log('首条:', JSON.stringify(firstCol).slice(0, 400))
  } else {
    console.log('原始 data:', JSON.stringify(colRes.data).slice(0, 400))
  }

  // 样例数据
  const prev = await fetch(`${BASE}/da/asset/preview`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ id: 34, pageNum: '1', pageSize: '5' }),
  }).then((r) => r.json())
  console.log('\n=== 样例数据接口 ===')
  console.log('code=', prev.code, ' data keys=', Object.keys(prev.data || {}).join(','))
  console.log('columns 类型=', Array.isArray(prev.data?.columns) ? 'array' : typeof prev.data?.columns)
  console.log('columns 首元素:', JSON.stringify((prev.data?.columns || [])[0]))
  console.log('tableData 长度=', (prev.data?.tableData || []).length)
  console.log('tableData 首行:', JSON.stringify((prev.data?.tableData || [])[0]).slice(0, 400))
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
