/** 确认开发任务的详情数据里能拿到 SQL（前端详情区块依赖它）。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const TASK_ID = process.env.TASK_ID || '36'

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
  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN' }

  const graph = (await (await fetch(`${BASE}/dpp/etlTask/updateQuery/${TASK_ID}`, { headers: H })).json()).data
  const nodes = graph?.taskDefinitionList || []
  console.log(`任务 ${TASK_ID}「${graph?.name}」type=${graph?.type} 节点数=${nodes.length}`)
  for (const node of nodes) {
    const p = node.taskParams || {}
    const sql = String(p.sql || '')
    const statements = sql ? sql.split(';').map((x) => x.trim()).filter(Boolean).length : 0
    console.log(`  节点 ${node.name} taskType=${node.taskType} 组件=${p.componentType}`)
    console.log(`    SQL 长度=${sql.length} 语句数=${statements} 数据源=${p.datasourceId} (${p.datasources?.dbname || '—'})`)
    if (sql) console.log(`    SQL 前 120 字: ${sql.slice(0, 120).replace(/\n/g, ' ')}`)
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
