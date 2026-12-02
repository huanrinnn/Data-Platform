/**
 * 探针：跑一个「数据加工」任务，用于验证执行安全性（事务回滚 / 类型预校验 / 规则现场编译）。
 *
 * 用法（环境变量）：
 *   PROBE_NAME   任务名（默认"探针加工"）
 *   PROBE_SQL    节点 SQL（必填，多语句用 \n 分隔）
 *   PROBE_CONFIG 可视化配置 JSON（可选；为空则 draftJson 不带 processConfig，等价于老任务）
 *   DS_ID        数据源 id（默认 13 = platform_ods_3306）
 *   KEEP_TASK    1 = 不删除任务（默认删除）
 *
 * 输出：实例 status / 失败备注 remark / 日志尾部 + TASK_ID
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT = { id: 1, code: '141883958809440' }
const DS_ID = Number(process.env.DS_ID || 13)
const SQL = process.env.PROBE_SQL || ''
const NAME = process.env.PROBE_NAME || `探针加工_${Date.now().toString().slice(-6)}`
const CONFIG = process.env.PROBE_CONFIG || ''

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
  if (!SQL) throw new Error('缺少 PROBE_SQL')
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
    try { return { status: r.status, json: JSON.parse(t) } } catch { return { status: r.status, json: { __raw: t.slice(0, 400) } } }
  }

  const cats = (await call('/att/dataDevCat/list')).json.data || []
  const procCat = cats.find((c) => c.name === '数据加工')
  if (!procCat) throw new Error('缺少「数据加工」类目 A02')

  const dsList = (await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=100&projectCode=${PROJECT.code}`)).json.data?.rows || []
  const ds = dsList.find((d) => d.id === DS_ID)
  if (!ds) throw new Error(`数据源 ${DS_ID} 不在项目可用的数据源列表里`)
  const cfg = JSON.parse(ds.datasourceConfig || '{}')

  // draftJson：可视化配置（老任务没有 processConfig）
  const draft = CONFIG ? JSON.stringify({ processConfig: JSON.parse(CONFIG) }) : '{}'

  const nodeCode = Number(String(Date.now()).slice(-11) + '1')
  const node = {
    code: nodeCode, name: '加工 SQL', taskType: 'SQL', componentType: '1', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      sql: SQL, sqlType: 1, taskType: 'SQL', componentType: 51, taskPriority: 'MEDIUM',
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
    name: NAME, type: '3', catCode: procCat.code,
    projectId: PROJECT.id, projectCode: Number(PROJECT.code),
    personCharge: '1', contactNumber: '15888888888',
    description: '加工安全性探针', executionType: 'PARALLEL',
    crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'JDBC',
  }

  const created = await call('/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify({ ...baseCfg, draftJson: draft }) })
  const taskId = created.json.data?.id
  const taskCode = created.json.data?.code
  if (!taskId) throw new Error(`创建任务失败：${JSON.stringify(created.json).slice(0, 300)}`)

  const submit = await call('/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(taskId), code: taskCode, version: 1, releaseState: '0', draftJson: draft,
      locations: [{ taskCode: nodeCode, x: 0, y: 0 }],
      taskRelationJson: JSON.stringify(relations),
      taskDefinitionList: JSON.stringify([node]),
    }),
  })
  if (submit.json.code !== 200) throw new Error(`提交节点失败：${JSON.stringify(submit.json).slice(0, 300)}`)

  const trigger = await call(`/dpp/etlTask/startDppEtlTask/${taskId}`, { method: 'PUT' })
  let inst = null
  for (let i = 0; i < 20; i++) {
    await sleep(2000)
    const list = await call(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=3&taskId=${taskId}`)
    inst = (list.json.data?.rows || [])[0]
    if (inst && ['5', '6', '7', '9', '13'].includes(String(inst.status))) break
  }
  const log = String((await call(`/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${inst?.id}`)).json.data?.log || '')

  console.log(`TASK_ID=${taskId}`)
  console.log(`TRIGGER=${trigger.json.code}`)
  console.log(`STATUS=${inst?.status}  INSTANCE=${inst?.id}`)
  console.log(`REMARK=${String(inst?.remark || '').replace(/\n/g, ' | ')}`)
  console.log('--- LOG TAIL ---')
  console.log(log.slice(-1500) || '(空)')

  // 结果同时落盘为 UTF-8 JSON：PowerShell 侧读文件做断言，避免控制台编码把中文搞成乱码
  if (process.env.PROBE_OUT) {
    const { writeFileSync } = await import('node:fs')
    writeFileSync(
      process.env.PROBE_OUT,
      JSON.stringify({ taskId, status: String(inst?.status ?? ''), instanceId: inst?.id, remark: String(inst?.remark || ''), log }, null, 2),
      'utf8',
    )
  }

  if (process.env.KEEP_TASK !== '1') {
    const del = await call(`/dpp/etlTask/${taskId}`, { method: 'DELETE' })
    console.log(`CLEANUP deleteTask=${del.json.code}`)
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
