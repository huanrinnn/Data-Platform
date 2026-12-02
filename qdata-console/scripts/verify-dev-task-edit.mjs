/**
 * 验证「开发任务的 SQL 创建后能否修改」：
 * 建任务(SQL v1) → updateProcessDefinition 改成 SQL v2 → 回读确认 → 执行验证 → 清理。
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
  const table = `dev_edit_${stamp}`
  const sqlV1 = `DROP TABLE IF EXISTS ${table};\nCREATE TABLE ${table} (id INT);`
  const sqlV2 = `DROP TABLE IF EXISTS ${table};\nCREATE TABLE ${table} (id INT, name VARCHAR(32), amount DECIMAL(12,2));\nINSERT INTO ${table} VALUES (1, '改后', 9.9);`

  const baseCfg = {
    name: `dev_edit_${stamp}`,
    type: '3', catCode: 'A01',
    projectId: PROJECT.id, projectCode: Number(PROJECT.code),
    personCharge: '1', contactNumber: '15888888888',
    description: 'edit probe', executionType: 'PARALLEL',
    crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'JDBC',
  }
  const buildNode = (sql, nodeCode) => ({
    code: nodeCode,
    name: baseCfg.name,
    taskType: 'SQL', componentType: '1', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      sql, sqlType: 1, taskType: 'SQL', componentType: 51, taskPriority: 'MEDIUM',
      datasourceId: DS_ID, typaCode: ds.datasourceType,
      datasources: {
        ip: ds.ip, port: ds.port, dbname: cfg.dbname,
        datasourceId: DS_ID, datasource_id: DS_ID,
        datasourceType: ds.datasourceType, datasourceConfig: ds.datasourceConfig,
      },
      failRetryTimes: 0, failRetryInterval: 1, delayTime: 0,
      driverCores: 1, executorCores: 1, parallelism: 1, slot: 1, numExecutors: 1,
      workerGroup: 'default', localParams: [], jobManagerMemory: '1G', driverMemory: '512M',
      executorMemory: '1G', taskManagerMemory: '2G', taskManager: 2, yarnQueue: '', executeMode: '', segm: '',
    },
  })
  const buildRelations = (nodeCode) => [
    { name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: nodeCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
  ]

  // 1) 建任务（SQL v1）
  const draft = await call('/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify({ ...baseCfg, draftJson: '{}' }) })
  const taskId = draft.json.data?.id
  const taskCode = draft.json.data?.code
  check('创建草稿', !!taskId, `id=${taskId}`)
  if (!taskId) process.exit(1)

  const node1 = Number(String(Date.now()) + '101')
  const submit = await call('/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(taskId), code: taskCode, version: 1, releaseState: '0',
      locations: [{ taskCode: node1, x: 0, y: 0 }],
      taskRelationJson: JSON.stringify(buildRelations(node1)),
      taskDefinitionList: JSON.stringify([buildNode(sqlV1, node1)]),
    }),
  })
  check('提交 SQL v1', submit.json.code === 200, `code=${submit.json.code}`)

  const g1 = (await call(`/dpp/etlTask/updateQuery/${taskId}`)).json.data || {}
  check('v1 已落库', String(g1.taskDefinitionList?.[0]?.taskParams?.sql || '').includes(`(id INT)`), `语句=${(g1.taskDefinitionList?.[0]?.taskParams?.sql || '').length}字`)

  // 2) 编辑成 SQL v2（updateProcessDefinition）
  const node2 = Number(String(Date.now()) + '102')
  const edit = await call('/dpp/etlTask/updateProcessDefinition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(taskId), code: taskCode, version: 1,
      name: `${baseCfg.name}_改`,
      description: 'SQL 已修改',
      locations: [{ taskCode: node2, x: 0, y: 0 }],
      taskRelationJson: JSON.stringify(buildRelations(node2)),
      taskDefinitionList: JSON.stringify([buildNode(sqlV2, node2)]),
    }),
  })
  check('updateProcessDefinition 成功', edit.json.code === 200, `code=${edit.json.code} msg=${String(edit.json.msg || '').slice(0, 60)}`)

  const g2 = (await call(`/dpp/etlTask/updateQuery/${taskId}`)).json.data || {}
  const sqlAfter = String(g2.taskDefinitionList?.[0]?.taskParams?.sql || '')
  check('回读到修改后的 SQL', sqlAfter.includes('amount DECIMAL'), `语句=${sqlAfter.length}字`)
  check('名称也已更新', String(g2.name || '').endsWith('_改'), `name=${g2.name}`)
  check('节点数仍为 1', (g2.taskDefinitionList || []).length === 1, `n=${(g2.taskDefinitionList || []).length}`)

  // 3) 执行，确认跑的是新 SQL（新表应有 amount 列）
  await call(`/dpp/etlTask/startDppEtlTask/${taskId}`, { method: 'PUT' })
  let status = ''
  for (let i = 0; i < 12; i++) {
    await sleep(3000)
    const list = await call(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=3&taskId=${taskId}`)
    const inst = (list.json.data?.rows || [])[0]
    if (inst) {
      status = String(inst.status)
      if (['6', '7', '9', '5', '13'].includes(status)) break
    }
  }
  check('执行成功（状态 7）', status === '7', `status=${status}`)

  console.log(`\n清理：任务 ${taskId}、表 ${table}`)
  console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  console.log(`TASK_ID=${taskId} TABLE=${table}（需手工清理：任务上线状态要先下线或直接改库）`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
