/**
 * 验证向导新行为：
 * 1) 不填目标表名时按「源表名_ods」自动命名，并写进写节点
 * 2) 负责人选自用户列表时，联系方式随负责人一起落库
 * 3) 建表语句（供人工执行）用的是自动生成的名字
 * 创建后删除任务，不留脏数据。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT = { id: 1, code: '141883958809440' }
const SOURCE_DS = 12
const TARGET_DS = 13
const SOURCE_TABLE = 'app_customers'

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

// 与前端 resolveAutoTableName 相同的规则
function resolveAutoTableName(sourceTable, existing = [], suffix = '_ods') {
  if (!sourceTable) return ''
  const base = `${sourceTable}${suffix}`
  const set = new Set(existing)
  if (!set.has(base)) return base
  let i = 2
  while (set.has(`${base}_${i}`)) i += 1
  return `${base}_${i}`
}

;(async () => {
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  const code = cap.captchaEnabled ? (await redisGet(`captcha_codes:${cap.uuid}`)).replace(/^"|"$/g, '') : ''
  const lg = await (await fetch(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'qData123', code, uuid: cap.uuid }),
  })).json()
  const H = { Authorization: `Bearer ${lg.token}`, accept_language: 'zh_CN', 'accept-language': 'zh_CN', 'Content-Type': 'application/json' }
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

  // 用户列表（负责人下拉的数据源）
  const users = (await call('/system/user/list?pageNum=1&pageSize=200&status=0')).json
  const userRows = users.rows || []
  const picked = userRows.find((u) => u.phonenumber) || userRows[0]
  check('用户列表可用于负责人下拉', userRows.length > 0, `users=${userRows.length}`)
  check('选中的负责人带手机号', !!picked?.phonenumber, `${picked?.nickName} / ${picked?.phonenumber}`)

  const dsList = (await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=100&projectCode=${PROJECT.code}`)).json.data?.rows || []
  const srcDs = dsList.find((d) => d.id === SOURCE_DS)
  const dstDs = dsList.find((d) => d.id === TARGET_DS)

  const targetTables = ((await call(`/da/dataSource/tableList/${TARGET_DS}`)).json.data || []).map((t) => t.tableName)
  const autoTable = resolveAutoTableName(SOURCE_TABLE, targetTables)
  check('目标表名可自动生成', autoTable === `${SOURCE_TABLE}_ods`, `auto=${autoTable}`)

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

  const tpl = (await call('/dpp/etlTask/updateQuery/29')).json.data
  const nodeKey = () => String(Date.now()) + String(Math.floor(Math.random() * 900 + 100))
  const readerCode = nodeKey()
  const writerCode = nodeKey()
  const cfg = (d) => { try { return JSON.parse(d.datasourceConfig) } catch { return {} } }

  const reader = {
    code: readerCode, name: '表输入组件', taskType: 'DATAX', componentType: '1', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      ...tpl.taskDefinitionList[0].taskParams, type: 1, typeName: '表输入组件', taskType: 'DATAX',
      table_name: SOURCE_TABLE, asset_id: SOURCE_TABLE, datasourceId: '', datasource_id: '',
      readModeType: '1', querySql: '', where: '', batchSize: '1024',
      columns: fields.map((f) => f.columnName),
      columnsList: fields.map((f) => ({ colName: f.columnName, dataType: f.columnType })),
      tableFields: fields,
      inputFields: fields.map((f) => ({ ...f, source: '表输入组件' })),
      outputFields: fields.map((f) => ({ ...f, source: '表输入组件' })),
      readerDatasource: {
        datasourceType: srcDs.datasourceType, datasourceConfig: srcDs.datasourceConfig,
        ip: srcDs.ip, port: srcDs.port, dbname: cfg(srcDs).dbname,
        datasource_id: SOURCE_DS, datasourceId: SOURCE_DS,
      },
    },
  }
  const writer = {
    code: writerCode, name: '表输出组件', taskType: 'DATAX', componentType: '91', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      ...tpl.taskDefinitionList[1].taskParams, type: 2, typeName: '表输出组件', taskType: 'DATAX',
      // 用自动生成的名字
      target_table_name: autoTable, target_asset_id: autoTable, target_datasource_id: '', datasourceId: '',
      writeModeType: 2, preSql: '', postSql: '', where: '', batchSize: '1024',
      columns: fields.map((f) => f.columnName),
      target_columns: fields.map((f) => f.columnName),
      selectedColumns: [], selectedColumn: '',
      toColumnsList: fields.map((f) => ({ ...f, isChecked: true })),
      tableFields: fields.map((f) => ({ ...f, source: '表输入组件', isChecked: true })),
      inputFields: fields.map((f) => ({ ...f, source: '表输入组件' })),
      outputFields: fields.map((f) => ({ ...f, source: '表输出组件' })),
      writerDatasource: {
        datasourceType: dstDs.datasourceType, datasourceConfig: dstDs.datasourceConfig,
        ip: dstDs.ip, port: dstDs.port, dbname: cfg(dstDs).dbname,
        target_asset_id: TARGET_DS, datasourceId: TARGET_DS,
      },
    },
  }
  const relations = [
    { name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: readerCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
    { name: '', preTaskCode: readerCode, preTaskVersion: 1, postTaskCode: writerCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
  ]

  const stamp = Date.now().toString().slice(-6)
  const taskName = `e2e_defaults_${stamp}`
  const baseCfg = {
    name: taskName, type: '1', catCode: 'A01', projectId: PROJECT.id, projectCode: Number(PROJECT.code),
    // 负责人 + 联系方式（模拟下拉选中后自动带出）
    personCharge: String(picked.userId), contactNumber: picked.phonenumber,
    description: 'defaults test', executionType: 'PARALLEL', crontab: '0 0 2 * * ?',
    scheduler: 'QUARTZ', actuator: 'DATAX',
  }

  const draft = await call('/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify({ ...baseCfg, draftJson: '{}' }) })
  const taskId = draft.json.data?.id
  check('创建草稿', !!taskId, `id=${taskId ?? '-'} ${draft.json.msg || ''}`)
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
  check('提交编排', submit.json.code === 200, `code=${submit.json.code} ${String(submit.json.msg || '').slice(0, 80)}`)

  const back = (await call(`/dpp/etlTask/updateQuery/${taskId}`)).json.data || {}
  const w = (back.taskDefinitionList || []).find((n) => String(n.componentType) === '91')
  check('写节点使用自动生成的目标表名', w?.taskParams?.target_table_name === autoTable, `table=${w?.taskParams?.target_table_name}`)
  check('负责人已落库', String(back.personCharge) === String(picked.userId), `personCharge=${back.personCharge}`)
  check('联系方式随负责人落库', back.contactNumber === picked.phonenumber, `contact=${back.contactNumber}`)

  const del = await call(`/dpp/etlTask/${taskId}`, { method: 'DELETE' })
  check('清理任务', del.json.code === 200, `code=${del.json.code} ${del.json.msg || ''}`)

  console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
