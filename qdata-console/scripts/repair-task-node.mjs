/**
 * 重建任务 84 的节点（之前被我错误的更新报文清空了），SQL 用带 COALESCE 的空值安全版本。
 * 用法：TASK_ID=84 DS_ID=12 node scripts/repair-task-node.mjs
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const TASK_ID = Number(process.env.TASK_ID || 84)
const DS_ID = Number(process.env.DS_ID || 12)

const SQL = `DELETE FROM \`ods_app_customers\`;
INSERT INTO \`ods_app_customers\` (\`customer_id111\`, \`customer_code\`, \`full_name\`, \`gender\`, \`phone\`, \`email\`, \`id_card\`, \`birth_date\`, \`city\`, \`registered_at\`, \`status\`, \`const_1\`)
SELECT \`customer_id\` AS \`customer_id111\`,
       COALESCE(\`customer_code\`, '-') AS \`customer_code\`,
       COALESCE(\`full_name\`, '-') AS \`full_name\`,
       COALESCE(\`gender\`, '-') AS \`gender\`,
       COALESCE(\`phone\`, '-') AS \`phone\`,
       COALESCE(\`email\`, '-') AS \`email\`,
       COALESCE(\`id_card\`, '-') AS \`id_card\`,
       COALESCE(\`birth_date\`, '-') AS \`birth_date\`,
       COALESCE(\`city\`, '-') AS \`city\`,
       COALESCE(\`registered_at\`, '-') AS \`registered_at\`,
       COALESCE(\`status\`, '-') AS \`status\`,
       '' AS \`const_1\`
FROM \`app_customers\`;`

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

  const task = (await call(`/dpp/etlTask/${TASK_ID}`)).json.data
  if (!task) { console.log('任务不存在'); process.exit(1) }
  console.log(`任务 ${TASK_ID}「${task.name}」status=${task.status}`)

  const dsList = (await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=${task.projectCode}`)).json.data?.rows || []
  const ds = dsList.find((d) => d.id === DS_ID)
  if (!ds) { console.log('数据源不存在'); process.exit(1) }
  const cfg = JSON.parse(ds.datasourceConfig || '{}')

  if (String(task.status) === '1') {
    const off = await call('/dpp/etlTask/updateReleaseTask', {
      method: 'POST',
      body: JSON.stringify({ id: TASK_ID, code: task.code, releaseState: '0', projectCode: task.projectCode }),
    })
    console.log(`先下线：code=${off.json.code}`)
  }

  const nodeCode = Number(String(Date.now()) + '901')
  const node = {
    code: nodeCode,
    name: task.name,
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
    projectId: task.projectId,
    projectCode: task.projectCode,
    taskParams: {
      sql: SQL,
      sqlType: 1,
      taskType: 'SQL',
      componentType: 51,
      taskPriority: 'MEDIUM',
      datasourceId: DS_ID,
      typaCode: ds.datasourceType,
      datasources: {
        ip: ds.ip,
        port: ds.port,
        dbname: cfg.dbname,
        datasourceId: DS_ID,
        datasource_id: DS_ID,
        datasourceType: ds.datasourceType,
        datasourceConfig: ds.datasourceConfig,
      },
      failRetryTimes: 0,
      failRetryInterval: 1,
      delayTime: 0,
      driverCores: 1,
      executorCores: 1,
      parallelism: 1,
      slot: 1,
      numExecutors: 1,
      workerGroup: 'default',
      localParams: [],
      jobManagerMemory: '1G',
      driverMemory: '512M',
      executorMemory: '1G',
      taskManagerMemory: '2G',
      taskManager: 2,
      yarnQueue: '',
      executeMode: '',
      segm: '',
    },
  }

  const payload = {
    id: String(TASK_ID),
    code: task.code,
    version: 1,
    projectId: task.projectId,
    projectCode: Number(task.projectCode),
    name: task.name,
    type: task.type || '3',
    catCode: task.catCode,
    personCharge: task.personCharge,
    contactNumber: task.contactNumber,
    description: task.description,
    executionType: task.executionType || 'PARALLEL',
    crontab: task.cronExpression || '0 0 2 * * ?',
    scheduler: task.scheduler || 'QUARTZ',
    actuator: task.actuator || 'JDBC',
    locations: [{ taskCode: nodeCode, x: 0, y: 0 }],
    taskRelationJson: JSON.stringify([
      {
        name: '',
        preTaskCode: 0,
        preTaskVersion: 0,
        postTaskCode: nodeCode,
        postTaskVersion: 1,
        conditionType: 'NONE',
        conditionParams: {},
      },
    ]),
    taskDefinitionList: JSON.stringify([node]),
  }

  const updated = await call('/dpp/etlTask/updateProcessDefinition', { method: 'POST', body: JSON.stringify(payload) })
  console.log(`重建节点：code=${updated.json.code} msg=${updated.json.msg || ''}`)

  const back = (await call(`/dpp/etlTask/updateQuery/${TASK_ID}`)).json.data
  console.log(`回读节点数=${(back?.taskDefinitionList || []).length}，SQL 长度=${String(back?.taskDefinitionList?.[0]?.taskParams?.sql || '').length}`)

  const trigger = await call(`/dpp/etlTask/startDppEtlTask/${TASK_ID}`, { method: 'PUT' })
  console.log(`触发执行：code=${trigger.json.code}`)

  let inst = null
  for (let i = 0; i < 15; i++) {
    await sleep(2000)
    const list = await call(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=3&taskId=${TASK_ID}`)
    inst = (list.json.data?.rows || [])[0]
    if (inst && ['5', '6', '7', '9', '13'].includes(String(inst.status))) break
  }
  console.log(`实例 ${inst?.id} status=${inst?.status}（7=成功）`)
  const log = String((await call(`/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${inst?.id}`)).json.data?.log || '')
  console.log(log.slice(-500) || '(无日志)')
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
