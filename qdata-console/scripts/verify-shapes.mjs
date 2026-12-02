/**
 * 契约形状回归：验证「平铺 vs data 包裹」的处理对真实后端成立。
 * 需要后端 8080 与 Redis 16379 可用。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const REDIS = { host: '127.0.0.1', port: 16379, password: 'J98%FHF#9h@e88h9fre9' }

const CRLF = '\r\n'
const respCmd = (...parts) => `*${parts.length}${CRLF}` + parts.map((p) => `$${Buffer.byteLength(p)}${CRLF}${p}${CRLF}`).join('')

async function redisGet(key) {
  const net = await import('node:net')
  const cmd = (...p) => `*${p.length}\r\n` + p.map((x) => `$${Buffer.byteLength(x)}\r\n${x}\r\n`).join('')
  return new Promise((resolve, reject) => {
    const sock = net.connect(REDIS.port, REDIS.host)
    let buf = ''
    let authed = false
    sock.setTimeout(5000)
    sock.on('connect', () => sock.write(cmd('AUTH', REDIS.password)))
    sock.on('data', (chunk) => {
      buf += chunk.toString()
      if (!authed) {
        if (buf.includes('+OK')) { authed = true; buf = ''; sock.write(cmd('GET', key)) }
        return
      }
      const m = buf.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/)
      if (m) { sock.end(); resolve(m[2]) }
    })
    sock.on('timeout', () => { sock.destroy(); reject(new Error('redis timeout')) })
    sock.on('error', reject)
  })
}

/** 与 src/api/types.ts 的 flatPayload 完全一致的实现 */
function flatPayload(res) {
  const body = res
  if (body && typeof body === 'object' && 'data' in body && body.data !== undefined && body.data !== null) return body.data
  return body
}

