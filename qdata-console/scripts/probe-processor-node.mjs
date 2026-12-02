/**
 * 阶段 0 验证：加工节点在本地 DataX 里是否真的生效。
 * 链路：DB_READER(1) → ADD_CONSTANT(48) → DB_WRITER(91)，目标表多一个常量列 etl_tag。
 * 期望：8 行数据的 etl_tag 都是 'v1'。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT = { id: 1, code: '141883958809440' }
const SRC_DS = 12
const DST_DS = 13
const SRC_TABLE = 'app_customers'
const DST_TABLE = process.env.DST_TABLE || 'proc_probe_const'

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

  const dsList = (await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=${PROJECT.code}`)).json.data?.rows || []
  const srcDs = dsList.find((d) => d.id === SRC_DS)
  const dstDs = dsList.find((d) => d.id === DST_DS)
  const cfg = (d) => { try { return JSON.parse(d.datasourceConfig) } catch { return {} } }
  const cols = (await call('/da/dataSource/columnsList', {
    method: 'POST',
    body: JSON.stringify({ id: SRC_DS, type: srcDs.datasourceType, tableName: SRC_TABLE }),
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
  console.log(`源表 ${SRC_TABLE} 字段数=${fields.length}`)

  const tableFields = fields
  const constField = { columnName: 'etl_tag', type: 'String', defaultValue: 'v1', emptyString: false, source: '增加常量' }
  const writerColumns = [...fields.map((f) => f.columnName), 'etl_tag']

  const nodeCode = () => String(Date.now()) + String(Math.floor(Math.random() * 900 + 100))
  const readerCode = nodeCode()
  const procCode = nodeCode()
  const writerCode = nodeCode()

  const reader = {
    code: readerCode, name: '表输入组件', taskType: 'DATAX', componentType: '1', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      type: 1, typeName: '表输入组件', taskType: 'DATAX',
      table_name: SRC_TABLE, asset_id: SRC_TABLE, datasourceId: '', datasource_id: '',
      readModeType: '1', querySql: '', where: '', batchSize: '1024',
      columns: fields.map((f) => f.columnName),
      columnsList: fields.map((f) => ({ colName: f.columnName, dataType: f.columnType })),
      tableFields, inputFields: fields, outputFields: fields,
      readerDatasource: {
        datasourceType: srcDs.datasourceType, datasourceConfig: srcDs.datasourceConfig,
        ip: srcDs.ip, port: srcDs.port, dbname: cfg(srcDs).dbname,
        datasource_id: SRC_DS, datasourceId: SRC_DS,
      },
    },
  }

  // 加工节点：增加常量（componentType=48）
  const processor = {
    code: procCode, name: '增加常量', taskType: 'DATAX', componentType: '48', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      type: 4, typeName: '增加常量', taskType: 'DATAX', componentType: 48,
      splitField: '',
      tableFields: [constField],
      inputFields: fields,
      outputFields: [...fields, { columnName: 'etl_tag', columnType: 'varchar', columnLength: 32, columnComment: '常量' }],
    },
  }

  const writer = {
    code: writerCode, name: '表输出组件', taskType: 'DATAX', componentType: '91', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      type: 2, typeName: '表输出组件', taskType: 'DATAX',
      target_table_name: DST_TABLE, target_asset_id: DST_TABLE, target_datasource_id: '', datasourceId: '',
      writeModeType: 1, preSql: '', postSql: '', where: '', batchSize: '1024',
      columns: fields.map((f) => f.columnName),
      target_columns: writerColumns,
      selectedColumns: [], selectedColumn: '',
      toColumnsList: writerColumns.map((c) => ({ columnName: c, isChecked: true })),
      tableFields: [...fields, { columnName: 'etl_tag', columnType: 'varchar', columnLength: 32 }],
      inputFields: fields,
      outputFields: writerColumns.map((c) => ({ columnName: c })),
      writerDatasource: {
        datasourceType: dstDs.datasourceType, datasourceConfig: dstDs.datasourceConfig,
        ip: dstDs.ip, port: dstDs.port, dbname: cfg(dstDs).dbname,
        target_asset_id: DST_DS, datasourceId: DST_DS,
      },
    },
  }

  const relations = [
    { name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: readerCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
    { name: '', preTaskCode: readerCode, preTaskVersion: 1, postTaskCode: procCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
    { name: '', preTaskCode: procCode, preTaskVersion: 1, postTaskCode: writerCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
  ]
  const locations = [
    { taskCode: readerCode, x: 100, y: 200 },
    { taskCode: procCode, x: 350, y: 200 },
    { taskCode: writerCode, x: 600, y: 200 },
  ]

  const stamp = Date.now().toString().slice(-6)
  const baseCfg = {
    name: `proc_probe_${stamp}`, type: '1', catCode: 'A01',
    projectId: PROJECT.id, projectCode: Number(PROJECT.code),
    personCharge: '1', contactNumber: '15888888888',
    description: '加工节点验证', executionType: 'PARALLEL',
    crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'DATAX',
  }
  const draft = await call('/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify({ ...baseCfg, draftJson: '{}' }) })
  const taskId = draft.json.data?.id
  console.log('草稿 id=', taskId)
  if (!taskId) process.exit(1)

  const submit = await call('/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(taskId), releaseState: '0',
      locations, taskRelationJson: JSON.stringify(relations),
      taskDefinitionList: JSON.stringify([reader, processor, writer]),
    }),
  })
  console.log('提交编排:', submit.json.code, String(submit.json.msg || '').slice(0, 100))

  const back = (await call(`/dpp/etlTask/updateQuery/${taskId}`)).json.data || {}
  console.log('回读节点数:', (back.taskDefinitionList || []).length,
    (back.taskDefinitionList || []).map((n) => `${n.componentType}`).join(','))

  console.log('\n触发执行…')
  await call(`/dpp/etlTask/startDppEtlTask/${taskId}`, { method: 'PUT' })
  let status = ''
  for (let i = 0; i < 15; i++) {
    await sleep(3000)
    const list = await call(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=3&taskId=${taskId}`)
    const inst = (list.json.data?.rows || [])[0]
    if (inst) {
      status = String(inst.status)
      console.log(`  [${(i + 1) * 3}s] 实例状态=${status}`)
      if (['6', '7', '9', '5', '13'].includes(status)) {
        const log = (await call(`/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${inst.id}`)).json.data?.log || ''
        const line = log.split('\n').find((l) => l.includes('processor'))
        console.log('DataX JSON 中的 processor 片段:', line ? line.slice(0, 400) : '(未找到 processor 相关行)')
        if (status !== '7') {
          console.log('失败日志尾部:', String(log).slice(-600).replace(/\n/g, ' '))
        }
        break
      }
    }
  }
  console.log(`\nTASK_ID=${taskId} DST_TABLE=${DST_TABLE} STATUS=${status}`)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
