/** 诊断某个加工任务的失败原因：打印任务 SQL、实例状态、节点实例日志。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const TASK_ID = process.env.TASK_ID || '84'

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
    try { return { status: r.status, json: JSON.parse(t) } } catch { return { status: r.status, json: { __raw: t.slice(0, 300) } } }
  }

  const task = (await call(`/dpp/etlTask/${TASK_ID}`)).json.data || {}
  console.log(`任务 ${TASK_ID}「${task.name}」type=${task.type} status=${task.status} scheduler=${task.scheduler} actuator=${task.actuator}`)

  const graph = (await call(`/dpp/etlTask/updateQuery/${TASK_ID}`)).json.data || {}
  const nodes = graph.taskDefinitionList || []
  console.log(`节点数=${nodes.length}`)
  for (const node of nodes) {
    const p = node.taskParams || {}
    console.log(`\n--- 节点 ${node.name} componentType=${node.componentType} taskType=${node.taskType}`)
    console.log(`datasourceId=${p.datasourceId} dbname=${p.datasources?.dbname} ip=${p.datasources?.ip}:${p.datasources?.port}`)
    console.log('SQL:')
    console.log(String(p.sql || '(空)'))
  }

  const instances = (await call(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=3&taskId=${TASK_ID}`)).json.data
  const inst = (instances?.rows || [])[0]
  if (!inst) { console.log('\n没有实例'); return }
  console.log(`\n最近实例 ${inst.id} status=${inst.status} start=${inst.start_time || inst.startTime} end=${inst.end_time || inst.endTime}`)

  const log = (await call(`/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${inst.id}`)).json.data?.log || ''
  console.log(`实例日志长度=${String(log).length}`)
  if (String(log).length) console.log(String(log).slice(0, 3000))
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
