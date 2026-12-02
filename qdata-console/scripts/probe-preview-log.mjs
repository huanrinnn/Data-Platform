/** 验证样例数据预览与操作日志的正确入参。 */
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
  const post = async (label, path, body) => {
    const r = await fetch(BASE + path, { method: 'POST', headers: H, body: JSON.stringify(body) })
    const t = await r.text()
    let p = null
    try { p = JSON.parse(t) } catch { /* raw */ }
    const d = p?.data
    let shape = Array.isArray(d) ? `array(${d.length})` : d && typeof d === 'object' ? `keys=${Object.keys(d).join(',')}` : String(d).slice(0, 60)
    console.log(`${p?.code === 200 ? 'OK  ' : 'FAIL'} ${label.padEnd(22)} code=${p?.code} msg=${JSON.stringify(p?.msg)} ${shape}`)
    return p
  }

  const list = await fetch(`${BASE}/da/asset/list?pageNum=1&pageSize=3&projectCode=${PROJECT_CODE}`, { headers: H }).then((r) => r.json())
  const asset = (list.data?.rows || [])[0]
  console.log(`资产 id=${asset?.id} ${asset?.name} / ${asset?.tableName}\n`)

  await post('preview(带分页)', '/da/asset/preview', { id: asset?.id, pageNum: '1', pageSize: '5' })
  await post('preview(分页数字)', '/da/asset/preview', { id: asset?.id, pageNum: 1, pageSize: 5 })

  const logList = await fetch(`${BASE}/da/assetOperateLog/list?pageNum=1&pageSize=3&assetId=${asset?.id}`, { headers: H }).then((r) => r.json())
  console.log(`\n操作日志(按 assetId)：code=${logList.code} rows=${(logList.data?.rows || []).length} total=${logList.data?.total}`)
  const logRow = (logList.data?.rows || [])[0]
  if (logRow) console.log('  字段:', Object.keys(logRow).join(', '))

  const apply = await fetch(`${BASE}/da/assetOperateApply/list?pageNum=1&pageSize=3`, { headers: H }).then((r) => r.json())
  console.log(`\n资产申请：code=${apply.code} rows=${(apply.data?.rows || []).length} total=${apply.data?.total}`)
  const applyRow = (apply.data?.rows || [])[0]
  if (applyRow) console.log('  字段:', Object.keys(applyRow).join(', '))
  else console.log('  （暂无申请记录，页面会显示空态）')
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
