/** 复现"新增任务保存时报服务器内部错误"：把保存链路完整走一遍。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT = { id: 1, code: '141883958809440' }
const SRC_DS = 12
const DST_DS = 13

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
    const code = parsed?.code
    const ok = r.status >= 200 && r.status < 300 && (code === 200 || code === undefined)
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} → HTTP ${r.status} code=${code} msg=${parsed?.msg ?? ''}`)
    if (!ok) console.log('      raw:', t.slice(0, 500))
    return { status: r.status, json: parsed, raw: t }
  }

  const dsList = (await fetch(`${BASE}/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=${PROJECT.code}`, { headers: H }).then((r) => r.json())).data?.rows || []
  const srcDs = dsList.find((d) => d.id === SRC_DS)
  const dstDs = dsList.find((d) => d.id === DST_DS)
  const cfg = (d) => JSON.parse(d.datasourceConfig || '{}')
  const stamp = Date.now().toString().slice(-6)

  // ---------- 数据同步：完整保存链路 ----------
  const syncName = `repro_sync_${stamp}`
  const draft = await call('同步：建草稿', '/dpp/etlTask/createEtlTaskFront', {
    method: 'POST',
    body: JSON.stringify({
      name: syncName, type: '1', catCode: 'A01',
      projectId: PROJECT.id, projectCode: Number(PROJECT.code),
      personCharge: '1', contactNumber: '15888888888',
      executionType: 'PARALLEL', crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'DATAX', draftJson: '{}',
    }),
  })
  const taskId = draft.json?.data?.id
  const taskCode = draft.json?.data?.code

  // 目标表不存在 → 自动建表
  const newTable = `repro_dst_${stamp}`
  const cols = (await fetch(`${BASE}/da/dataSource/columnsList`, {
    method: 'POST', headers: H,
    body: JSON.stringify({ id: SRC_DS, type: srcDs.datasourceType, tableName: 'app_customers' }),
  }).then((r) => r.json())).data || []
  await call('同步：自动建表', '/da/dataSource/createTable', {
    method: 'POST',
    body: JSON.stringify({
      datasourceType: dstDs.datasourceType, datasourceConfig: dstDs.datasourceConfig,
      ip: dstDs.ip, port: dstDs.port, dbname: cfg(dstDs).dbname,
      tableName: newTable, tableComment: '复现用',
      columnsList: cols.map((c, i) => ({
        colName: c.engName, dataType: 'varchar', dataLength: String(c.columnLength || 64),
        nullable: true, colKey: false, colPosition: i + 1,
      })),
    }),
  })

  const fieldNames = cols.map((c) => c.engName)
  const readerCode = String(Date.now()) + '701'
  const writerCode = String(Date.now()) + '702'
  const reader = {
    code: readerCode, name: '表输入组件', taskType: 'DATAX', componentType: '1', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      type: 1, typeName: '表输入组件', taskType: 'DATAX', table_name: 'app_customers', asset_id: 'app_customers',
      readModeType: '1', querySql: '', where: '', batchSize: '1024',
      columns: fieldNames, columnsList: cols.map((c) => ({ colName: c.engName, dataType: c.columnType })),
      tableFields: cols.map((c) => ({ columnName: c.engName, columnType: c.columnType })),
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
      type: 2, typeName: '表输出组件', taskType: 'DATAX', target_table_name: newTable, target_asset_id: newTable,
      writeModeType: 2, preSql: '', postSql: '',
      columns: fieldNames, target_columns: fieldNames,
      toColumnsList: fieldNames.map((c) => ({ columnName: c, isChecked: true })),
      tableFields: cols.map((c) => ({ columnName: c.engName, columnType: c.columnType })),
      writerDatasource: {
        datasourceType: dstDs.datasourceType, datasourceConfig: dstDs.datasourceConfig,
        ip: dstDs.ip, port: dstDs.port, dbname: cfg(dstDs).dbname,
        target_asset_id: DST_DS, datasourceId: DST_DS,
      },
    },
  }
  const baseCfg = {
    name: syncName, type: '1', catCode: 'A01',
    projectId: PROJECT.id, projectCode: Number(PROJECT.code),
    personCharge: '1', contactNumber: '15888888888', description: '复现用',
    executionType: 'PARALLEL', crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'DATAX',
  }
  await call('同步：提交节点', '/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(taskId), code: taskCode, releaseState: '0',
      locations: [{ taskCode: readerCode, x: 220, y: 360 }, { taskCode: writerCode, x: 470, y: 360 }],
      taskRelationJson: JSON.stringify([
        { name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: readerCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
        { name: '', preTaskCode: readerCode, preTaskVersion: 1, postTaskCode: writerCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
      ]),
      taskDefinitionList: JSON.stringify([reader, writer]),
    }),
  })

  console.log(`\n新建的同步任务 id=${taskId} 目标表=${newTable}`)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
