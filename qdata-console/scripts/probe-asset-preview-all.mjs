/** 逐个资产测 /da/asset/preview，找出失败的资产与真实原因。 */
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

  const list = await fetch(`${BASE}/da/asset/list?pageNum=1&pageSize=50&projectCode=${PROJECT_CODE}`, { headers: H }).then((r) => r.json())
  const assets = list.data?.rows || []
  console.log(`共 ${assets.length} 个资产，逐个试 preview\n`)

  let ok = 0
  let fail = 0
  for (const a of assets) {
    const r = await fetch(`${BASE}/da/asset/preview`, {
      method: 'POST',
      headers: H,
      body: JSON.stringify({ id: a.id, pageNum: '1', pageSize: '5' }),
    })
    const j = await r.json().catch(() => ({}))
    const dataOk = j.code === 200 && Array.isArray(j.data?.tableData)
    if (dataOk) {
      ok++
      console.log(`OK   ${a.id} ${a.name} / ${a.tableName} → rows=${j.data.tableData.length} cols=${(j.data.columns || []).length}`)
    } else {
      fail++
      console.log(`FAIL ${a.id} ${a.name} / ${a.tableName} → code=${j.code} msg=${JSON.stringify(j.msg)}`)
    }
  }
  console.log(`\n成功 ${ok} / 失败 ${fail}`)

  // 失败资产再看它的字段同步情况
  const first = assets[0]
  if (first) {
    const cols = await fetch(`${BASE}/da/assetColumn/getColumnByAssetId?assetId=${first.id}`, { headers: H }).then((r) => r.json())
    console.log(`\n资产 ${first.id} 字段数：${(cols.data || []).length}`)
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
