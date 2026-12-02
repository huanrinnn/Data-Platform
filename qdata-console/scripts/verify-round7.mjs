/**
 * 第 7 轮修复验证（需后端已用新 jar 启动）：
 *  1. 只有 add 权限的用户不能借"创建接口 + 已有 id"改任务（403），但仍能新建（200）
 *  2. projectId 与 projectCode 不一致 → 400
 *  3. 执行日志里的数据源口令被打码
 *  （DEFAULT 表达式误判由外层 MySQL 检查）
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const DS_ID = 13
const OWN = { id: 1, code: '141883958809440' }
const OTHER = { id: 5, code: '1789871041771546' }
const ADDONLY_ROLE_ID = Number(process.env.ADDONLY_ROLE_ID || 0)
const sfx = String(Date.now()).slice(-6)

import net from 'node:net'

let fails = 0
const check = (label, ok, detail = '') => {
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`)
}

function redisCmd(...args) {
  const payload = `*${args.length}\r\n` + args.map((a) => `$${Buffer.byteLength(a)}\r\n${a}\r\n`).join('')
  const auth = `*2\r\n$4\r\nAUTH\r\n$${Buffer.byteLength(PW)}\r\n${PW}\r\n`
  return new Promise((res, rej) => {
    const s = net.connect(16379, '127.0.0.1')
    let buf = Buffer.alloc(0)
    let sent = false
    s.setTimeout(5000)
    s.on('connect', () => s.write(auth))
    s.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk])
      const text = buf.toString()
      if (!sent) { if (text.includes('+OK')) { sent = true; buf = Buffer.alloc(0); s.write(payload) } return }
      const headerEnd = text.indexOf('\r\n')
      if (headerEnd < 0) return
      const m = text.slice(0, headerEnd).match(/^\$(-?\d+)$/)
      if (!m) { s.end(); res(text.slice(0, headerEnd)); return }
      const len = Number(m[1])
      if (len < 0) { s.end(); res(null); return }
      if (Buffer.byteLength(text) >= headerEnd + 2 + len + 2) { s.end(); res(text.slice(headerEnd + 2, headerEnd + 2 + len)) }
    })
    s.on('timeout', () => { s.destroy(); rej(new Error('redis timeout')) })
    s.on('error', rej)
  })
}

async function login(username, password) {
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  const code = cap.captchaEnabled ? String((await redisCmd('GET', `captcha_codes:${cap.uuid}`)) || '').replace(/^"|"$/g, '') : ''
  return (await (await fetch(`${BASE}/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, code, uuid: cap.uuid }),
  })).json())
}

const call = (token) => async (path, init = {}) => {
  const r = await fetch(BASE + path, { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'accept-language': 'zh_CN' }, ...init })
  const t = await r.text()
  try { return JSON.parse(t) } catch { return { __raw: t.slice(0, 300) } }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

;(async () => {
  const admin = await login('admin', 'qData123')
  const a = call(admin.token)
  check('管理员登录', admin.code === 200)

  // admin 在项目 1 建一个任务（供"只读+新增"用户尝试越权修改）
  const cats = (await a('/att/dataDevCat/list')).data || []
  const procCat = cats.find((c) => c.name === '数据加工')
  const nodeCode = Number(String(Date.now()).slice(-10) + '5')
  const ds = (await a(`/da/dataSource/${DS_ID}`)).data
  const dsCfg = JSON.parse(ds.datasourceConfig || '{}')
  const node = {
    code: nodeCode, name: '验证 SQL', taskType: 'SQL', componentType: '1', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: OWN.id, projectCode: Number(OWN.code),
    taskParams: {
      sql: 'SELECT 1 AS ok;', sqlType: 0, taskType: 'SQL', componentType: 51, taskPriority: 'MEDIUM',
      datasourceId: DS_ID, typaCode: ds.datasourceType,
      datasources: { ip: ds.ip, port: ds.port, dbname: dsCfg.dbname, datasourceId: DS_ID, datasource_id: DS_ID, datasourceType: ds.datasourceType, datasourceConfig: ds.datasourceConfig },
      failRetryTimes: 0, failRetryInterval: 1, delayTime: 0, localParams: [], segm: '', limit: 100, displayRows: 5,
    },
  }
  const baseCfg = {
    name: `vfy_addonly_target_${sfx}`, type: '3', catCode: procCat?.code,
    projectId: OWN.id, projectCode: Number(OWN.code), personCharge: '1', contactNumber: '15888888888',
    executionType: 'PARALLEL', crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'JDBC',
  }
  const draft = await a('/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify({ ...baseCfg, draftJson: '{}' }) })
  const targetTaskId = draft.data?.id
  await a('/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(targetTaskId), code: draft.data?.code, version: 1, releaseState: '0',
      locations: [{ taskCode: nodeCode, x: 0, y: 0 }],
      taskRelationJson: JSON.stringify([{ name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: nodeCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} }]),
      taskDefinitionList: JSON.stringify([node]),
    }),
  })
  check('admin 建出被保护的任务', !!targetTaskId, `id=${targetTaskId}`)

  // ---------- 只有 add 权限的用户 ----------
  const userName = `vfy_addonly_${sfx}`
  const phone = `13${sfx}${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`.slice(0, 11)
  const created = await a('/system/user', {
    method: 'POST',
    body: JSON.stringify({ userName, nickName: userName, password: 'qData123', status: '0', roleIds: [ADDONLY_ROLE_ID], postIds: [], email: `${userName}@e.com`, phonenumber: phone, sex: '0' }),
  })
  check('创建 add-only 用户', created.code === 200, String(created.msg || ''))
  const me = ((await a('/system/user/list?pageNum=1&pageSize=50')).rows || []).find((u) => u.userName === userName)
  const rel = await a('/att/projectUserRel', { method: 'POST', body: JSON.stringify({ projectId: OWN.id, userId: me?.userId }) })
  check('add-only 用户加入项目 1', rel.code === 200, `code=${rel.code}`)
  const u = await login(userName, 'qData123')
  const uc = call(u.token)
  check('add-only 用户登录', u.code === 200)

  const hijack = await uc('/dpp/etlTask/createProcessDefinitionEx', {
    method: 'POST',
    body: JSON.stringify({
      id: String(targetTaskId), name: `HACKED_${sfx}`, type: '3', catCode: procCat?.code,
      projectId: OWN.id, projectCode: Number(OWN.code),
      personCharge: '1', contactNumber: '15888888888', executionType: 'PARALLEL',
      crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'JDBC',
      taskDefinitionList: JSON.stringify([node]), taskRelationJson: '[]', locations: [],
    }),
  })
  check('只有 add 权限时改已有任务被拒（403）', hijack.code === 403, `code=${hijack.code} msg=${String(hijack.msg || '').slice(0, 50)}`)
  const still = (await a(`/dpp/etlTask/${targetTaskId}`)).data
  check('目标任务未被改名', still?.name === baseCfg.name, `name=${still?.name}`)

  // 同一用户"新建"仍应成功（证明拦的是更新分支，不是整个接口）
  const newDraft = await uc('/dpp/etlTask/createEtlTaskFront', {
    method: 'POST',
    body: JSON.stringify({ ...baseCfg, name: `vfy_addonly_new_${sfx}`, draftJson: '{}' }),
  })
  check('同一用户新建任务仍可成功（200）', newDraft.code === 200 && !!newDraft.data?.id, `code=${newDraft.code} id=${newDraft.data?.id}`)
  if (newDraft.data?.id) await a(`/dpp/etlTask/${newDraft.data.id}`, { method: 'DELETE' })

  // ---------- projectId / projectCode 不一致 ----------
  // 用"项目 1 的 id + 项目 4 的编码"：两个都真实存在，才能测出"不一致"分支
  const mismatch = await uc('/dpp/etlTask/createEtlTaskFront', {
    method: 'POST',
    body: JSON.stringify({ ...baseCfg, name: `vfy_mismatch_${sfx}`, projectId: OWN.id, projectCode: 1787669923790149, draftJson: '{}' }),
  })
  check('projectId 与 projectCode 指向不同项目被拒（400）', mismatch.code === 400, `code=${mismatch.code} msg=${String(mismatch.msg || '').slice(0, 60)}`)

  // 编码不存在（项目 5 已删除）也应被拒
  const missingCode = await uc('/dpp/etlTask/createEtlTaskFront', {
    method: 'POST',
    body: JSON.stringify({ ...baseCfg, name: `vfy_missing_code_${sfx}`, projectId: OWN.id, projectCode: Number(OTHER.code), draftJson: '{}' }),
  })
  check('不存在的项目编码被拒（400）', missingCode.code === 400, `code=${missingCode.code} msg=${String(missingCode.msg || '').slice(0, 60)}`)

  // ---------- 执行日志脱敏 ----------
  await a(`/dpp/etlTask/startDppEtlTask/${targetTaskId}`, { method: 'PUT' })
  let instance = null
  for (let i = 0; i < 15; i++) {
    await sleep(2000)
    const list = await a(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=5&taskId=${targetTaskId}`)
    instance = (list.data?.rows || [])[0]
    if (instance && ['5', '6', '7', '9', '13'].includes(String(instance.status))) break
  }
  const logRes = await a(`/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${instance?.id}`)
  const logText = String(logRes.data?.log || '')
  const cipher = String(dsCfg.password || '')
  check('执行日志能取到', logText.length > 0, `len=${logText.length}`)
  // 日志里的嵌套 JSON 是转义过的（\"password\"），正则要容忍反斜杠
  check('日志里出现打码后的 password', /\\?"password\\?"\s*:\s*\\?"\*{6}\\?"/.test(logText), '')
  check('日志里不含数据源密文', !!cipher && !logText.includes(cipher), `cipher=${cipher.slice(0, 8)}…`)
  const snippet = (logText.match(/Initialize sql task parameter[^\n]{0,260}/) || [''])[0]
  console.log('LOG_SNIPPET: ' + snippet.replace(/\s+/g, ' '))

  // ---------- 清理 ----------
  await a('/dpp/etlTask/updateReleaseJobTask', { method: 'POST', body: JSON.stringify({ id: String(targetTaskId), releaseState: '0' }) })
  const del = await a(`/dpp/etlTask/${targetTaskId}`, { method: 'DELETE' })
  console.log(`CLEANUP task=${targetTaskId} deleteCode=${del.code}`)
  if (rel.data) await a(`/att/projectUserRel/${rel.data}`, { method: 'DELETE' })
  if (me?.userId) await a(`/system/user/${me.userId}`, { method: 'DELETE' })
  console.log(`CLEANUP user=${me?.userId} role=${ADDONLY_ROLE_ID}`)

  console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
