/**
 * 验证「加工配置能存进 draft_json 并在编辑时读回」：
 * 建任务(draftJson 带 processConfig) → 读回 → 更新 draftJson → 再读回 → 清理
 */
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
  const ds = dsList.find((d) => d.id === DS_ID)
  const cfg = JSON.parse(ds.datasourceConfig || '{}')
  const stamp = Date.now().toString().slice(-6)

  const processConfig = {
    sourceTable: 'ods_app_customers',
    targetMode: 'new',
    targetTable: 'dwd_cfg_probe',
    distinct: true,
    fields: [
      { key: 'a', enabled: true, sourceName: 'customer_id111', targetName: 'customer_id', kind: 'plain' },
      { key: 'b', enabled: true, sourceName: 'full_name', targetName: 'full_name', kind: 'coalesce', nullDefault: '-' },
    ],
  }
  const draftJson = JSON.stringify({ processConfig })

  const baseCfg = {
    name: `cfg_probe_${stamp}`, type: '3', catCode: 'A01',
    projectId: PROJECT.id, projectCode: Number(PROJECT.code),
    personCharge: '1', contactNumber: '15888888888', description: '配置回填验证',
    executionType: 'PARALLEL', crontab: '0 0 0 1 1 ? 2099', scheduler: 'QUARTZ', actuator: 'JDBC',
  }
  const nodeCode = Number(String(Date.now()) + '961')
  const node = {
    code: nodeCode, name: baseCfg.name, taskType: 'SQL', componentType: '1', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      sql: 'SELECT 1;', sqlType: 1, taskType: 'SQL', componentType: 51, taskPriority: 'MEDIUM',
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

  const draft = await call('/dpp/etlTask/createEtlTaskFront', {
    method: 'POST',
    body: JSON.stringify({ ...baseCfg, draftJson }),
  })
  const taskId = draft.json.data?.id
  const taskCode = draft.json.data?.code
  check('创建草稿（带 processConfig）', !!taskId, `id=${taskId}`)
  if (!taskId) process.exit(1)

  const g1 = (await call(`/dpp/etlTask/updateQuery/${taskId}`)).json.data || {}
  check('读回 draft_json 含 processConfig', String(g1.draftJson || '').includes('processConfig'), String(g1.draftJson || '').slice(0, 80))

  await call('/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(taskId), code: taskCode, version: 1, releaseState: '0', draftJson,
      locations: [{ taskCode: nodeCode, x: 0, y: 0 }],
      taskRelationJson: JSON.stringify([
        { name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: nodeCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
      ]),
      taskDefinitionList: JSON.stringify([node]),
    }),
  })
  const g2 = (await call(`/dpp/etlTask/updateQuery/${taskId}`)).json.data || {}
  check('提交节点后 draft_json 仍在', String(g2.draftJson || '').includes('processConfig'))

  // 模拟「编辑后保存」：改一个字段再写回
  const updatedConfig = { ...processConfig, targetTable: 'dwd_cfg_probe_v2' }
  const updatedDraft = JSON.stringify({ processConfig: updatedConfig })
  const upd = await call('/dpp/etlTask/updateProcessDefinition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(taskId), code: taskCode, version: 1, draftJson: updatedDraft,
      locations: [{ taskCode: nodeCode, x: 0, y: 0 }],
      taskRelationJson: JSON.stringify([
        { name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: nodeCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} },
      ]),
      taskDefinitionList: JSON.stringify([node]),
    }),
  })
  check('编辑保存成功', upd.json.code === 200, `code=${upd.json.code}`)
  const g3 = (await call(`/dpp/etlTask/updateQuery/${taskId}`)).json.data || {}
  check('编辑后 draft_json 已更新', String(g3.draftJson || '').includes('dwd_cfg_probe_v2'), String(g3.draftJson || '').slice(0, 120))

  await call(`/dpp/etlTask/${taskId}`, { method: 'DELETE' })
  console.log(`\nTASK_ID=${taskId}（已删除）`)
  console.log(`=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
