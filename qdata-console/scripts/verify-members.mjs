/** 验证成员管理：新增成员 → 列表核对 → 删除，验证完还原。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT_ID = 1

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

  // 现有成员
  const before = await call(`/att/projectUserRel/list?pageNum=1&pageSize=100&projectId=${PROJECT_ID}`)
  const beforeRows = before.json.data?.rows || []
  console.log('现有成员:', beforeRows.map((m) => `${m.userId}:${m.nickName}(${m.roleStr || '无角色'})`).join(', ') || '无')

  // 角色
  const roles = await call(`/att/projectUserRel/role/list?pageNum=1&pageSize=100&projectId=${PROJECT_ID}`)
  const roleRows = roles.json.rows || []
  check('项目角色可读', roleRows.length > 0, roleRows.map((r) => r.roleName).join(','))
  const roleId = roleRows[0]?.roleId

  // 找两个"还没在项目里"的用户
  const users = await call('/system/user/list?pageNum=1&pageSize=50&status=0')
  const userRows = users.json.rows || []
  const existing = new Set(beforeRows.map((m) => Number(m.userId)))
  const candidates = userRows.filter((u) => !existing.has(Number(u.userId))).slice(0, 2)
  check('存在可加入的候选用户', candidates.length > 0, candidates.map((u) => u.nickName).join(','))

  if (!candidates.length) {
    console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
    process.exit(fails === 0 ? 0 : 1)
  }

  // 新增成员
  const add = await call('/att/projectUserRel/addUserListAndRoleList', {
    method: 'POST',
    body: JSON.stringify({
      projectId: PROJECT_ID,
      userIdList: candidates.map((u) => Number(u.userId)),
      roleIdList: roleId ? [roleId] : [],
      remark: '自动化验证（稍后删除）',
    }),
  })
  check('新增成员成功', add.json.code === 200, `code=${add.json.code} msg=${add.json.msg}`)

  const after = await call(`/att/projectUserRel/list?pageNum=1&pageSize=100&projectId=${PROJECT_ID}`)
  const afterRows = after.json.data?.rows || []
  const added = afterRows.filter((m) => candidates.some((c) => Number(c.userId) === Number(m.userId)))
  check('新成员出现在列表', added.length === candidates.length, `新增=${added.length}`)
  check('新成员带上了角色', added.every((m) => !!m.roleStr), added.map((m) => `${m.nickName}:${m.roleStr}`).join(', '))

  // 还原：删掉刚加的成员
  for (const member of added) {
    const del = await call(`/att/projectUserRel/${member.id}`, { method: 'DELETE' })
    console.log(`  清理 ${member.nickName} id=${member.id} -> code=${del.json.code}`)
  }
  const final = await call(`/att/projectUserRel/list?pageNum=1&pageSize=100&projectId=${PROJECT_ID}`)
  const finalRows = final.json.data?.rows || []
  check('成员数量已还原', finalRows.length === beforeRows.length, `${beforeRows.length} → ${finalRows.length}`)

  console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
