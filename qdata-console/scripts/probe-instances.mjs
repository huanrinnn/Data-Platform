/** 1) 失败实例的节点列表 2) 任务 70 的编排回读 3) 找出孤儿实例（任务已删但实例还在） */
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
  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN' }
  const get = async (p) => (await fetch(BASE + p, { headers: H })).json()

  // 1) 所有实例
  const list = await get('/dpp/etlTaskInstance/list?pageNum=1&pageSize=50&projectCode=141883958809440')
  const rows = list.data?.rows || []
  console.log('=== 实例列表 ===')
  for (const r of rows) console.log(`  id=${r.id} task_id=${r.taskId} ${r.name} status=${r.status}`)

  // 2) 任务列表（判断哪些实例是孤儿）
  const tasks = await get('/dpp/etlTask/getDppEtlTaskPage?pageNum=1&pageSize=100&type=1&projectCode=141883958809440')
  const taskIds = new Set((tasks.data?.rows || []).map((t) => String(t.id)))
  const orphans = rows.filter((r) => !taskIds.has(String(r.taskId)))
  console.log(`\n孤儿实例（任务已不存在）${orphans.length} 条:`, orphans.map((o) => `${o.id}@task${o.taskId}(status=${o.status})`).join(', ') || '无')

  // 3) 失败实例的节点列表
  const failed = rows.find((r) => String(r.status) === '6')
  if (failed) {
    const log = await get(`/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${failed.id}`)
    const nodes = log.data?.nodeInstanceList || []
    console.log(`\n=== 失败实例 ${failed.id} ===`)
    console.log('节点数=', nodes.length, nodes.map((n) => `${n.name}(status=${n.status})`).join(', '))
    console.log('日志尾部:', String(log.data?.log || '').slice(-300).replace(/\n/g, ' '))
  }

  // 4) 任务 70 的编排回读（详情里的节点区依赖它）
  const graph = await get('/dpp/etlTask/updateQuery/70')
  const nodes = graph.data?.taskDefinitionList || []
  console.log(`\n=== 任务 70 updateQuery ===`)
  console.log('code=', graph.code, '节点数=', nodes.length, nodes.map((n) => `componentType=${n.componentType}`).join(', '))
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
