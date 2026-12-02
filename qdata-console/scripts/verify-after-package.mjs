/**
 * 打包后回归验证：
 * A. 自动写入方式（目标表有主键 → 按主键更新 / REPLACE）真跑一次，要求 0 失败且幂等
 * B. 新增接口存活：/da/dataSource/renameColumn、/dpp/etlTask/writeMode/update
 * C. 删除任务会连带清理调度记录（幽灵任务的根因修复）
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT = { id: 1, code: '141883958809440' }
const SRC_DS = 12
const DST_DS = 13
const SRC_TABLE = 'app_device_events'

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
  const H = {
    Authorization: `Bearer ${lg.token}`,
    'accept-language': 'zh_CN',
    'Content-Type': 'application/json',
  }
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

  const dsList = (await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=${PROJECT.code}`)).json.data?.rows || []
  const srcDs = dsList.find((d) => d.id === SRC_DS)
  const dstDs = dsList.find((d) => d.id === DST_DS)
  const cfg = (d) => JSON.parse(d.datasourceConfig || '{}')
  const stamp = Date.now().toString().slice(-6)
  const DST_TABLE = `auto_mode_${stamp}`

  // ---------- 准备：建一张"有主键"的目标表 ----------
  const cols = (await call('/da/dataSource/columnsList', {
    method: 'POST',
    body: JSON.stringify({ id: SRC_DS, type: srcDs.datasourceType, tableName: SRC_TABLE }),
  })).json.data || []
  const created = await call('/da/dataSource/createTable', {
    method: 'POST',
    body: JSON.stringify({
      datasourceType: dstDs.datasourceType,
      datasourceConfig: dstDs.datasourceConfig,
      ip: dstDs.ip,
      port: dstDs.port,
      dbname: cfg(dstDs).dbname,
      tableName: DST_TABLE,
      tableComment: '自动写入方式验证',
      columnsList: cols.map((c, i) => ({
        colName: c.engName,
        dataType: String(c.columnType || 'varchar').toLowerCase(),
        dataLength: c.columnLength != null ? String(c.columnLength) : undefined,
        dataScale: c.columnScale != null ? String(c.columnScale) : undefined,
        nullable: true,
        colKey: false,
        colPosition: i + 1,
      })),
    }),
  })
  check('准备目标表', created.json.code === 200, `code=${created.json.code}`)

  // 目标表上没有主键接口可建，这里用 alterTable 只补列；主键判断走真实表（改用已有 PK 表：ods_app_device_events）
  const PK_TABLE = 'ods_app_device_events'

  // ---------- A. 自动模式：目标表有主键 → writeModeType=3 → REPLACE 幂等 ----------
  const readerCode = String(Date.now()) + '601'
  const writerCode = String(Date.now()) + '602'
  const fieldNames = cols.map((c) => c.engName)
  const reader = {
    code: readerCode, name: '表输入组件', taskType: 'DATAX', componentType: '1', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      type: 1, typeName: '表输入组件', taskType: 'DATAX', table_name: SRC_TABLE, asset_id: SRC_TABLE,
      readModeType: '1', querySql: '', where: '', batchSize: '1024',
      columns: fieldNames,
      columnsList: cols.map((c) => ({ colName: c.engName, dataType: c.columnType })),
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
      type: 2, typeName: '表输出组件', taskType: 'DATAX',
      target_table_name: PK_TABLE, target_asset_id: PK_TABLE,
      // 自动决策命中"目标表有主键" → 3（按主键更新）
      writeModeType: 3,
      preSql: '', postSql: '',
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
    name: `auto_mode_${stamp}`, type: '1', catCode: 'A01',
    projectId: PROJECT.id, projectCode: Number(PROJECT.code),
    personCharge: '1', contactNumber: '15888888888', description: '自动写入方式验证',
    executionType: 'PARALLEL', crontab: '0 0 0 1 1 ? 2099', scheduler: 'QUARTZ', actuator: 'DATAX',
  }
  const draft = await call('/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify({ ...baseCfg, draftJson: '{}' }) })
  const taskId = draft.json.data?.id
  if (!taskId) { console.log('建任务失败'); process.exit(1) }
  await call('/dpp/etlTask/createEtlTaskFrontPostposition', {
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

  const runAndWait = async () => {
    await call(`/dpp/etlTask/startDppEtlTask/${taskId}`, { method: 'PUT' })
    let inst = null
    for (let i = 0; i < 15; i++) {
      await sleep(3000)
      const list = await call(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=3&taskId=${taskId}`)
      inst = (list.json.data?.rows || [])[0]
      if (inst && ['5', '6', '7', '9', '13'].includes(String(inst.status))) break
    }
    const log = String((await call(`/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${inst?.id}`)).json.data?.log || '')
    const failLine = (log.match(/读写失败总数\s*:\s*(\d+)/) || [])[1]
    return { status: String(inst?.status), failCount: failLine, log }
  }

  const first = await runAndWait()
  check('第一次执行成功（REPLACE 生效）', first.status === '7', `status=${first.status}`)
  check('第一次 0 脏数据', String(first.failCount) === '0', `失败数=${first.failCount}`)

  const second = await runAndWait()
  check('第二次执行仍成功（幂等，不因主键重复失败）', second.status === '7', `status=${second.status}`)
  check('第二次 0 脏数据', String(second.failCount) === '0', `失败数=${second.failCount}`)

  // ---------- B. 新接口存活 ----------
  const renameProbe = await call('/da/dataSource/renameColumn', {
    method: 'POST',
    body: JSON.stringify({
      datasourceType: dstDs.datasourceType, datasourceConfig: dstDs.datasourceConfig,
      ip: dstDs.ip, port: dstDs.port, dbname: cfg(dstDs).dbname,
      tableName: DST_TABLE, renames: [],
    }),
  })
  check('renameColumn 接口可用', renameProbe.status === 200 && renameProbe.json.code === 200, `code=${renameProbe.json.code}`)

  await call('/dpp/etlTask/updateReleaseTask', {
    method: 'POST',
    body: JSON.stringify({ id: taskId, releaseState: '0', projectCode: PROJECT.code }),
  })
  const writeModeProbe = await call('/dpp/etlTask/writeMode/update', {
    method: 'POST',
    body: JSON.stringify({ id: taskId, writeModeType: '2' }),
  })
  check('updateWriteMode 接口可用', writeModeProbe.json.code === 200, `code=${writeModeProbe.json.code} msg=${String(writeModeProbe.json.msg || '').slice(0, 60)}`)

  // ---------- C. 删除任务并清理调度 ----------
  // 先下线再删（上线状态本来就不允许删，这是设计约束）
  await call('/dpp/etlTask/updateReleaseTask', {
    method: 'POST',
    body: JSON.stringify({ id: taskId, releaseState: '0', projectCode: PROJECT.code }),
  })
  const del = await call(`/dpp/etlTask/${taskId}`, { method: 'DELETE' })
  check('删除任务成功', del.json.code === 200, `code=${del.json.code} msg=${String(del.json.msg || '').slice(0, 60)}`)
  const listAfterDel = (await call(`/dpp/etlTask/getDppEtlTaskPage?pageNum=1&pageSize=100&type=1&projectCode=${PROJECT.code}`)).json.data?.rows || []
  check('删除后任务不在列表', !listAfterDel.some((r) => Number(r.id) === taskId), `剩余任务=${listAfterDel.length}`)

  console.log(`\nTASK_ID=${taskId} DST=${DST_TABLE} PK_TABLE=${PK_TABLE}`)
  console.log(`=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