async function login() {
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  const code = cap.captchaEnabled ? (await redisGet(`captcha_codes:${cap.uuid}`)).replace(/^"|"$/g, '') : ''
  const body = JSON.stringify({ username: 'admin', password: 'qData123', code, uuid: cap.uuid })
  const r = await fetch(`${BASE}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
  const j = await r.json()
  if (!j.token) throw new Error('login failed: ' + j.msg)
  return j.token
}

void respCmd

;(async () => {
  const token = await login()
  const H = { Authorization: `Bearer ${token}`, 'accept-language': 'zh_CN' }
  const get = async (p) => (await fetch(BASE + p, { headers: H })).json()
  const post = async (p, body) =>
    (await fetch(BASE + p, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()
  let fails = 0
  const check = (label, ok, detail) => {
    if (!ok) fails++
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`)
  }

  // 1. /getInfo：平铺，无 data
  const info = await get('/getInfo')
  const u = flatPayload(info)
  check('flatPayload(/getInfo) 取到 user/roles/permissions', !!(u.user && Array.isArray(u.roles) && Array.isArray(u.permissions)), `roles=${JSON.stringify(u.roles)} permissions=${u.permissions?.length}`)
  check('/getInfo 确实是平铺（无 data 键）', info.data === undefined, `顶层=${Object.keys(info).join(',')}`)

  // 2. /system/user/deptTree：TreeSelect 节点
  const dt = flatPayload(await get('/system/user/deptTree'))
  const node = dt?.[0]
  check('/system/user/deptTree 是 {id,label} 节点', !!(node && typeof node.id === 'number' && typeof node.label === 'string'), `id=${node?.id} label=${node?.label}`)
  check('/system/user/deptTree 不含 deptName（旧映射会取空）', node?.deptName === undefined, `deptName=${node?.deptName}`)

  // 3. /system/user/{id}：data 就是 SysUser
  const users = await get('/system/user/list?pageNum=1&pageSize=1')
  const uid = users.rows?.[0]?.userId
  const usr = flatPayload(await get(`/system/user/${uid}`))
  check('/system/user/{id} data 是 SysUser 本身', !!usr?.userName, `userName=${usr?.userName} roleIds=${usr?.roleIds} roles=${(usr?.roles || []).map((r) => r.roleId).join(',')}`)

  // 4. roleMenuTreeselect / roleDeptTree / authRole：平铺
  const rm = flatPayload(await get('/system/menu/roleMenuTreeselect/2'))
  check('/system/menu/roleMenuTreeselect 平铺 checkedKeys+menus', Array.isArray(rm?.checkedKeys) && Array.isArray(rm?.menus), `checkedKeys=${rm?.checkedKeys?.length} menus=${rm?.menus?.length}`)

  const rd = flatPayload(await get('/system/role/deptTree/2'))
  check('/system/role/deptTree 平铺 depts+checkedKeys', Array.isArray(rd?.depts) && Array.isArray(rd?.checkedKeys), `depts=${rd?.depts?.length} checkedKeys=${rd?.checkedKeys?.length}`)

  const ar = flatPayload(await get(`/system/user/authRole/${uid}`))
  check('/system/user/authRole 平铺 user+roles', !!ar?.user || Array.isArray(ar?.roles), `user=${!!ar?.user} roles=${ar?.roles?.length}`)

  // 5. /system/user/profile：data 是 SysUser
  const pf = flatPayload(await get('/system/user/profile'))
  check('/system/user/profile data 是 SysUser', !!pf?.userName, `userName=${pf?.userName}`)
  check('/system/user/profile 无 roleGroup 字段', pf?.roleGroup === undefined, `roleGroup=${pf?.roleGroup}`)

  // 6. /captchaImage：登录页依赖的图像接口（平铺 + 完整 JPEG）
  const cap = await (await fetch(`${BASE}/captchaImage`, { headers: { 'accept-language': 'zh_CN' } })).json()
  check('/captchaImage 是平铺（无 data 键）', cap.data === undefined, `顶层=${Object.keys(cap).join(',')}`)
  const capData = flatPayload(cap)
  check('flatPayload(/captchaImage) 取到 img 与 uuid', !!(capData?.img && capData?.uuid), `uuid=${capData?.uuid} imgLen=${capData?.img?.length}`)
  const b64 = (capData?.img || '').replace(/^data:[^;]+;base64,/, '')
  const bytes = Buffer.from(b64, 'base64')
  check(
    '验证码是完整 JPEG（SOI … EOI）',
    bytes.length > 200 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9,
    `${bytes.length} bytes`,
  )
  check('可生成浏览器可渲染的 data URI', b64.startsWith('/9j/'), `mime=image/jpeg`)

  // 7. 项目上下文：dpp 数据源列表必须带 projectCode，否则后端直接返回空页
  const projects = await get('/att/project/list?pageNum=1&pageSize=10')
  const projectRows = projects.data?.rows || []
  check('/att/project/list 属于 data.{rows,total} 形态', Array.isArray(projectRows), `projects=${projectRows.length}`)
  check('存在可用项目', projectRows.length > 0, `first=${projectRows[0]?.name} code=${projectRows[0]?.code}`)

  const code = projectRows[0]?.code
  const noCode = await get('/da/dataSource/dpp/list?pageNum=1&pageSize=20')
  const noCodeRows = noCode.data?.rows || []
  check('不带 projectCode 时后端返回空列表（这是必须传参的证据）', noCodeRows.length === 0, `rows=${noCodeRows.length}`)

  // 逐个项目探测：至少有一个项目在研发侧能看到数据源
  const counts = []
  for (const p of projectRows) {
    const res = await get(`/da/dataSource/dpp/list?pageNum=1&pageSize=20&projectCode=${encodeURIComponent(p.code || '')}`)
    counts.push({ id: p.id, code: p.code, name: p.name, rows: (res.data?.rows || []).length })
  }
  const withData = counts.filter((item) => item.rows > 0)
  check('至少一个项目能取到研发侧数据源', withData.length > 0, counts.map((c) => `id${c.id}:${c.rows}`).join(' '))
  check(
    '默认项目（id 最小）确实有数据',
    (counts.find((c) => c.id === Math.min(...counts.map((x) => x.id)))?.rows ?? 0) > 0,
    `默认=${counts.find((c) => c.id === Math.min(...counts.map((x) => x.id)))?.name}`,
  )
  void code

  // 8. 任务类型语义：开发任务是 type=3（不是 2），且必须走 getDppEtlTaskPage
  const defaultCode = counts.find((c) => c.id === Math.min(...counts.map((x) => x.id)))?.code || ''
  const t1 = await get(`/dpp/etlTask/getDppEtlTaskPage?type=1&pageNum=1&pageSize=100&projectCode=${encodeURIComponent(defaultCode)}`)
  const t3 = await get(`/dpp/etlTask/getDppEtlTaskPage?type=3&pageNum=1&pageSize=100&projectCode=${encodeURIComponent(defaultCode)}`)
  const rows1 = t1.data?.rows || []
  const rows3 = t3.data?.rows || []
  check('集成任务（type=1）能取到数据', rows1.length > 0, `rows=${rows1.length}`)
  check('开发任务（type=3）能取到数据', rows3.length > 0, `rows=${rows3.length}`)
  check(
    '两部分任务类型不混淆',
    [...rows1, ...rows3].every((r) => r.type === '1' || r.type === '3'),
    `types=${[...new Set([...rows1, ...rows3].map((r) => r.type))].join(',')}`,
  )

  // type=2 是实时任务而不是数据开发：这曾经是开发任务页 0 条的原因
  const t2 = await get(`/dpp/etlTask/getDppEtlTaskPage?type=2&pageNum=1&pageSize=10&projectCode=${encodeURIComponent(defaultCode)}`)
  check('type=2 是实时任务（不是数据开发），本项目为 0 条', (t2.data?.rows || []).length === 0, `rows=${(t2.data?.rows || []).length}`)

  // 旧接口 /list 同样认 type，但走的是另一条 SQL（行数可能与 getDppEtlTaskPage 不同）
  const legacy3 = await get(`/dpp/etlTask/list?type=3&pageNum=1&pageSize=100&projectCode=${encodeURIComponent(defaultCode)}`)
  const legacyRows = legacy3.data?.rows || []
  check(
    '/dpp/etlTask/list?type=3 也返回开发任务（验证 type 语义一致）',
    legacyRows.length > 0 && legacyRows.every((r) => r.type === '3'),
    `rows=${legacyRows.length} types=${[...new Set(legacyRows.map((r) => r.type))].join(',')}`,
  )

  // 9. 数据源启用状态可切换（停用的源在 dpp 列表里 validFlag=false，需要一键启用）
  const dsRows = (await get(`/da/dataSource/dpp/list?pageNum=1&pageSize=20&projectCode=${encodeURIComponent(defaultCode)}`)).data?.rows || []
  check('数据源状态字段是 validFlag（布尔）', dsRows.every((r) => typeof r.validFlag === 'boolean'), `sample=${dsRows.map((r) => r.validFlag).join(',')}`)

  // 10. 同步向导依赖：表列表 + 字段列表（自动建表要用字段类型生成 DDL）
  const probeDs = dsRows[0]
  if (probeDs) {
    const tables = (await get(`/da/dataSource/tableList/${probeDs.id}`)).data || []
    check('tableList 返回 {tableName,tableComment}', tables.length > 0 && !!tables[0].tableName, `tables=${tables.length} first=${tables[0]?.tableName}`)

    const cols = (await post('/da/dataSource/columnsList', { id: probeDs.id, type: probeDs.datasourceType, tableName: tables[0].tableName })).data || []
    check('columnsList 返回字段名与类型', cols.length > 0 && !!cols[0].engName && !!cols[0].columnType, `cols=${cols.length} first=${cols[0]?.engName}:${cols[0]?.columnType}`)
    check('columnsList 字段可用于生成建表语句', cols.every((c) => c.engName && c.columnType), `sample=${cols.slice(0, 2).map((c) => `${c.engName}(${c.columnType})`).join(' ')}`)
  }

  console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
