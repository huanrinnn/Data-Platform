/** 复现「数据加工」新建：带 processConfig 的 draftJson（~1.5KB）走完整保存链路。 */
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

;(async () => {
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  const code = cap.captchaEnabled ? (await redisGet(`captcha_codes:${cap.uuid}`)).replace(/^"|"$/g, '') : ''
  const lg = await (await fetch(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'qData123', code, uuid: cap.uuid }),
  })).json()
  const H = {
    Authorization: `Bearer ${lg.token}`,
    'accept-language': 'zh_CN',
    'Content-Type': 'application/json',
  }
  const call = async (label, path, init = {}) => {
    const r = await fetch(BASE + path, { headers: H, ...init })
    const t = await r.text()
    let parsed = null
    try { parsed = JSON.parse(t) } catch { /* raw */ }
    const ok = r.status < 300 && (parsed?.code === 200 || parsed?.code === undefined)
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} → HTTP ${r.status} code=${parsed?.code} msg=${JSON.stringify(parsed?.msg)}`)
    if (!ok) console.log('      raw:', t.slice(0, 600))
    return parsed
  }

  const dsList = (await fetch(`${BASE}/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=${PROJECT.code}`, { headers: H }).then((r) => r.json())).data?.rows || []
  const ds = dsList.find((d) => d.id === DS_ID)
  const cfg = JSON.parse(ds.datasourceConfig || '{}')
  const stamp = Date.now().toString().slice(-6)

  const processConfig = {
    sourceTable: 'ods_app_customers',
    targetMode: 'new',
    targetTable: `repro_proc_${stamp}`,
    distinct: false,
    fields: Array.from({ length: 12 }, (_, i) => ({
      key: `f${i}`, enabled: true, sourceName: `col_${i}`, targetName: `col_${i}`,
      kind: i % 3 === 0 ? 'coalesce' : 'plain', nullDefault: i % 3 === 0 ? '-' : undefined,
    })),
  }
  const draftJson = JSON.stringify({ processConfig })
  console.log(`draftJson 长度=${draftJson.length}`)

  const name = `repro_proc_${stamp}`
  const base = {
    name, type: '3', catCode: 'A02',
    projectId: PROJECT.id, projectCode: Number(PROJECT.code),
    personCharge: '1', contactNumber: '15888888888', description: '复现加工新建',
    executionType: 'PARALLEL', crontab: '0 0 0 1 1 ? 2099', scheduler: 'QUARTZ', actuator: 'JDBC',
    draftJson,
  }
  const draft = await call('加工：建草稿', '/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify(base) })
  const taskId = draft?.data?.id
  const taskCode = draft?.data?.code
  if (!taskId) return

  const nodeCode = Number(String(Date.now()) + '801')
  const sql = `DROP TABLE IF EXISTS \`${processConfig.targetTable}\`;\nCREATE TABLE \`${processConfig.targetTable}\` AS SELECT \`customer_id111\` AS \`customer_id111\` FROM \`ods_app_customers\`;`
  const node = {
    code: nodeCode, name, taskType: 'SQL', componentType: '1', version: 1, priority: 'MEDIUM',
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
  await call('加工：提交节点', '/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      ...base, id: String(taskId), code: taskCode, version: 1, releaseState: '0',
      locations: [{ taskCode: nodeCode, x: 0, y: 0 }],
      taskRelationJson: JSON.stringify([
        { name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: nodeCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
      ]),
      taskDefinitionList: JSON.stringify([node]),
    }),
  })

  const back = (await fetch(`${BASE}/dpp/etlTask/updateQuery/${taskId}`, { headers: H }).then((r) => r.json())).data || {}
  console.log(`回读：节点数=${(back.taskDefinitionList || []).length}，draftJson 含 processConfig=${String(back.draftJson || '').includes('processConfig')}`)
  console.log(`TASK_ID=${taskId}`)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
