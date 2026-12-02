/**
 * 验证 Quartz 任务的全链路（不依赖 DolphinScheduler）：
 * 建任务 → 上线 → 下线 → 编辑 SQL → 再上线 → 下线 → 删除。
 *
 * 期望：上线把 status 变 1 且生成本地 Quartz 定时任务；下线变 0 并停用；
 * 编辑（下线状态）能改 SQL；删除（下线状态）成功。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT = { id: 1, code: '141883958809440' }
const DS_ID = 13
const TABLE = process.env.TABLE || `release_probe_${Date.now().toString().slice(-6)}`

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
    try { return { status: r.status, json: JSON.parse(t) } } catch { return { status: r.status, json: { __raw: t.slice(0, 200) } } }
  }
  let fails = 0
  const check = (label, ok, detail = '') => {
    if (!ok) fails++
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`)
  }
  const taskStatus = async (id) => {
    const res = await call(`/dpp/etlTask/${id}`)
    return String(res.json.data?.status ?? '')
  }

  const dsList = (await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=${PROJECT.code}`)).json.data?.rows || []
  const ds = dsList.find((d) => d.id === DS_ID)
  const cfg = JSON.parse(ds.datasourceConfig || '{}')

  const baseCfg = {
    name: `release_probe_${Date.now().toString().slice(-6)}`,
    type: '3', catCode: 'A01',
    projectId: PROJECT.id, projectCode: Number(PROJECT.code),
    personCharge: '1', contactNumber: '15888888888',
    description: 'Quartz 上下线验证', executionType: 'PARALLEL',
    crontab: '0 30 3 * * ?', scheduler: 'QUARTZ', actuator: 'JDBC',
  }
  const buildNode = (sql, nodeCode) => ({
    code: nodeCode, name: baseCfg.name, taskType: 'SQL', componentType: '1', version: 1, priority: 'MEDIUM',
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
  })
  const relations = (nodeCode) => [
    { name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: nodeCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
  ]

  const draft = await call('/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify({ ...baseCfg, draftJson: '{}' }) })
  const taskId = draft.json.data?.id
  const taskCode = draft.json.data?.code
  check('创建草稿任务', !!taskId, `id=${taskId} code=${taskCode}`)
  if (!taskId) process.exit(1)

  const node1 = Number(String(Date.now()) + '301')
  const submitPayload = (nodeCode, sql, extra = {}) => JSON.stringify({
    ...baseCfg, ...extra, id: String(taskId), code: taskCode, version: 1, releaseState: '0',
    locations: [{ taskCode: nodeCode, x: 0, y: 0 }],
    taskRelationJson: JSON.stringify(relations(nodeCode)),
    taskDefinitionList: JSON.stringify([buildNode(sql, nodeCode)]),
  })

  const submitted = await call('/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: submitPayload(node1, `DROP TABLE IF EXISTS ${TABLE};\nCREATE TABLE ${TABLE} AS SELECT customer_id FROM ods_app_customers;`),
  })
  check('提交 SQL 节点', submitted.json.code === 200, `code=${submitted.json.code}`)
  check('初始为未上线（-1 或 0）', ['-1', '0'].includes(await taskStatus(taskId)), `status=${await taskStatus(taskId)}`)

  // 上线
  const online = await call('/dpp/etlTask/updateReleaseTask', {
    method: 'POST',
    body: JSON.stringify({ id: taskId, code: taskCode, releaseState: '1', projectCode: PROJECT.code }),
  })
  check('上线成功（走本地 Quartz，不调 DS）', online.json.code === 200, `code=${online.json.code} msg=${String(online.json.msg || '').slice(0, 80)}`)
  check('上线后 status=1', (await taskStatus(taskId)) === '1', `status=${await taskStatus(taskId)}`)

  // 下线
  const offline = await call('/dpp/etlTask/updateReleaseTask', {
    method: 'POST',
    body: JSON.stringify({ id: taskId, code: taskCode, releaseState: '0', projectCode: PROJECT.code }),
  })
  check('下线成功', offline.json.code === 200, `code=${offline.json.code} msg=${String(offline.json.msg || '').slice(0, 80)}`)
  check('下线后 status=0', (await taskStatus(taskId)) === '0', `status=${await taskStatus(taskId)}`)

  // 编辑（离线状态）
  const node2 = Number(String(Date.now()) + '302')
  const edited = await call('/dpp/etlTask/updateProcessDefinition', {
    method: 'POST',
    body: submitPayload(node2, `DROP TABLE IF EXISTS ${TABLE};\nCREATE TABLE ${TABLE} AS SELECT customer_id, full_name FROM ods_app_customers;`, { name: `${baseCfg.name}_改` }),
  })
  check('离线状态可编辑', edited.json.code === 200, `code=${edited.json.code} msg=${String(edited.json.msg || '').slice(0, 80)}`)
  const graph = (await call(`/dpp/etlTask/updateQuery/${taskId}`)).json.data || {}
  const sqlNow = String(graph.taskDefinitionList?.[0]?.taskParams?.sql || '')
  check('SQL 已更新', sqlNow.includes('full_name'), `长度=${sqlNow.length}`)

  // 再次上线 → 下线 → 删除
  const online2 = await call('/dpp/etlTask/updateReleaseTask', {
    method: 'POST',
    body: JSON.stringify({ id: taskId, code: taskCode, releaseState: '1', projectCode: PROJECT.code }),
  })
  check('二次上线成功', online2.json.code === 200, `code=${online2.json.code}`)

  const delBlocked = await call(`/dpp/etlTask/${taskId}`, { method: 'DELETE' })
  check('上线状态禁止删除', delBlocked.json.code !== 200, `msg=${String(delBlocked.json.msg || '').slice(0, 40)}`)

  const offline2 = await call('/dpp/etlTask/updateReleaseTask', {
    method: 'POST',
    body: JSON.stringify({ id: taskId, code: taskCode, releaseState: '0', projectCode: PROJECT.code }),
  })
  check('二次下线成功', offline2.json.code === 200, `code=${offline2.json.code}`)

  const deleted = await call(`/dpp/etlTask/${taskId}`, { method: 'DELETE' })
  check('下线后可删除', deleted.json.code === 200, `code=${deleted.json.code}`)

  console.log(`\nTABLE=${TABLE}（未执行过，可能不存在）`)
  console.log(`=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
