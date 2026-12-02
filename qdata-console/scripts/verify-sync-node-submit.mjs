/**
 * 验证 P0 向导的核心能力：用「读节点 + 写节点 + 1 条边」的报文真正创建一个可执行的集成任务。
 * 复用真实任务 29 的节点参数结构作为模板，替换成目标数据源/表/字段。
 * 结束时删除测试任务。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT = { id: 1, code: '141883958809440' }
const SOURCE_DS = 12 // virtual_app_dirty_3307
const TARGET_DS = 13 // platform_ods_3306
const SOURCE_TABLE = process.env.SRC_TABLE || 'app_customers'
const TARGET_TABLE = process.env.DST_TABLE || 'e2e_ods_customers'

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
    try { return { status: r.status, json: JSON.parse(t) } } catch { return { status: r.status, json: { __raw: t.slice(0, 300) } } }
  }

  const stamp = Date.now().toString().slice(-6)
  let fails = 0
  const check = (label, ok, detail = '') => {
    if (!ok) fails++
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`)
  }

  // 0) 取模板（真实任务的节点参数结构）
  const tpl = (await call('/dpp/etlTask/updateQuery/29')).json.data
  const tplReader = tpl.taskDefinitionList[0].taskParams
  const tplWriter = tpl.taskDefinitionList[1].taskParams

  // 1) 数据源信息（readerDatasource / writerDatasource 需要 ip/port/dbname/datasourceId/config）
  const dsList = (await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=100&projectCode=${PROJECT.code}`)).json.data?.rows || []
  const srcDs = dsList.find((d) => d.id === SOURCE_DS)
  const dstDs = dsList.find((d) => d.id === TARGET_DS)
  check('找到源数据源', !!srcDs, srcDs?.datasourceName)
  check('找到目标数据源', !!dstDs, dstDs?.datasourceName)

  const cfg = (d) => { try { return JSON.parse(d.datasourceConfig) } catch { return {} } }
  const srcCfg = cfg(srcDs)
  const dstCfg = cfg(dstDs)

  // 2) 源表字段
  const cols = (await call('/da/dataSource/columnsList', {
    method: 'POST',
    body: JSON.stringify({ id: SOURCE_DS, type: srcDs.datasourceType, tableName: SOURCE_TABLE }),
  })).json.data || []
  check('读到源表字段', cols.length > 0, `表=${SOURCE_TABLE} 字段=${cols.length}`)

  const fieldOf = (c) => ({
    columnName: c.engName,
    columnComment: c.cnName || '',
    columnType: String(c.columnType || 'varchar').toLowerCase(),
    columnLength: c.columnLength || 255,
    columnScale: c.columnScale || 0,
    nullableFlag: String(c.nullableFlag ?? '1'),
    pkFlag: String(c.pkFlag ?? '0'),
  })
  const fields = cols.map(fieldOf)

  // 3) 生成建表 DDL（放进写节点的 preSql，实现"表不存在就自动建表"）
  const mysqlType = (f) => {
    const t = String(f.columnType).toUpperCase()
    if (/^(VARCHAR|VARCHAR2|CHAR|NVARCHAR)/.test(t)) return `VARCHAR(${f.columnLength || 255})`
    if (/^(DECIMAL|NUMERIC|NUMBER)/.test(t)) return `DECIMAL(${f.columnLength || 20},${f.columnScale || 0})`
    if (/^(TEXT|CLOB|LONGTEXT|MEDIUMTEXT)/.test(t)) return 'TEXT'
    if (/^(DATETIME|TIMESTAMP)/.test(t)) return 'DATETIME'
    if (/^DATE$/.test(t)) return 'DATE'
    if (/^(BIGINT|INT|INTEGER|SMALLINT|TINYINT)/.test(t)) return t.replace('INTEGER', 'INT')
    if (/^(FLOAT|DOUBLE)/.test(t)) return t
    if (/^(BLOB|LONGBLOB)/.test(t)) return 'LONGBLOB'
    return `VARCHAR(${f.columnLength || 255})`
  }
  const ddlCols = fields
    .map((f) => `\`${f.columnName}\` ${mysqlType(f)}${f.nullableFlag === '0' ? ' NOT NULL' : ' NULL'}`)
    .join(', ')
  const preSql = `CREATE TABLE IF NOT EXISTS \`${TARGET_TABLE}\` (${ddlCols}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`
  console.log('\n生成建表语句（前 200 字）:', preSql.slice(0, 200), '…')

  // 4) 组装节点
  const nodeKey = () => String(Date.now()) + String(Math.floor(Math.random() * 900 + 100))
  const setOrg = { projectId: PROJECT.id, projectCode: PROJECT.code }
  const readerCode = nodeKey()
  const writerCode = nodeKey()

  const reader = {
    code: readerCode,
    name: '表输入组件',
    taskType: 'DATAX',
    componentType: '1',
    version: 1,
    priority: 'MEDIUM',
    failRetryTimes: 0,
    failRetryInterval: 1,
    timeout: 0,
    delayTime: 0,
    cpuQuota: -1,
    memoryMax: -1,
    ...setOrg,
    taskParams: {
      ...tplReader,
      type: 1,
      typeName: '表输入组件',
      taskType: 'DATAX',
      table_name: SOURCE_TABLE,
      asset_id: SOURCE_TABLE,
      datasourceId: '',
      datasource_id: '',
      readModeType: '1',
      querySql: '',
      where: '',
      batchSize: '1024',
      columns: fields.map((f) => f.columnName),
      columnsList: fields.map((f) => ({ colName: f.columnName, dataType: f.columnType })),
      tableFields: fields,
      inputFields: fields.map((f) => ({ ...f, source: '表输入组件' })),
      outputFields: fields.map((f) => ({ ...f, source: '表输入组件' })),
      readerDatasource: {
        datasourceType: srcDs.datasourceType,
        datasourceConfig: srcDs.datasourceConfig,
        ip: srcDs.ip,
        port: srcDs.port,
        dbname: srcCfg.dbname,
        datasource_id: SOURCE_DS,
        datasourceId: SOURCE_DS,
      },
    },
  }

  const writer = {
    code: writerCode,
    name: '表输出组件',
    taskType: 'DATAX',
    componentType: '91',
    version: 1,
    priority: 'MEDIUM',
    failRetryTimes: 0,
    failRetryInterval: 1,
    timeout: 0,
    delayTime: 0,
    cpuQuota: -1,
    memoryMax: -1,
    ...setOrg,
    taskParams: {
      ...tplWriter,
      type: 2,
      typeName: '表输出组件',
      taskType: 'DATAX',
      target_table_name: TARGET_TABLE,
      target_asset_id: TARGET_TABLE,
      target_datasource_id: '',
      datasourceId: '',
      writeModeType: 2,
      // 表不存在自动建表：DataX mysqlwriter 会在写入前执行 preSql
      preSql,
      postSql: '',
      where: '',
      batchSize: '1024',
      columns: fields.map((f) => f.columnName),
      target_columns: fields.map((f) => f.columnName),
      selectedColumns: [],
      selectedColumn: '',
      toColumnsList: fields.map((f) => ({ ...f, isChecked: true })),
      tableFields: fields.map((f) => ({ ...f, source: '表输入组件', isChecked: true })),
      inputFields: fields.map((f) => ({ ...f, source: '表输入组件' })),
      outputFields: fields.map((f) => ({ ...f, source: '表输出组件' })),
      writerDatasource: {
        datasourceType: dstDs.datasourceType,
        datasourceConfig: dstDs.datasourceConfig,
        ip: dstDs.ip,
        port: dstDs.port,
        dbname: dstCfg.dbname,
        target_asset_id: TARGET_DS,
        datasourceId: TARGET_DS,
      },
    },
  }

  const relations = [
    { name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: readerCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
    { name: '', preTaskCode: readerCode, preTaskVersion: 1, postTaskCode: writerCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
  ]
  const locations = [
    { taskCode: readerCode, x: 220, y: 360 },
    { taskCode: writerCode, x: 470, y: 360 },
  ]

  // 5) 先建草稿
  const taskName = `e2e_sync_${stamp}`
  const draft = await call('/dpp/etlTask/createEtlTaskFront', {
    method: 'POST',
    body: JSON.stringify({
      name: taskName,
      type: '1',
      catCode: 'A01',
      projectId: PROJECT.id,
      projectCode: Number(PROJECT.code),
      personCharge: '1',
      contactNumber: '15888888888',
      description: 'P0 向导端到端验证',
      executionType: 'PARALLEL',
      crontab: '0 0 2 * * ?',
      scheduler: 'QUARTZ',
      actuator: 'DATAX',
      draftJson: '{}',
    }),
  })
  const taskId = draft.json.data?.id
  check('创建草稿任务', !!taskId, `id=${taskId ?? '-'} code=${draft.json.data?.code ?? '-'} ${draft.json.msg || ''}`)
  if (!taskId) {
    console.log('\n=== 草稿创建失败，终止 ===')
    process.exit(1)
  }

  // 6) 提交节点编排
  const submit = await call('/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      id: String(taskId),
      projectId: PROJECT.id,
      projectCode: Number(PROJECT.code),
      name: taskName,
      type: '1',
      catCode: 'A01',
      personCharge: '1',
      contactNumber: '15888888888',
      description: 'P0 向导端到端验证',
      executionType: 'PARALLEL',
      crontab: '0 0 2 * * ?',
      scheduler: 'QUARTZ',
      actuator: 'DATAX',
      releaseState: '0',
      locations,
      taskRelationJson: JSON.stringify(relations),
      taskDefinitionList: JSON.stringify([reader, writer]),
    }),
  })
  console.log('createEtlTaskFrontPostposition ->', submit.status, 'code=', submit.json.code, 'msg=', String(submit.json.msg || '').slice(0, 200))
  check('提交节点编排成功', submit.json.code === 200, String(submit.json.msg || '').slice(0, 120))

  // 7) 回读校验
  const back = (await call(`/dpp/etlTask/updateQuery/${taskId}`)).json.data
  const nodes = back?.taskDefinitionList || []
  const rels = back?.taskRelationJson || []
  check('回读到 2 个节点', nodes.length === 2, `nodes=${nodes.length}`)
  check('回读到 2 条关系', rels.length === 2, `relations=${rels.length}`)
  const r0 = nodes.find((n) => String(n.componentType) === '1')
  const w0 = nodes.find((n) => String(n.componentType) === '91')
  check('读节点表名正确', r0?.taskParams?.table_name === SOURCE_TABLE, `table=${r0?.taskParams?.table_name}`)
  check('写节点表名正确', w0?.taskParams?.target_table_name === TARGET_TABLE, `table=${w0?.taskParams?.target_table_name}`)
  check('建表语句已写入 preSql', String(w0?.taskParams?.preSql || '').includes('CREATE TABLE IF NOT EXISTS'), String(w0?.taskParams?.preSql || '').slice(0, 60))
  check('任务状态为草稿/已下线', ['-1', '0'].includes(String(back?.status)), `status=${back?.status}`)

  // 8) 清理
  const del = await call(`/dpp/etlTask/${taskId}`, { method: 'DELETE' })
  check('清理测试任务', del.json.code === 200, `code=${del.json.code} ${del.json.msg || ''}`)

  console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
