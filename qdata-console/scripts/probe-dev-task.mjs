/** 读一个开发任务(type=3)的节点参数结构，用于设计"新建数据开发任务"。 */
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
  console.log('任务:', graph?.name, '| type=', graph?.type, '| actuator=', graph?.actuator, '| crontab=', graph?.crontab)
  const nodes = graph?.taskDefinitionList || []
  console.log('节点数:', nodes.length)
  for (const node of nodes) {
    console.log(`\n--- 节点 ${node.name} componentType=${node.componentType} taskType=${node.taskType} ---`)
    const params = node.taskParams || {}
    for (const [k, v] of Object.entries(params)) {
      if (v && typeof v === 'object') {
        const preview = Array.isArray(v) ? `Array(${v.length})` : JSON.stringify(v)
        console.log(`  ${k}: ${String(preview).slice(0, 200)}`)
      } else {
        console.log(`  ${k}: ${String(v).slice(0, 200)}`)
      }
    }
  }
  console.log('\n=== 关系 ===')
  console.log(JSON.stringify(graph?.taskRelationJson)?.slice(0, 400))
  console.log('\n=== locations ===')
  console.log(JSON.stringify(graph?.locations)?.slice(0, 300))
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
