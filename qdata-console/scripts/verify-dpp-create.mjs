/**
 * 端到端验证「新增数据源」「新增任务」，payload 与前端 form 完全一致。
 * 创建后立即删除，不留脏数据。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT = { id: 1, code: '141883958809440', name: '默认项目组' }
/** 目标库用本机 MySQL，让连接校验能真实通过 */
const TARGET_DB = { username: 'root', password: 'o5KjnPYxswsiURZHCPwd', dbname: 'qdata', ip: '127.0.0.1', port: 3306 }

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
    const text = await r.text()
    try { return { status: r.status, json: JSON.parse(text) } } catch { return { status: r.status, json: { __raw: text.slice(0, 300) } } }
  }

  const stamp = Date.now().toString().slice(-6)
  let fails = 0
  const check = (label, ok, detail = '') => {
    if (!ok) fails++
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`)
  }

  // ---------- 0) 先清掉历史遗留的 e2e_* 数据源 ----------
  const leftovers = await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=100&projectCode=${PROJECT.code}`)
  for (const row of (leftovers.json.data?.rows || []).filter((r) => /^e2e_/.test(r.datasourceName || ''))) {
    const del = await call(`/da/dataSource/${row.id}/1`, { method: 'DELETE' })
    console.log(`  预清理 ${row.id} ${row.datasourceName} -> code=${del.json.code}`)
  }

  // ---------- 1) 新增数据源（与前端 buildPayload 完全一致） ----------
  const dsName = `e2e_ds_${stamp}`
  const dsPayload = {
    datasourceName: dsName,
    datasourceType: 'MySql',
    datasourceConfig: JSON.stringify({
      username: TARGET_DB.username,
      password: TARGET_DB.password,
      dbname: TARGET_DB.dbname,
      sid: undefined,
    }),
    ip: TARGET_DB.ip,
    port: TARGET_DB.port,
    description: 'e2e',
    validFlag: true,
    skipConnectionValidation: false,
    projectList: [
      {
        projectId: PROJECT.id,
        projectCode: PROJECT.code,
        projectName: PROJECT.name,
        datasourceName: dsName,
        validFlag: true,
        dppAssigned: true,
      },
    ],
  }
  const dsRes = await call('/da/dataSource', { method: 'POST', body: JSON.stringify(dsPayload) })
  // 后端创建成功时 data 不含 id，只能按名称回查
  const listAfterCreate = await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=100&projectCode=${PROJECT.code}`)
  const createdRow = (listAfterCreate.json.data?.rows || []).find((r) => r.datasourceName === dsName)
  const dsId = createdRow?.id
  check('新增数据源成功', dsRes.json.code === 200 && !!dsId, `code=${dsRes.json.code} msg=${dsRes.json.msg || ''} id=${dsId ?? '-'}`)

  if (dsId) {
    const list = await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=100&projectCode=${PROJECT.code}`)
    const hit = (list.json.data?.rows || []).find((r) => String(r.id) === String(dsId))
    check('新数据源出现在研发侧列表', !!hit, hit ? `validFlag=${hit.validFlag}` : '未命中')
    check('新数据源默认启用', hit?.validFlag === true, `validFlag=${hit?.validFlag}`)
    const del = await call(`/da/dataSource/${dsId}/1`, { method: 'DELETE' })
    check('清理数据源', del.json.code === 200, `code=${del.json.code}`)
  }

  // ---------- 2) 新增任务（与前端 submitCreateTask 完全一致） ----------
  for (const [label, type, actuator] of [
    ['集成任务', '1', 'DATAX'],
    ['开发任务', '3', 'JDBC'],
  ]) {
    const taskName = `e2e_task_${type}_${stamp}`
    const taskPayload = {
      name: taskName,
      type,
      catCode: 'A01',
      projectId: PROJECT.id,
      projectCode: Number(PROJECT.code),
      personCharge: '1',
      contactNumber: '15888888888',
      description: 'e2e',
      executionType: 'PARALLEL',
      crontab: '0 0 2 * * ?',
      scheduler: 'QUARTZ',
      actuator,
      draftJson: '{}',
    }
    const res = await call('/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify(taskPayload) })
    const created = res.json.data
    check(`新增${label}成功（草稿态）`, res.json.code === 200 && !!created?.id, `code=${res.json.code} id=${created?.id ?? '-'} status=${created?.status ?? '-'}`)
    if (created?.id) {
      const list = await call(`/dpp/etlTask/getDppEtlTaskPage?pageNum=1&pageSize=100&type=${type}&projectCode=${PROJECT.code}`)
      const hit = (list.json.data?.rows || []).find((r) => String(r.id) === String(created.id))
      check(`新增${label}出现在列表`, !!hit, hit ? `status=${hit.status} cron=${hit.cronExpression}` : '未命中')
      const del = await call(`/dpp/etlTask/${created.id}`, { method: 'DELETE' })
      check(`清理${label}`, del.json.code === 200, `code=${del.json.code}`)
    }
  }

  // ---------- 3) 密码过短时的报错是否被正确拦截（前端已校验，后端会返回误导文案） ----------
  const shortPwd = {
    ...dsPayload,
    datasourceName: `e2e_bad_${stamp}`,
    datasourceConfig: JSON.stringify({ username: 'root', password: 'x', dbname: 'qdata_e2e_bad' }),
    skipConnectionValidation: true,
  }
  const bad = await call('/da/dataSource', { method: 'POST', body: JSON.stringify(shortPwd) })
  check('短密码被后端拒绝（前端已有同等校验）', bad.json.code !== 200, `code=${bad.json.code} msg=${String(bad.json.msg).slice(0, 40)}`)

  console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
