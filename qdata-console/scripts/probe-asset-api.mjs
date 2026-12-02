/** 探测数据资产相关接口的真实返回结构（用于新前端选型与字段映射）。 */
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
  const get = async (path) => {
    const r = await fetch(BASE + path, { headers: H })
    const t = await r.text()
    try { return JSON.parse(t) } catch { return { __raw: t.slice(0, 200) } }
  }

  const list = await get(`/da/asset/list?pageNum=1&pageSize=5&projectCode=${PROJECT_CODE}`)
  console.log('=== /da/asset/list 外形 ===')
  console.log('code=', list.code, ' keys=', Object.keys(list.data || {}), ' rows=', (list.data?.rows || []).length, ' total=', list.data?.total)
  const row = (list.data?.rows || [])[0]
  if (row) {
    console.log('=== 单行字段 ===')
    console.log(Object.keys(row).join(', '))
    console.log('样例:', JSON.stringify(row).slice(0, 700))
  }

  const tree = await get('/da/asset/getTreeData')
  console.log('\n=== 资产树 getTreeData ===')
  console.log('code=', tree.code, ' 节点数=', Array.isArray(tree.data) ? tree.data.length : typeof tree.data)
  console.log(JSON.stringify(tree.data).slice(0, 300))

  if (row?.id) {
    const detail = await get(`/da/asset/${row.id}`)
    console.log('\n=== 资产详情 ===')
    console.log('code=', detail.code, ' 字段=', Object.keys(detail.data || {}).join(', '))
    const lineage = await get(`/da/asset/dataLineage/${row.id}`)
    console.log('\n=== 血缘 dataLineage ===')
    console.log('code=', lineage.code, ' keys=', Object.keys(lineage.data || {}), ' 内容=', JSON.stringify(lineage.data).slice(0, 300))
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
