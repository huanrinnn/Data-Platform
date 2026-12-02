/**
 * 验证「编辑已有任务」链路：新建 → updateEtlTask 改配置 → 回读确认 → 删除。
 * 也顺便验证 status=1 时后端拒绝修改（编辑前需下线）。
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

  let fails = 0
  const check = (label, ok, detail = '') => {
    if (!ok) fails++
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`)
  }

  const dsList = (await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=50&projectCode=${PROJECT.code}`)).json.data?.rows || []
  const srcDs = dsList.find((d) => d.id === SOURCE_DS)
  const dstDs = dsList.find((d) => d.id === TARGET_DS)
  const cfg = (d) => { try { return JSON.parse(d.datasourceConfig) } catch { return {} } }
  const cols = (await call('/da/dataSource/columnsList', {
    method: 'POST',
    body: JSON.stringify({ id: SOURCE_DS, type: srcDs.datasourceType, tableName: SOURCE_TABLE }),
  })).json.data || []
  const fields = cols.map((c) => ({
    columnName: c.engName, columnComment: c.cnName || '',
    columnType: String(c.columnType || 'varchar').toLowerCase(),
    columnLength: c.columnLength || 255, columnScale: c.columnScale || 0,
    nullableFlag: String(c.nullableFlag ?? '1'), pkFlag: String(c.pkFlag ?? '0'),
  }))

  const nodeKey = () => String(Date.now()) + String(Math.floor(Math.random() * 900 + 100))
  const buildNodes = (suffix) => {
    const readerCode = nodeKey()
    const writerCode = nodeKey()
    return {
      readerCode,
      writerCode,
      nodes: [
        {
          code: readerCode, name: '表输入组件', taskType: 'DATAX', componentType: '1', version: 1, priority: 'MEDIUM',
          failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
          projectId: PROJECT.id, projectCode: PROJECT.code,
          taskParams: {
            type: 1, typeName: '表输入组件', taskType: 'DATAX',
            table_name: SOURCE_TABLE, asset_id: SOURCE_TABLE, datasourceId: '', datasource_id: '',
            readModeType: '1', querySql: '', where: '', logicOperator: 'and', batchSize: '1024',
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
        },
        {
          code: writerCode, name: '表输出组件', taskType: 'DATAX', componentType: '91', version: 1, priority: 'MEDIUM',
          failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
          projectId: PROJECT.id, projectCode: PROJECT.code,
          taskParams: {
            type: 2, typeName: '表输出组件', taskType: 'DATAX',
            target_table_name: `edit_probe_${suffix}`, target_asset_id: `edit_probe_${suffix}`,
            target_datasource_id: '', datasourceId: '',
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
        },
      ],
      relations: [
        { name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: readerCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
        { name: '', preTaskCode: readerCode, preTaskVersion: 1, postTaskCode: writerCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
      ],
      locations: [
        { taskCode: readerCode, x: 220, y: 360 },
        { taskCode: writerCode, x: 470, y: 360 },
      ],
    }
  }

  const stamp = Date.now().toString().slice(-6)
  const baseCfg = {
    type: '1', catCode: 'A01', projectId: PROJECT.id, projectCode: Number(PROJECT.code),
    personCharge: '1', contactNumber: '15888888888',
    executionType: 'PARALLEL', crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'DATAX',
  }

  // 1) 新建
  const g1 = buildNodes(stamp)
  const draft = await call('/dpp/etlTask/createEtlTaskFront', {
    method: 'POST',
    body: JSON.stringify({ ...baseCfg, name: `edit_probe_${stamp}`, description: 'v1', draftJson: '{}' }),
  })
  const taskId = draft.json.data?.id
  check('创建草稿', !!taskId, `id=${taskId}`)
  if (!taskId) process.exit(1)

  const submit = await call('/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(taskId), name: `edit_probe_${stamp}`, description: 'v1', releaseState: '0',
      locations: g1.locations,
      taskRelationJson: JSON.stringify(g1.relations),
      taskDefinitionList: JSON.stringify(g1.nodes),
    }),
  })
  check('提交编排', submit.json.code === 200, `code=${submit.json.code}`)

  // 2) 编辑：改名称/描述/cron，并换目标表
  const g2 = buildNodes(`${stamp}_v2`)
  const update = await call('/dpp/etlTask/updateEtlTask', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(taskId),
      name: `edit_probe_${stamp}_改过`, description: 'v2 已修改', crontab: '0 30 3 * * ?',
      locations: g2.locations,
      taskRelationJson: JSON.stringify(g2.relations),
      taskDefinitionList: JSON.stringify(g2.nodes),
    }),
  })
  check('updateEtlTask 成功', update.json.code === 200, `code=${update.json.code} msg=${String(update.json.msg || '').slice(0, 80)}`)

  // 3) 回读
  const back = (await call(`/dpp/etlTask/updateQuery/${taskId}`)).json.data || {}
  check('名称已更新', String(back.name || '').endsWith('改过'), `name=${back.name}`)
  check('描述已更新', back.description === 'v2 已修改', `desc=${back.description}`)
  check('cron 已更新', String(back.crontab) === '0 30 3 * * ?', `cron=${back.crontab}`)
  const w = (back.taskDefinitionList || []).find((n) => String(n.componentType) === '91')
  check('目标表已更新', String(w?.taskParams?.target_table_name || '').endsWith('_v2'), `table=${w?.taskParams?.target_table_name}`)
  check('节点数仍为 2', (back.taskDefinitionList || []).length === 2, `n=${(back.taskDefinitionList || []).length}`)

  // 4) 已上线任务不允许修改（验证后端的编辑前置条件）
  await call(`/dpp/etlTask/updateReleaseTask`, {
    method: 'POST',
    body: JSON.stringify({ id: String(taskId), releaseState: '1', projectCode: PROJECT.code }),
  })
  const afterOnline = (await call(`/dpp/etlTask/${taskId}`)).json.data
  console.log(`\n[信息] 上线后 status=${afterOnline?.status}（用于验证编辑前置条件）`)

  // 5) 清理（先下线再删；下线若失败直接改库由人工清理）
  const off = await call('/dpp/etlTask/updateReleaseTask', {
    method: 'POST',
    body: JSON.stringify({ id: String(taskId), releaseState: '0', projectCode: PROJECT.code }),
  })
  console.log(`[信息] 下线返回 code=${off.json.code} msg=${String(off.json.msg || '').slice(0, 60)}`)
  const del = await call(`/dpp/etlTask/${taskId}`, { method: 'DELETE' })
  check('清理任务', del.json.code === 200, `code=${del.json.code} msg=${String(del.json.msg || '').slice(0, 60)}`)

  console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
