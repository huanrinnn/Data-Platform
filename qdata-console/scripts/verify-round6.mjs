/**
 * 第 6 轮修复验证（需后端已用新 jar 启动）：
 *  1. 创建接口带「已有任务 id」时不能绕过归属校验（自己有权限的项目 + 别人项目的任务 id）
 *  2. 实例日志 / 实例删除 也要按实例所属任务做项目校验
 *
 * 需要：admin 在"项目 5（只有 admin 在里面）"建一个可执行任务，并产生一个实例。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const DS_ID = 13
const OWN = { id: 1, code: '141883958809440' }
const OTHER = { id: 5, code: '1789871041771546' }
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

  // ---------- 准备：admin 在项目 5 建一个任务并跑出实例 ----------
  const cats = (await a('/att/dataDevCat/list')).data || []
  const procCat = cats.find((c) => c.name === '数据加工')
  const dsList = (await a(`/da/dataSource/dpp/list?pageNum=1&pageSize=100&projectCode=${OTHER.code}`)).data?.rows || []
  const ds = dsList.find((d) => d.id === DS_ID) || (await a(`/da/dataSource/${DS_ID}`)).data
  const dsCfg = JSON.parse(ds.datasourceConfig || '{}')
  const taskName = `vfy_scope5_${sfx}`
  const nodeCode = Number(String(Date.now()).slice(-10) + '4')
  const node = {
    code: nodeCode, name: '越权验证 SQL', taskType: 'SQL', componentType: '1', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: OTHER.id, projectCode: Number(OTHER.code),
    taskParams: {
      sql: 'SELECT 1 AS ok;', sqlType: 0, taskType: 'SQL', componentType: 51, taskPriority: 'MEDIUM',
      datasourceId: DS_ID, typaCode: ds.datasourceType,
      datasources: { ip: ds.ip, port: ds.port, dbname: dsCfg.dbname, datasourceId: DS_ID, datasource_id: DS_ID, datasourceType: ds.datasourceType, datasourceConfig: ds.datasourceConfig },
      failRetryTimes: 0, failRetryInterval: 1, delayTime: 0, localParams: [], segm: '', limit: 100, displayRows: 5,
    },
  }
  const baseCfg = {
    name: taskName, type: '3', catCode: procCat?.code,
    projectId: OTHER.id, projectCode: Number(OTHER.code), personCharge: '1', contactNumber: '15888888888',
    executionType: 'PARALLEL', crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'JDBC',
  }
  const draft = await a('/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify({ ...baseCfg, draftJson: '{}' }) })
  const otherTaskId = draft.data?.id
  check('admin 在项目 5 建任务', !!otherTaskId, `id=${otherTaskId}`)
  await a('/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(otherTaskId), code: draft.data?.code, version: 1, releaseState: '0',
      locations: [{ taskCode: nodeCode, x: 0, y: 0 }],
      taskRelationJson: JSON.stringify([{ name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: nodeCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} }]),
      taskDefinitionList: JSON.stringify([node]),
    }),
  })
  await a(`/dpp/etlTask/startDppEtlTask/${otherTaskId}`, { method: 'PUT' })
  let instance = null
  for (let i = 0; i < 15; i++) {
    await sleep(2000)
    const list = await a(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=5&taskId=${otherTaskId}`)
    instance = (list.data?.rows || [])[0]
    if (instance && ['5', '6', '7', '9', '13'].includes(String(instance.status))) break
  }
  check('项目 5 的任务跑出实例', !!instance?.id, `instanceId=${instance?.id} status=${instance?.status}`)

  // ---------- 测试用户：加入项目 1 ----------
  const userName = `vfy_scope_${sfx}`
  const phone = `13${sfx}${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`.slice(0, 11)
  await a('/system/user', {
    method: 'POST',
    body: JSON.stringify({ userName, nickName: userName, password: 'qData123', status: '0', roleIds: [17], postIds: [], email: `${userName}@e.com`, phonenumber: phone, sex: '0' }),
  })
  const me = ((await a('/system/user/list?pageNum=1&pageSize=50')).rows || []).find((u) => u.userName === userName)
  const rel = await a('/att/projectUserRel', { method: 'POST', body: JSON.stringify({ projectId: OWN.id, userId: me?.userId }) })
  check('测试用户加入项目 1', rel.code === 200, `code=${rel.code}`)
  const u = await login(userName, 'qData123')
  const uc = call(u.token)
  check('测试用户可登录', u.code === 200)

  // ---------- 1) 创建接口带已有任务 id ----------
  const before = (await a(`/dpp/etlTask/${otherTaskId}`)).data
  const hijack = await uc('/dpp/etlTask/createProcessDefinitionEx', {
    method: 'POST',
    body: JSON.stringify({
      id: String(otherTaskId), name: `HACKED_${sfx}`, type: '3', catCode: procCat?.code,
      projectId: OWN.id, projectCode: Number(OWN.code), // 报"自己有权限的项目"
      personCharge: '1', contactNumber: '15888888888', executionType: 'PARALLEL',
      crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'JDBC',
      taskDefinitionList: JSON.stringify([node]), taskRelationJson: '[]', locations: [],
    }),
  })
  check('带别人项目任务 id 的"创建"被拒（403）', hijack.code === 403, `code=${hijack.code} msg=${String(hijack.msg || '').slice(0, 60)}`)
  const after = (await a(`/dpp/etlTask/${otherTaskId}`)).data
  check('原任务未被篡改', after?.name === before?.name, `before=${before?.name} after=${after?.name}`)

  // ---------- 2) 实例日志 / 删除 ----------
  if (instance?.id) {
    const logRes = await uc(`/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${instance.id}`)
    check('跨项目读实例日志被拒（403）', logRes.code === 403, `code=${logRes.code} msg=${String(logRes.msg || '').slice(0, 40)}`)
    const delRes = await uc(`/dpp/etlTaskInstance/${instance.id}`, { method: 'DELETE' })
    check('跨项目删实例被拒（403）', delRes.code === 403, `code=${delRes.code} msg=${String(delRes.msg || '').slice(0, 40)}`)
    const ownLog = await a(`/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${instance.id}`)
    check('本项目（admin）仍能读日志', ownLog.code === 200, `code=${ownLog.code}`)
  }

  // ---------- 清理 ----------
  if (otherTaskId) {
    // 先下线再删（执行会自动上线）
    await a('/dpp/etlTask/updateReleaseJobTask', { method: 'POST', body: JSON.stringify({ id: String(otherTaskId), releaseState: '0' }) })
    const del = await a(`/dpp/etlTask/${otherTaskId}`, { method: 'DELETE' })
    console.log(`CLEANUP task=${otherTaskId} deleteCode=${del.code}`)
  }
  if (rel.data) await a(`/att/projectUserRel/${rel.data}`, { method: 'DELETE' })
  if (me?.userId) await a(`/system/user/${me.userId}`, { method: 'DELETE' })
  console.log(`CLEANUP user=${me?.userId}`)

  console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
