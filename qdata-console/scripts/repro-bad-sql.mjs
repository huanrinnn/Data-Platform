/**
 * 复现「SQL 执行失败时实例日志为空」的问题：
 * 建一个 dev 任务，SQL 故意写错（DELETE FROM 不存在的表），执行后打印状态与日志长度。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT = { id: 1, code: '141883958809440' }
const DS_ID = 13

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
    try { return { status: r.status, json: JSON.parse(t) } } catch { return { status: r.status, json: { __raw: t.slice(0, 200) } } }
  }

  const dsList = (await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=${PROJECT.code}`)).json.data?.rows || []
  const ds = dsList.find((d) => d.id === DS_ID)
  const cfg = JSON.parse(ds.datasourceConfig || '{}')

  const sql = 'DELETE FROM no_such_table_xyz;\n'
  const nodeCode = Number(String(Date.now()) + '401')
  const node = {
    code: nodeCode, name: 'bad sql', taskType: 'SQL', componentType: '1', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      sql, sqlType: 1, taskType: 'SQL', componentType: 51, taskPriority: 'MEDIUM',
      datasourceId: DS_ID, typaCode: ds.datasourceType,
      datasources: {
        ip: ds.ip, port: ds.port, dbname: cfg.dbname, datasourceId: DS_ID, datasource_id: DS_ID,
        datasourceType: ds.datasourceType, datasourceConfig: ds.datasourceConfig,
      },
      failRetryTimes: 0, failRetryInterval: 1, delayTime: 0,
      driverCores: 1, executorCores: 1, parallelism: 1, slot: 1, numExecutors: 1,
      workerGroup: 'default', localParams: [], jobManagerMemory: '1G', driverMemory: '512M',
      executorMemory: '1G', taskManagerMemory: '2G', taskManager: 2, yarnQueue: '', executeMode: '', segm: '',
    },
  }
  const baseCfg = {
    name: `bad_sql_${Date.now().toString().slice(-6)}`, type: '3', catCode: 'A01',
    projectId: PROJECT.id, projectCode: Number(PROJECT.code),
    personCharge: '1', contactNumber: '15888888888', description: '日志复现', executionType: 'PARALLEL',
    crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'JDBC',
  }
  const draft = await call('/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify({ ...baseCfg, draftJson: '{}' }) })
  const taskId = draft.json.data?.id
  const taskCode = draft.json.data?.code
  console.log(`任务 ${taskId}`)

  await call('/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(taskId), code: taskCode, version: 1, releaseState: '0',
      locations: [{ taskCode: nodeCode, x: 0, y: 0 }],
      taskRelationJson: JSON.stringify([{ name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: nodeCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} }]),
      taskDefinitionList: JSON.stringify([node]),
    }),
  })
  await call(`/dpp/etlTask/startDppEtlTask/${taskId}`, { method: 'PUT' })

  let inst = null
  for (let i = 0; i < 10; i++) {
    await sleep(2000)
    const list = await call(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=3&taskId=${taskId}`)
    inst = (list.json.data?.rows || [])[0]
    if (inst && ['5', '6', '7', '9', '13'].includes(String(inst.status))) break
  }
  console.log(`实例 ${inst?.id} status=${inst?.status}`)
  const log = (await call(`/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${inst?.id}`)).json.data?.log || ''
  console.log(`日志长度=${String(log).length}`)
  if (String(log).length) {
    console.log('日志尾部：')
    console.log(String(log).slice(-800))
  } else {
    console.log('日志为空 —— 确认存在"失败但看不到原因"的问题')
  }
  console.log(`TASK_ID=${taskId}`)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
