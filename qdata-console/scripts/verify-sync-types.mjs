/**
 * 验证「同步只搬不丢」：源表有 NULL，目标表按新规则建（全列允许为空），
 * DataX 迁移后应 8 行全进去且 NULL 保留。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT = { id: 1, code: '141883958809440' }
const SRC_DS = 12
const DST_DS = 13
const SRC_TABLE = 'app_device_events'
const DST_TABLE = `sync_full_${Date.now().toString().slice(-6)}`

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
/** 与前端 normalizeDbType 同规则：DM 风格 → MySQL 可接受类型 */
function normalize(type) {
  const base = String(type || 'varchar').trim().toLowerCase().split('(')[0].trim()
  const map = {
    varchar2: 'varchar', nvarchar2: 'varchar', nvarchar: 'varchar', char: 'varchar', nchar: 'varchar', string: 'varchar',
    clob: 'longtext', nclob: 'longtext', long: 'longtext', text: 'longtext',
    blob: 'longblob', raw: 'longblob', longraw: 'longblob',
    number: 'decimal', numeric: 'decimal',
    integer: 'int', real: 'float', 'double precision': 'double',
    timestamp: 'datetime', bool: 'tinyint', boolean: 'tinyint'
  }
  return map[base] || base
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
  const srcDs = dsList.find((d) => d.id === SRC_DS)
  const dstDs = dsList.find((d) => d.id === DST_DS)
  const cfg = (d) => JSON.parse(d.datasourceConfig || '{}')

  const cols = (await call('/da/dataSource/columnsList', {
    method: 'POST',
    body: JSON.stringify({ id: SRC_DS, type: srcDs.datasourceType, tableName: SRC_TABLE }),
  })).json.data || []
  const fields = cols.map((c) => ({
    columnName: c.engName,
    columnType: c.columnType,
    columnLength: c.columnLength,
    nullableFlag: c.nullableFlag,
    pkFlag: c.pkFlag,
  }))
  console.log(`源表 ${SRC_TABLE} 列数=${fields.length}`)

  // 目标表：完全按新规则（全部可空、无主键）
  const created = await call('/da/dataSource/createTable', {
    method: 'POST',
    body: JSON.stringify({
      datasourceType: dstDs.datasourceType,
      datasourceConfig: dstDs.datasourceConfig,
      ip: dstDs.ip,
      port: dstDs.port,
      dbname: cfg(dstDs).dbname,
      tableName: DST_TABLE,
      tableComment: '完整同步验证',
      columnsList: fields.map((f, i) => ({
        colName: f.columnName,
        dataType: normalize(f.columnType),
        dataLength: f.columnLength != null ? String(f.columnLength) : undefined,
        dataScale: f.columnScale != null ? String(f.columnScale) : undefined,
        nullable: true,
        colKey: false,
        colPosition: i + 1,
      })),
    }),
  })
  check('建目标表（全列可空）', created.json.code === 200, `code=${created.json.code}`)

  const readerCode = String(Date.now()) + '501'
  const writerCode = String(Date.now()) + '502'
  const reader = {
    code: readerCode, name: '表输入组件', taskType: 'DATAX', componentType: '1', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      type: 1, typeName: '表输入组件', taskType: 'DATAX',
      table_name: SRC_TABLE, asset_id: SRC_TABLE, readModeType: '1', querySql: '', where: '', batchSize: '1024',
      columns: fields.map((f) => f.columnName),
      columnsList: fields.map((f) => ({ colName: f.columnName, dataType: f.columnType })),
      tableFields: fields.map((f) => ({ columnName: f.columnName, columnType: f.columnType })),
      readerDatasource: {
        datasourceType: srcDs.datasourceType, datasourceConfig: srcDs.datasourceConfig,
        ip: srcDs.ip, port: srcDs.port, dbname: cfg(srcDs).dbname,
        datasource_id: SRC_DS, datasourceId: SRC_DS,
      },
    },
  }
  const writer = {
    code: writerCode, name: '表输出组件', taskType: 'DATAX', componentType: '91', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      type: 2, typeName: '表输出组件', taskType: 'DATAX',
      target_table_name: DST_TABLE, target_asset_id: DST_TABLE, writeModeType: 1, preSql: '', postSql: '',
      columns: fields.map((f) => f.columnName),
      target_columns: fields.map((f) => f.columnName),
      toColumnsList: fields.map((f) => ({ columnName: f.columnName, isChecked: true })),
      tableFields: fields.map((f) => ({ columnName: f.columnName, columnType: f.columnType })),
      writerDatasource: {
        datasourceType: dstDs.datasourceType, datasourceConfig: dstDs.datasourceConfig,
        ip: dstDs.ip, port: dstDs.port, dbname: cfg(dstDs).dbname,
        target_asset_id: DST_DS, datasourceId: DST_DS,
      },
    },
  }

  const baseCfg = {
    name: DST_TABLE, type: '1', catCode: 'A01',
    projectId: PROJECT.id, projectCode: Number(PROJECT.code),
    personCharge: '1', contactNumber: '15888888888', description: '完整同步验证',
    executionType: 'PARALLEL', crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'DATAX',
  }
  const draft = await call('/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify({ ...baseCfg, draftJson: '{}' }) })
  const taskId = draft.json.data?.id
  if (!taskId) { console.log('建任务失败'); process.exit(1) }

  const submit = await call('/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(taskId), releaseState: '0',
      locations: [{ taskCode: readerCode, x: 220, y: 360 }, { taskCode: writerCode, x: 470, y: 360 }],
      taskRelationJson: JSON.stringify([
        { name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: readerCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
        { name: '', preTaskCode: readerCode, preTaskVersion: 1, postTaskCode: writerCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
      ]),
      taskDefinitionList: JSON.stringify([reader, writer]),
    }),
  })
  check('提交同步任务', submit.json.code === 200, `code=${submit.json.code} msg=${String(submit.json.msg || '').slice(0, 60)}`)

  await call(`/dpp/etlTask/startDppEtlTask/${taskId}`, { method: 'PUT' })
  let inst = null
  for (let i = 0; i < 15; i++) {
    await sleep(3000)
    const list = await call(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=3&taskId=${taskId}`)
    inst = (list.json.data?.rows || [])[0]
    if (inst && ['5', '6', '7', '9', '13'].includes(String(inst.status))) break
  }
  check('执行成功', String(inst?.status) === '7', `status=${inst?.status}`)
  const log = String((await call(`/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${inst?.id}`)).json.data?.log || '')
  const readLine = log.split('\n').find((l) => l.includes('读出记录总数') || l.includes('read record'))
  const failLine = log.split('\n').find((l) => l.includes('读写失败总数') || l.includes('errorRecord'))
  if (readLine) console.log('  ' + readLine.trim().replace(/^.*?INFO\s*/, '').slice(0, 160))
  if (failLine) console.log('  ' + failLine.trim().replace(/^.*?INFO\s*/, '').slice(0, 160))

  console.log(`\nTASK_ID=${taskId} DST=${DST_TABLE}`)
  console.log(`=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
