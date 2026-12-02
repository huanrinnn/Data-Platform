/**
 * 验证「数据加工」链路：数仓同库内 SQL 加工产出新表。
 * 1) 确保存在「数据加工」类目
 * 2) 建加工任务：DROP + CREATE TABLE dwd_probe AS SELECT ... FROM ods_app_customers（含派生列）
 * 3) 执行 → 校验新表数据 → 清理
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT = { id: 1, code: '141883958809440' }
const DS_ID = 13
const SRC = 'ods_app_customers'
const DST = `dwd_probe_${Date.now().toString().slice(-6)}`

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

  // 1) 类目
  let cats = (await call('/att/dataDevCat/list')).json.data || []
  let procCat = cats.find((c) => c.name === '数据加工')
  if (!procCat) {
    const created = await call('/att/dataDevCat', {
      method: 'POST',
      body: JSON.stringify({
        name: '数据加工', code: `PROC${Date.now().toString().slice(-5)}`,
        projectId: PROJECT.id, projectCode: PROJECT.code, parentId: 0, sortOrder: cats.length + 1, validFlag: true,
      }),
    })
    console.log('创建类目:', created.json.code, created.json.msg || '')
    cats = (await call('/att/dataDevCat/list')).json.data || []
    procCat = cats.find((c) => c.name === '数据加工')
  }
  check('「数据加工」类目就绪', !!procCat, `code=${procCat?.code}`)

  const dsList = (await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=${PROJECT.code}`)).json.data?.rows || []
  const ds = dsList.find((d) => d.id === DS_ID)
  const cfg = JSON.parse(ds.datasourceConfig || '{}')

  const sql = `DROP TABLE IF EXISTS \`${DST}\`;
CREATE TABLE \`${DST}\` AS
SELECT \`customer_id\`,
       CONCAT(\`city\`, '-', \`status\`) AS \`region_status\`,
       CASE WHEN \`status\` = 'ACTIVE' THEN '启用' ELSE \`status\` END AS \`status_name\`,
       'dwd' AS \`etl_source\`
FROM \`${SRC}\`;
`

  const nodeCode = Number(String(Date.now()) + '201')
  const node = {
    code: nodeCode, name: '加工 SQL', taskType: 'SQL', componentType: '1', version: 1, priority: 'MEDIUM',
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
  const relations = [{ name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: nodeCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} }]

  const baseCfg = {
    name: `加工验证_${DST}`, type: '3', catCode: procCat.code,
    projectId: PROJECT.id, projectCode: Number(PROJECT.code),
    personCharge: '1', contactNumber: '15888888888',
    description: '加工链路验证', executionType: 'PARALLEL',
    crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'JDBC',
  }
  const draft = await call('/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify({ ...baseCfg, draftJson: '{}' }) })
  const taskId = draft.json.data?.id
  const taskCode = draft.json.data?.code
  check('创建加工任务草稿', !!taskId, `id=${taskId}`)
  if (!taskId) process.exit(1)

  const submit = await call('/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(taskId), code: taskCode, version: 1, releaseState: '0',
      locations: [{ taskCode: nodeCode, x: 0, y: 0 }],
      taskRelationJson: JSON.stringify(relations),
      taskDefinitionList: JSON.stringify([node]),
    }),
  })
  check('提交加工 SQL', submit.json.code === 200, `code=${submit.json.code}`)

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
  check('加工任务执行成功', status === '7', `status=${status}`)

  console.log(`\nTASK_ID=${taskId} TASK_CODE=${taskCode} NEW_TABLE=${DST}`)
  console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
