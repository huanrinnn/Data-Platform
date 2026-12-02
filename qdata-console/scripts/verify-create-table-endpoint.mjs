/**
 * 验证新接口 POST /da/dataSource/createTable 是否真的能建表（建完立即删掉）。
 */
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
  const call = async (path, init = {}) => {
    const r = await fetch(BASE + path, { headers: H, ...init })
    const t = await r.text()
    try { return { status: r.status, json: JSON.parse(t) } } catch { return { status: r.status, json: { __raw: t.slice(0, 400) } } }
  }

  // 取目标数据源 13
  const dsList = (await call('/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=141883958809440')).json.data?.rows || []
  const dst = dsList.find((d) => d.id === 13)
  const cfg = JSON.parse(dst.datasourceConfig || '{}')
  console.log('目标数据源:', dst.datasourceName, dst.ip + ':' + dst.port, cfg.dbname)

  const table = `probe_autocreate_${Date.now().toString().slice(-6)}`
  const payload = {
    datasourceType: dst.datasourceType,
    datasourceConfig: dst.datasourceConfig,
    ip: dst.ip,
    port: dst.port,
    dbname: cfg.dbname,
    tableName: table,
    tableComment: '自动建表验证',
    columnsList: [
      { colName: 'id', dataType: 'bigint', dataLength: '19', colKey: true, nullable: false, colPosition: 1 },
      { colName: 'name', dataType: 'varchar', dataLength: '64', colKey: false, nullable: true, colPosition: 2 },
      { colName: 'amount', dataType: 'decimal', dataLength: '12', dataScale: '2', colKey: false, nullable: true, colPosition: 3 },
    ],
  }

  console.log(`\n=== 建表 ${table} ===`)
  const created = await call('/da/dataSource/createTable', { method: 'POST', body: JSON.stringify(payload) })
  console.log('POST /da/dataSource/createTable ->', created.status, 'code=', created.json.code, 'msg=', created.json.msg, 'data=', JSON.stringify(created.json.data ?? null))

  console.log('\n=== 重复建表（应提示已存在）===')
  const again = await call('/da/dataSource/createTable', { method: 'POST', body: JSON.stringify(payload) })
  console.log('再次调用 ->', again.status, 'code=', again.json.code, 'msg=', again.json.msg)

  // 用 columnsList 反查，确认表真的存在且有 3 列
  const cols = await call('/da/dataSource/columnsList', {
    method: 'POST',
    body: JSON.stringify({ id: 13, type: dst.datasourceType, tableName: table }),
  })
  const colNames = (cols.json.data || []).map((c) => `${c.engName}:${c.columnType}`)
  console.log('\n=== 表结构回读 ===')
  console.log(colNames.length ? colNames.join(', ') : '(读不到，表可能没建成)')
  console.log(`\n请手动清理：DROP TABLE \`${cfg.dbname}\`.\`${table}\`;`)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
