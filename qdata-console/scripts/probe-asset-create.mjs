/** 弄清"从平台库选表建资产"的最小可用入参。 */
const BASE = 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'

async function redisGet(key) {
  const net = await import('node:net')
  const cmd = (...p) => `*${p.length}\r\n` + p.map((x) => `$${Buffer.byteLength(x)}\r\n${x}\r\n`).join('')
  return new Promise((res, rej) => {
    const s = net.connect(16379, '127.0.0.1')
    let b = ''
    let a = false
    s.setTimeout(6000)
    s.on('connect', () => s.write(cmd('AUTH', PW)))
    s.on('data', (c) => {
      b += c.toString()
      if (!a) { if (b.includes('+OK')) { a = true; b = ''; s.write(cmd('GET', key)) } return }
      const m = b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/)
      if (m) { s.end(); res(m[2]) }
    })
    s.on('timeout', () => { s.destroy(); rej(new Error('timeout')) })
    s.on('error', rej)
  })
}

;(async () => {
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  const code = cap.captchaEnabled ? (await redisGet(`captcha_codes:${cap.uuid}`)).replace(/^"|"$/g, '') : ''
  const lg = await (await fetch(`${BASE}/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'qData123', code, uuid: cap.uuid }),
  })).json()
  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN', 'Content-Type': 'application/json' }
  const get = (p) => fetch(BASE + p, { headers: H }).then((r) => r.json())

  const ds = await get('/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=141883958809440')
  const target = (ds.data?.rows || []).find((d) => d.id === 13)
  console.log('数据源 13:', target?.datasourceName, target?.datasourceType)

  const tables = await get('/da/asset/getTablesByDataSourceId?datasourceId=13&pageNum=1&pageSize=20')
  console.log('平台库表列表: code=' + tables.code + ' 条数=' + ((tables.data?.rows || tables.rows || []).length))
  console.log('  前几项:', JSON.stringify((tables.data?.rows || tables.rows || []).slice(0, 3)).slice(0, 200))

  // 试建一个资产（最小字段）
  const payload = {
    name: 'probe_asset_' + Date.now().toString().slice(-5),
    type: '1',
    tableType: '1',
    datasourceId: '13',
    tableName: 'ods_app_device_events',
    tableComment: '探针资产',
    source: '3',
    status: '0',
    dataCount: 0,
    fieldCount: 0,
    catCode: '',
  }
  const created = await fetch(BASE + '/da/asset', { method: 'POST', headers: H, body: JSON.stringify(payload) })
    .then((r) => r.json()).catch((e) => ({ error: String(e) }))
  console.log('\n创建资产: code=' + created.code + ' msg=' + JSON.stringify(created.msg) + ' id=' + JSON.stringify(created.data))
  if (created.code === 200 && created.data) {
    const del = await fetch(BASE + '/da/asset/' + created.data, { method: 'DELETE', headers: H }).then((r) => r.json())
    console.log('清理: code=' + del.code + ' msg=' + JSON.stringify(del.msg))
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
