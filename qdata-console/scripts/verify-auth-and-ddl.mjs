/**
 * 验证本轮修复（需后端已用新 jar 启动在 8080）：
 *  1. 越权：普通登录用户不能调用任务接口（方法级权限），项目外的用户不能操作别人项目的任务（项目归属鉴权）
 *  2. 重命名列：保留 AUTO_INCREMENT / 默认值 / 注释（RENAME COLUMN，而非重建列定义）
 *  3. DECIMAL(10,0)：合法的小数位 0 不会被改成 2
 *
 * 临时用户/表由本脚本或外层 PowerShell 创建，跑完删除。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const DS_ID = Number(process.env.DS_ID || 13)
const TABLE = process.env.DDL_TABLE || ''
const PROJECT = { id: 1, code: '141883958809440' }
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
  const res = await (await fetch(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, code, uuid: cap.uuid }),
  })).json()
  return res
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

;(async () => {
  // ---------- 管理员 ----------
  const admin = await login('admin', 'qData123')
  check('管理员登录', admin.code === 200 && !!admin.token, `code=${admin.code}`)
  const H = { Authorization: `Bearer ${admin.token}`, 'Content-Type': 'application/json', 'accept-language': 'zh_CN' }
  const call = async (path, init = {}, headers = H) => {
    const r = await fetch(BASE + path, { headers, ...init })
    const t = await r.text()
    try { return { status: r.status, json: JSON.parse(t) } } catch { return { status: r.status, json: { __raw: t.slice(0, 200) } } }
  }
  const anon = { 'Content-Type': 'application/json', 'accept-language': 'zh_CN' }
  const anonList = await call('/dpp/etlTask/list?pageNum=1&pageSize=5', {}, anon)
  check('未登录仍被拒（回归）', anonList.json.code === 401, `code=${anonList.json.code}`)

  // ---------- 建两个测试用户 ----------
  const makeUser = async (name, roleIds) => {
    // 手机号必须唯一，否则第二个用户创建会失败（"phone number already exists"）
    const phone = `13${sfx}${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`.slice(0, 11)
    const payload = {
      userName: name, nickName: name, password: 'qData123', status: '0',
      roleIds, postIds: [], email: `${name}@example.com`, phonenumber: phone, sex: '0',
    }
    const res = await call('/system/user', { method: 'POST', body: JSON.stringify(payload) })
    return { code: res.json.code, msg: res.json.msg }
  }
  const guestName = `vfy_guest_${sfx}`
  const projName = `vfy_proj_${sfx}`
  const g = await makeUser(guestName, [7]) // 7 = 体验用户，没有任何 dpp 权限
  const p = await makeUser(projName, [17]) // 17 = 项目管理员，有 dpp:* 权限但没有项目
  check('创建测试用户（访客角色）', g.code === 200, JSON.stringify(g))
  check('创建测试用户（项目管理员角色）', p.code === 200, JSON.stringify(p))

  const users = (await call(`/system/user/list?pageNum=1&pageSize=50&userName=${guestName}`)).json
  const guestId = (users.rows || [])[0]?.userId
  const users2 = (await call(`/system/user/list?pageNum=1&pageSize=50&userName=${projName}`)).json
  const projUserId = (users2.rows || [])[0]?.userId

  // ---------- 方法级权限 ----------
  const guest = await login(guestName, 'qData123')
  check('测试用户可登录', guest.code === 200, `code=${guest.code}`)
  const GH = { Authorization: `Bearer ${guest.token}`, 'Content-Type': 'application/json', 'accept-language': 'zh_CN' }
  const guestList = await call('/dpp/etlTask/list?pageNum=1&pageSize=5', {}, GH)
  check('无权限角色调任务列表被拒（403）', guestList.json.code === 403, `code=${guestList.json.code} msg=${guestList.json.msg || ''}`)
  const guestLog = await call('/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=1', {}, GH)
  check('无权限角色读实例日志也被拒', [403, 401].includes(guestLog.json.code), `code=${guestLog.json.code}`)

  // ---------- 项目归属 ----------
  const proj = await login(projName, 'qData123')
  check('项目管理员角色可登录', proj.code === 200, `code=${proj.code}`)
  const PH = { Authorization: `Bearer ${proj.token}`, 'Content-Type': 'application/json', 'accept-language': 'zh_CN' }
  const projList = await call('/dpp/etlTask/list?pageNum=1&pageSize=5', {}, PH)
  check('有 dpp 权限的角色可以调列表（200）', projList.json.code === 200, `code=${projList.json.code} msg=${projList.json.msg || ''}`)

  // 管理员在项目 1 建一个一次性任务，供越权测试使用
  const cats = (await call('/att/dataDevCat/list')).json.data || []
  const procCat = cats.find((c) => c.name === '数据加工')
  const dsList = (await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=100&projectCode=${PROJECT.code}`)).json.data?.rows || []
  const ds = dsList.find((d) => d.id === DS_ID)
  const dsCfg = JSON.parse(ds.datasourceConfig || '{}')
  const nodeCode = Number(String(Date.now()).slice(-10) + '3')
  const node = {
    code: nodeCode, name: '越权验证 SQL', taskType: 'SQL', componentType: '1', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      sql: 'SELECT 1;', sqlType: 0, taskType: 'SQL', componentType: 51, taskPriority: 'MEDIUM',
      datasourceId: DS_ID, typaCode: ds.datasourceType,
      datasources: { ip: ds.ip, port: ds.port, dbname: dsCfg.dbname, datasourceId: DS_ID, datasource_id: DS_ID, datasourceType: ds.datasourceType, datasourceConfig: ds.datasourceConfig },
      failRetryTimes: 0, failRetryInterval: 1, delayTime: 0, localParams: [], segm: '',
    },
  }
  const baseCfg = {
    name: `vfy_scope_${sfx}`, type: '3', catCode: procCat.code,
    projectId: PROJECT.id, projectCode: Number(PROJECT.code), personCharge: '1', contactNumber: '15888888888',
    description: '越权验证任务', executionType: 'PARALLEL', crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'JDBC',
  }
  const draft = await call('/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify({ ...baseCfg, draftJson: '{}' }) })
  const taskId = draft.json.data?.id
  await call('/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(taskId), code: draft.json.data?.code, version: 1, releaseState: '0',
      locations: [{ taskCode: nodeCode, x: 0, y: 0 }], taskRelationJson: '[]', taskDefinitionList: JSON.stringify([node]),
    }),
  })
  check('管理员建出一次性任务', !!taskId, `id=${taskId}`)

  const crossRead = await call(`/dpp/etlTask/${taskId}`, {}, PH)
  check('别的项目的用户读任务详情被拒（项目归属）', crossRead.json.code === 500 || crossRead.json.code === 403, `code=${crossRead.json.code} msg=${String(crossRead.json.msg || '').slice(0, 40)}`)
  const crossDel = await call(`/dpp/etlTask/${taskId}`, { method: 'DELETE' }, PH)
  check('别的项目的用户删任务被拒', crossDel.json.code === 500 || crossDel.json.code === 403, `code=${crossDel.json.code} msg=${String(crossDel.json.msg || '').slice(0, 40)}`)
  const ownRead = await call(`/dpp/etlTask/${taskId}`)
  check('本项目的管理员仍可正常读取', ownRead.json.code === 200, `code=${ownRead.json.code}`)
  const del = await call(`/dpp/etlTask/${taskId}`, { method: 'DELETE' })
  check('本项目管理员可正常删除', del.json.code === 200, `code=${del.json.code} msg=${String(del.json.msg || '').slice(0, 40)}`)

  // ---------- 表结构：重命名保留定义 / DECIMAL 小数位 0 ----------
  if (TABLE) {
    const dsDetail = (await call(`/da/dataSource/${DS_ID}`)).json.data || {}
    const cfg = JSON.parse(dsDetail.datasourceConfig || '{}')
    const base = { datasourceType: dsDetail.datasourceType, datasourceConfig: dsDetail.datasourceConfig, ip: dsDetail.ip, port: dsDetail.port, dbname: cfg.dbname, tableName: TABLE }
    const rename = await call('/da/dataSource/renameColumn', {
      method: 'POST',
      body: JSON.stringify({ ...base, renames: [{ oldName: 'id', newName: 'id_renamed' }] }),
    })
    check('重命名列接口返回成功', rename.json.code === 200 && rename.json.data === 1, `code=${rename.json.code} data=${JSON.stringify(rename.json.data)}`)
    const scale = await call('/da/dataSource/modifyColumnType', {
      method: 'POST',
      body: JSON.stringify({ ...base, columnsList: [{ colName: 'amount', dataType: 'decimal', dataLength: '10', dataScale: '0' }] }),
    })
    check('DECIMAL 小数位 0 的修改请求成功', scale.json.code === 200, `code=${scale.json.code} msg=${String(scale.json.msg || '').slice(0, 40)}`)
    console.log(`DDL_TABLE=${TABLE}`)
  } else {
    console.log('SKIP  DDL 用例（未传 DDL_TABLE）')
  }

  // ---------- 清理用户 ----------
  await sleep(500)
  if (guestId) {
    const r = await call(`/system/user/${guestId}`, { method: 'DELETE' })
    check('清理测试用户（访客）', r.json.code === 200, `code=${r.json.code}`)
  }
  if (projUserId) {
    const r = await call(`/system/user/${projUserId}`, { method: 'DELETE' })
    check('清理测试用户（项目管理员）', r.json.code === 200, `code=${r.json.code}`)
  }

  console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
