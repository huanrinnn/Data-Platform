/**
 * 验证「新建数据开发任务」：建草稿(type=3) → 提交 SQL 节点 → 回读 → 可选执行 → 清理。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT = { id: 1, code: '141883958809440' }
const DS_ID = 13
const RUN = process.env.RUN === '1'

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

  let fails = 0
  const check = (label, ok, detail = '') => {
    if (!ok) fails++
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`)
  }

  const dsList = (await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=${PROJECT.code}`)).json.data?.rows || []
  const ds = dsList.find((d) => d.id === DS_ID)
  const cfg = JSON.parse(ds.datasourceConfig || '{}')

  const stamp = Date.now().toString().slice(-6)
  const tableName = `dev_probe_${stamp}`
  const sql = `DROP TABLE IF EXISTS ${tableName};\nCREATE TABLE ${tableName} (id INT, name VARCHAR(32));\nINSERT INTO ${tableName} VALUES (1, 'a');`

  const baseCfg = {
    name: `dev_probe_${stamp}`,
    type: '3',
    catCode: 'A01',
    projectId: PROJECT.id,
    projectCode: Number(PROJECT.code),
    personCharge: '1',
    contactNumber: '15888888888',
    description: 'dev task probe',
    executionType: 'PARALLEL',
    crontab: '0 0 2 * * ?',
    scheduler: 'QUARTZ',
    actuator: 'JDBC',
  }

  // 1) 草稿
  const draft = await call('/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify({ ...baseCfg, draftJson: '{}' }) })
  const taskId = draft.json.data?.id
  check('创建开发任务草稿', !!taskId, `id=${taskId} type=${draft.json.data?.type} actuator=${draft.json.data?.actuator}`)
  if (!taskId) process.exit(1)

  // 2) SQL 节点
  const nodeCode = Number(String(Date.now()) + '001')
  const node = {
    code: nodeCode,
    name: baseCfg.name,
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
    projectId: PROJECT.id,
    projectCode: PROJECT.code,
    taskParams: {
      sql,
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
      driverCores: 1, executorCores: 1, parallelism: 1, slot: 1, numExecutors: 1,
      workerGroup: 'default', localParams: [], jobManagerMemory: '1G', driverMemory: '512M',
      executorMemory: '1G', taskManagerMemory: '2G', taskManager: 2,
      yarnQueue: '', executeMode: '', segm: '',
    },
  }
  const relations = [{ name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: nodeCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} }]
  const locations = [{ taskCode: nodeCode, x: 0, y: 0 }]

  const submit = await call('/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(taskId), code: draft.json.data?.code, version: 1, releaseState: '0',
      locations, taskRelationJson: JSON.stringify(relations), taskDefinitionList: JSON.stringify([node]),
    }),
  })
  check('提交 SQL 节点', submit.json.code === 200, `code=${submit.json.code} msg=${String(submit.json.msg || '').slice(0, 80)}`)

  // 3) 回读
  const back = (await call(`/dpp/etlTask/updateQuery/${taskId}`)).json.data || {}
  const nodes = back.taskDefinitionList || []
  check('回读到 1 个节点', nodes.length === 1, `nodes=${nodes.length}`)
  check('节点类型为 SQL', nodes[0]?.taskType === 'SQL', `taskType=${nodes[0]?.taskType}`)
  check('SQL 已保存', String(nodes[0]?.taskParams?.sql || '').includes(tableName), `sql 长度=${String(nodes[0]?.taskParams?.sql || '').length}`)
  check('数据源已绑定', Number(nodes[0]?.taskParams?.datasourceId) === DS_ID, `datasourceId=${nodes[0]?.taskParams?.datasourceId}`)

  // 4) 可选执行
  if (RUN) {
    await call(`/dpp/etlTask/startDppEtlTask/${taskId}`, { method: 'PUT' })
    let status = ''
    for (let i = 0; i < 15; i++) {
      await sleep(3000)
      const list = await call(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=3&taskId=${taskId}`)
      const inst = (list.json.data?.rows || [])[0]
      if (inst) {
        status = String(inst.status)
        console.log(`   [${(i + 1) * 3}s] 实例状态=${status}`)
        if (['6', '7', '9', '5', '13'].includes(status)) break
      }
    }
    check('执行成功（状态 7）', status === '7', `status=${status}`)
  }

  // 5) 清理
  const del = await call(`/dpp/etlTask/${taskId}`, { method: 'DELETE' })
  check('清理任务', del.json.code === 200, `code=${del.json.code} msg=${String(del.json.msg || '').slice(0, 60)}`)

  console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  console.log(`测试表名：${tableName}（如执行过请手工 DROP）`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
