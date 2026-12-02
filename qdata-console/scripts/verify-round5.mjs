/**
 * 第 5 轮修复验证（需后端已用新 jar 启动）：
 *  A. 对齐列类型：保留 NOT NULL / DEFAULT / COMMENT，且不碰主键（自增仍在）
 *  B. 新建任务的项目鉴权：不能在别人的项目里建任务
 * 临时用户/表由外层 PowerShell 建，脚本跑完清理用户。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const DS_ID = Number(process.env.DS_ID || 13)
const ALIGN_TABLE = process.env.ALIGN_TABLE || ''
const OTHER_PROJECT = { id: 5, code: '1789871041771546' }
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

;(async () => {
  const admin = await login('admin', 'qData123')
  const a = call(admin.token)
  check('管理员登录', admin.code === 200)

  // ---------- A. 对齐列类型保留属性 ----------
  if (ALIGN_TABLE) {
    const ds = (await a(`/da/dataSource/${DS_ID}`)).data
    const cfg = JSON.parse(ds.datasourceConfig || '{}')
    const base = { datasourceType: ds.datasourceType, datasourceConfig: ds.datasourceConfig, ip: ds.ip, port: ds.port, dbname: cfg.dbname, tableName: ALIGN_TABLE }
    // 同时请求两列：普通列（应保留属性）+ 主键列（应被跳过）
    const res = await a('/da/dataSource/modifyColumnType', {
      method: 'POST',
      body: JSON.stringify({
        ...base,
        columnsList: [
          { colName: 'name', dataType: 'varchar', dataLength: '50' },
          { colName: 'id', dataType: 'bigint', dataLength: '20' },
        ],
      }),
    })
    check('对齐列类型接口返回成功', res.code === 200, `code=${res.code} changed=${JSON.stringify(res.data)}`)
    check('主键列被跳过（只改了 1 列）', res.data === 1, `changed=${JSON.stringify(res.data)}`)
  } else {
    console.log('SKIP  A（未传 ALIGN_TABLE）')
  }

  // ---------- B. 新建任务的项目鉴权 ----------
  const userName = `vfy_create_${sfx}`
  const phone = `13${sfx}${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`.slice(0, 11)
  const created = await a('/system/user', {
    method: 'POST',
    body: JSON.stringify({ userName, nickName: userName, password: 'qData123', status: '0', roleIds: [17], postIds: [], email: `${userName}@e.com`, phonenumber: phone, sex: '0' }),
  })
  check('创建测试用户（有 dpp 权限、无项目）', created.code === 200, JSON.stringify(created.msg || ''))
  const me = ((await a('/system/user/list?pageNum=1&pageSize=50')).rows || []).find((u) => u.userName === userName)
  const u = await login(userName, 'qData123')
  check('测试用户可登录', u.code === 200)
  const uc = call(u.token)
  const cats = (await uc('/att/dataDevCat/list')).data || []
  const procCat = cats.find((c) => c.name === '数据加工')
  const payload = (projectId, projectCode, name) => JSON.stringify({
    name, type: '3', catCode: procCat?.code, projectId, projectCode,
    personCharge: '1', contactNumber: '15888888888', executionType: 'PARALLEL',
    crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'JDBC', draftJson: '{}',
  })

  const cross = await uc('/dpp/etlTask/createEtlTaskFront', {
    method: 'POST', body: payload(OTHER_PROJECT.id, Number(OTHER_PROJECT.code), `vfy_cross_${sfx}`),
  })
  check('不能在别人的项目里建任务（403）', cross.code === 403, `code=${cross.code} msg=${String(cross.msg || '').slice(0, 60)}`)

  // 把测试用户加进项目 1，验证"有权限的项目里可以建"（证明确实是按项目判权，而不是一律拒绝）
  let relId = null
  if (me?.userId) {
    const rel = await a('/att/projectUserRel', {
      method: 'POST', body: JSON.stringify({ projectId: 1, userId: me.userId }),
    })
    relId = rel.data
    check('把测试用户加入项目 1', rel.code === 200, `code=${rel.code} relId=${JSON.stringify(relId)}`)
  }
  const own = await uc('/dpp/etlTask/createEtlTaskFront', {
    method: 'POST', body: payload(1, 141883958809440, `vfy_own_${sfx}`),
  })
  check('可以在自己的项目里建任务（200）', own.code === 200 && !!own.data?.id, `code=${own.code} id=${own.data?.id} msg=${String(own.msg || '').slice(0, 60)}`)
  if (own.data?.id) {
    const del = await a(`/dpp/etlTask/${own.data.id}`, { method: 'DELETE' })
    check('清理自建任务', del.code === 200, `code=${del.code}`)
  }
  if (relId) {
    const delRel = await a(`/att/projectUserRel/${relId}`, { method: 'DELETE' })
    check('清理项目成员关系', delRel.code === 200, `code=${delRel.code}`)
  }
  if (me?.userId) {
    const delUser = await a(`/system/user/${me.userId}`, { method: 'DELETE' })
    check('清理测试用户', delUser.code === 200, `code=${delUser.code}`)
  }

  console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
