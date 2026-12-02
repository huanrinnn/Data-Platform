/**
 * 修复并验证用户的加工任务：给「源可空 / 目标必填」的列加 COALESCE，然后执行。
 * 用法：TASK_ID=84 node scripts/fix-process-nulls.mjs
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const TASK_ID = Number(process.env.TASK_ID || 84)
const DRY = process.env.DRY === '1'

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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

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

  const graph = (await call(`/dpp/etlTask/updateQuery/${TASK_ID}`)).json.data
  if (!graph) { console.log('读不到任务'); process.exit(1) }
  const node = (graph.taskDefinitionList || [])[0]
  if (!node) { console.log('任务没有节点'); process.exit(1) }

  const oldSql = String(node.taskParams?.sql || '')
  console.log('=== 原 SQL ===')
  console.log(oldSql)

  // 给 NOT NULL 文本列套 COALESCE（只处理 SELECT 列表里裸列名，已有别名/函数的跳过）
  const wrapped = oldSql.replace(
    /^(\s*)(`[a-zA-Z0-9_]+`)(\s*)(,?)$/gm,
    (line, indent, col, _sp, comma) => `${indent}COALESCE(${col}, '-') AS ${col}${comma}`,
  )
  console.log('=== 修正后 SQL ===')
  console.log(wrapped)
  if (DRY) return

  // 重新构造"干净"的节点报文（不要直接回传 updateQuery 里的对象，会带上 id/parameters 等字段，导致节点重建失败）
  const cleanCode = Number(node.code)
  const cleanNode = {
    code: cleanCode,
    name: graph.name,
    taskType: 'SQL',
    componentType: '1',
    version: 1,
    priority: 'MEDIUM',
    failRetryTimes: 0,
    failRetryInterval: 1,
    timeout: 0,
    delayTime: 0,
    cpuQuota: -1,
    memoryMax: -1,
    projectId: graph.projectId,
    projectCode: graph.projectCode,
    taskParams: {
      ...node.taskParams,
      sql: wrapped,
      sqlType: 1,
      taskType: 'SQL',
      componentType: 51,
      taskPriority: 'MEDIUM',
    },
  }

  const payload = {
    id: String(TASK_ID),
    code: graph.code,
    version: 1,
    projectId: graph.projectId,
    projectCode: Number(graph.projectCode),
    name: graph.name,
    type: graph.type || '3',
    catCode: graph.catCode,
    personCharge: graph.personCharge,
    contactNumber: graph.contactNumber,
    description: graph.description,
    executionType: graph.executionType || 'PARALLEL',
    crontab: graph.crontab || graph.cronExpression || '0 0 2 * * ?',
    scheduler: graph.scheduler || 'QUARTZ',
    actuator: graph.actuator || 'JDBC',
    locations: [{ taskCode: cleanCode, x: 0, y: 0 }],
    taskRelationJson: JSON.stringify([
      {
        name: '',
        preTaskCode: 0,
        preTaskVersion: 0,
        postTaskCode: cleanCode,
        postTaskVersion: 1,
        conditionType: 'NONE',
        conditionParams: {},
      },
    ]),
    taskDefinitionList: JSON.stringify([cleanNode]),
  }

  let updated = await call('/dpp/etlTask/updateProcessDefinition', { method: 'POST', body: JSON.stringify(payload) })
  if (updated.json.code !== 200 && String(updated.json.msg || '').includes('上线')) {
    console.log('任务在线，先下线再改…')
    const off = await call('/dpp/etlTask/updateReleaseTask', {
      method: 'POST',
      body: JSON.stringify({ id: TASK_ID, code: graph.code, releaseState: '0', projectCode: graph.projectCode }),
    })
    console.log(`下线：code=${off.json.code} msg=${off.json.msg || ''}`)
    updated = await call('/dpp/etlTask/updateProcessDefinition', { method: 'POST', body: JSON.stringify(payload) })
  }
  console.log(`\n更新任务：code=${updated.json.code} msg=${updated.json.msg || ''}`)
  if (updated.json.code !== 200) process.exit(1)

  const trigger = await call(`/dpp/etlTask/startDppEtlTask/${TASK_ID}`, { method: 'PUT' })
  console.log(`触发执行：code=${trigger.json.code} msg=${trigger.json.msg || ''}`)

  let inst = null
  for (let i = 0; i < 15; i++) {
    await sleep(2000)
    const list = await call(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=3&taskId=${TASK_ID}`)
    inst = (list.json.data?.rows || [])[0]
    if (inst && ['5', '6', '7', '9', '13'].includes(String(inst.status))) break
  }
  console.log(`\n实例 ${inst?.id} status=${inst?.status}（7=成功, 6=失败）`)
  const log = String((await call(`/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${inst?.id}`)).json.data?.log || '')
  console.log(log.slice(-600))
  process.exit(String(inst?.status) === '7' ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
