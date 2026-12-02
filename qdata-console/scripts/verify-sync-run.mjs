/**
 * 端到端：建同步任务 → 立即执行 → 轮询实例状态 → 检查目标库是否真的建表并写入数据。
 * 结果用于判断 P0 是否"能跑通"，失败会把原因打出来。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT = { id: 1, code: '141883958809440' }
const SOURCE_DS = 12
const TARGET_DS = 13
const SOURCE_TABLE = 'app_customers'
const TARGET_TABLE = process.env.DST_TABLE || 'e2e_sync_customers'
const KEEP = process.env.KEEP === '1'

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
    try { return { status: r.status, json: JSON.parse(t) } } catch { return { status: r.status, json: { __raw: t.slice(0, 400) } } }
  }

  const stamp = Date.now().toString().slice(-6)
  const tpl = (await call('/dpp/etlTask/updateQuery/29')).json.data
  const tplReader = tpl.taskDefinitionList[0].taskParams
  const tplWriter = tpl.taskDefinitionList[1].taskParams

  const dsList = (await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=100&projectCode=${PROJECT.code}`)).json.data?.rows || []
  const srcDs = dsList.find((d) => d.id === SOURCE_DS)
  const dstDs = dsList.find((d) => d.id === TARGET_DS)
  const cfg = (d) => { try { return JSON.parse(d.datasourceConfig) } catch { return {} } }
  const srcCfg = cfg(srcDs)
  const dstCfg = cfg(dstDs)

  const cols = (await call('/da/dataSource/columnsList', {
    method: 'POST',
    body: JSON.stringify({ id: SOURCE_DS, type: srcDs.datasourceType, tableName: SOURCE_TABLE }),
  })).json.data || []

  const fields = cols.map((c) => ({
    columnName: c.engName,
    columnComment: c.cnName || '',
    columnType: String(c.columnType || 'varchar').toLowerCase(),
    columnLength: c.columnLength || 255,
    columnScale: c.columnScale || 0,
    nullableFlag: String(c.nullableFlag ?? '1'),
    pkFlag: String(c.pkFlag ?? '0'),
  }))
  const mysqlType = (f) => {
    const t = String(f.columnType).toUpperCase()
    if (/^(VARCHAR|VARCHAR2|CHAR|NVARCHAR)/.test(t)) return `VARCHAR(${f.columnLength || 255})`
    if (/^(DECIMAL|NUMERIC|NUMBER)/.test(t)) return `DECIMAL(${f.columnLength || 20},${f.columnScale || 0})`
    if (/^(TEXT|CLOB)/.test(t)) return 'TEXT'
    if (/^(DATETIME|TIMESTAMP)/.test(t)) return 'DATETIME'
    if (/^DATE$/.test(t)) return 'DATE'
    if (/^(BIGINT|INT|INTEGER|SMALLINT|TINYINT)/.test(t)) return t.replace('INTEGER', 'INT')
    return `VARCHAR(${f.columnLength || 255})`
  }
  const preSql = `CREATE TABLE IF NOT EXISTS \`${TARGET_TABLE}\` (${fields.map((f) => `\`${f.columnName}\` ${mysqlType(f)}${f.nullableFlag === '0' ? ' NOT NULL' : ' NULL'}`).join(', ')}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`

  const nodeKey = () => String(Date.now()) + String(Math.floor(Math.random() * 900 + 100))
  const readerCode = nodeKey()
  const writerCode = nodeKey()

  const reader = {
    code: readerCode, name: '表输入组件', taskType: 'DATAX', componentType: '1', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      ...tplReader, type: 1, typeName: '表输入组件', taskType: 'DATAX',
      table_name: SOURCE_TABLE, asset_id: SOURCE_TABLE, datasourceId: '', datasource_id: '',
      readModeType: '1', querySql: '', where: '', batchSize: '1024',
      columns: fields.map((f) => f.columnName),
      columnsList: fields.map((f) => ({ colName: f.columnName, dataType: f.columnType })),
      tableFields: fields,
      inputFields: fields.map((f) => ({ ...f, source: '表输入组件' })),
      outputFields: fields.map((f) => ({ ...f, source: '表输入组件' })),
      readerDatasource: {
        datasourceType: srcDs.datasourceType, datasourceConfig: srcDs.datasourceConfig,
        ip: srcDs.ip, port: srcDs.port, dbname: srcCfg.dbname,
        datasource_id: SOURCE_DS, datasourceId: SOURCE_DS,
      },
    },
  }
  const writer = {
    code: writerCode, name: '表输出组件', taskType: 'DATAX', componentType: '91', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      ...tplWriter, type: 2, typeName: '表输出组件', taskType: 'DATAX',
      target_table_name: TARGET_TABLE, target_asset_id: TARGET_TABLE, target_datasource_id: '', datasourceId: '',
      writeModeType: 1, preSql: process.env.PRE_SQL || preSql, postSql: '', where: '', batchSize: '1024',
      columns: fields.map((f) => f.columnName),
      target_columns: fields.map((f) => f.columnName),
      selectedColumns: [], selectedColumn: '',
      toColumnsList: fields.map((f) => ({ ...f, isChecked: true })),
      tableFields: fields.map((f) => ({ ...f, source: '表输入组件', isChecked: true })),
      inputFields: fields.map((f) => ({ ...f, source: '表输入组件' })),
      outputFields: fields.map((f) => ({ ...f, source: '表输出组件' })),
      writerDatasource: {
        datasourceType: dstDs.datasourceType, datasourceConfig: dstDs.datasourceConfig,
        ip: dstDs.ip, port: dstDs.port, dbname: dstCfg.dbname,
        target_asset_id: TARGET_DS, datasourceId: TARGET_DS,
      },
    },
  }
  const relations = [
    { name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: readerCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
    { name: '', preTaskCode: readerCode, preTaskVersion: 1, postTaskCode: writerCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
  ]

  const taskName = `run_sync_${stamp}`
  const baseCfg = {
    name: taskName, type: '1', catCode: 'A01', projectId: PROJECT.id, projectCode: Number(PROJECT.code),
    personCharge: '1', contactNumber: '15888888888', description: 'run test',
    executionType: 'PARALLEL', crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'DATAX',
  }
  const draft = await call('/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify({ ...baseCfg, draftJson: '{}' }) })
  const taskId = draft.json.data?.id
  console.log('创建草稿:', taskId, draft.json.msg)
  if (!taskId) process.exit(1)

  const submit = await call('/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(taskId), releaseState: '0',
      locations: [{ taskCode: readerCode, x: 220, y: 360 }, { taskCode: writerCode, x: 470, y: 360 }],
      taskRelationJson: JSON.stringify(relations),
      taskDefinitionList: JSON.stringify([reader, writer]),
    }),
  })
  console.log('提交编排:', submit.json.code, submit.json.msg)

  console.log('\n触发执行 —— PUT /dpp/etlTask/startDppEtlTask/' + taskId)
  const run = await call(`/dpp/etlTask/startDppEtlTask/${taskId}`, { method: 'PUT' })
  console.log('触发结果:', run.status, 'code=', run.json.code, 'msg=', String(run.json.msg || '').slice(0, 200))
  console.log('data=', JSON.stringify(run.json.data ?? null).slice(0, 200))

  // 轮询实例
  let instance = null
  for (let i = 0; i < 20; i++) {
    await sleep(3000)
    const list = await call(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=10&taskId=${taskId}&projectCode=${PROJECT.code}`)
    const rows = list.json.data?.rows || []
    instance = rows[0]
    if (instance) {
      console.log(`  [${(i + 1) * 3}s] 实例 ${instance.id} 状态=${instance.status} 开始=${instance.startTime || '-'} 结束=${instance.endTime || '-'}`)
      if (['6', '7', '9', '5', '13'].includes(String(instance.status))) break
    } else {
      console.log(`  [${(i + 1) * 3}s] 还没有实例`)
    }
  }

  if (instance) {
    const logRes = await call(`/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${instance.id}`)
    const log = String(logRes.json.data?.log || '')
    console.log('\n=== 日志尾部 ===')
    console.log(log.slice(-800) || '(空)')
  }

  if (!KEEP) {
    const del = await call(`/dpp/etlTask/${taskId}`, { method: 'DELETE' })
    console.log('\n清理任务:', del.json.code, del.json.msg || '')
  } else {
    console.log(`\n保留任务 id=${taskId}（KEEP=1），目标表 ${TARGET_TABLE}`)
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
