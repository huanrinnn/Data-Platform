/**
 * 用「项目管理员」角色复现非管理员的新建流程，找出被拒的具体接口。
 * 做法：临时建一个只带 gly 角色的账号 → 用它登录 → 逐步调用新建相关接口 → 打印每个接口结果 → 删除临时账号。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT = { id: 1, code: '141883958809440' }
const GLY_ROLE_ID = 17
const TEST_USER = { userName: `gly_probe_${Date.now().toString().slice(-5)}`, password: 'Probe@123456', nickName: 'GLY探针' }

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

async function loginAs(username, password) {
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  const code = cap.captchaEnabled ? (await redisGet(`captcha_codes:${cap.uuid}`)).replace(/^"|"$/g, '') : ''
  const res = await (await fetch(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, code, uuid: cap.uuid }),
  })).json()
  return res
}

;(async () => {
  const adminLogin = await loginAs('admin', 'qData123')
  const adminH = {
    Authorization: `Bearer ${adminLogin.token}`,
    'accept-language': 'zh_CN',
    'Content-Type': 'application/json',
  }

  // 1) 建临时账号（只给项目管理员角色）
  const createUser = await fetch(`${BASE}/system/user`, {
    method: 'POST',
    headers: adminH,
    body: JSON.stringify({
      userName: TEST_USER.userName,
      nickName: TEST_USER.nickName,
      password: TEST_USER.password,
      status: '0',
      roleIds: [GLY_ROLE_ID],
      postIds: [],
      deptId: 100,
      remark: '权限探针（自动创建，随后删除）',
    }),
  }).then((r) => r.json())
  console.log(`建临时账号：code=${createUser.code} msg=${createUser.msg || ''}`)
  if (createUser.code !== 200) { console.log('无法创建临时账号，中止'); return }

  // 查 id 便于清理
  const userList = await fetch(`${BASE}/system/user/list?pageNum=1&pageSize=10&userName=${encodeURIComponent(TEST_USER.userName)}`, { headers: adminH }).then((r) => r.json())
  const probeUser = (userList.rows || [])[0]
  const probeUserId = probeUser?.userId
  console.log(`临时账号 userId=${probeUserId}`)

  try {
    const glyLogin = await loginAs(TEST_USER.userName, TEST_USER.password)
    if (!glyLogin.token) { console.log(`登录失败：${JSON.stringify(glyLogin).slice(0, 200)}`); return }
    const H = {
      Authorization: `Bearer ${glyLogin.token}`,
      'accept-language': 'zh_CN',
      'Content-Type': 'application/json',
    }
    console.log('以项目管理员身份登录成功，开始逐个探测\n')

    const probe = async (label, path, init = {}) => {
      const r = await fetch(BASE + path, { headers: H, ...init })
      const t = await r.text()
      let parsed = null
      try { parsed = JSON.parse(t) } catch { /* raw */ }
      const ok = r.status < 300 && (parsed?.code === 200 || parsed?.code === undefined)
      console.log(`${ok ? 'OK  ' : 'FAIL'} ${label.padEnd(30)} HTTP ${r.status} code=${parsed?.code} msg=${JSON.stringify(parsed?.msg)}`)
      if (!ok) console.log('      raw:', t.slice(0, 300))
      return parsed
    }

    // 页面加载
    await probe('同步任务列表', `/dpp/etlTask/getDppEtlTaskPage?pageNum=1&pageSize=10&type=1&projectCode=${PROJECT.code}`)
    await probe('数据源列表', `/da/dataSource/dpp/list?pageNum=1&pageSize=100&projectCode=${PROJECT.code}`)
    await probe('同步类目', '/att/taskCat/list')
    await probe('开发类目', '/att/dataDevCat/list')
    await probe('用户列表(负责人下拉)', '/system/user/list?pageNum=1&pageSize=200&status=0')
    await probe('表列表', '/da/dataSource/tableList/12')
    await probe('列列表', '/da/dataSource/columnsList', {
      method: 'POST', body: JSON.stringify({ id: 12, type: 'MySql', tableName: 'app_customers' }),
    })
    // 其它页面/抽屉会打的接口
    await probe('当前用户信息 /getInfo', '/getInfo')
    await probe('路由 /getRouters', '/getRouters')
    await probe('任务详情 /dpp/etlTask/29', '/dpp/etlTask/29')
    await probe('任务编排 /updateQuery/29', '/dpp/etlTask/updateQuery/29')
    await probe('实例列表', '/dpp/etlTaskInstance/list?pageNum=1&pageSize=10')
    await probe('字典 正常/停用', '/system/dict/data/type/sys_normal_disable')
    await probe('项目成员列表', '/att/projectUserRel/list?pageNum=1&pageSize=20&projectId=1')
    await probe('项目列表', '/att/project/list?pageNum=1&pageSize=20')
    await probe('节点唯一键', `/dpp/etlTask/getNodeUniqueKey?projectCode=${PROJECT.code}`)
    // 新建
    const draft = await probe('新建草稿', '/dpp/etlTask/createEtlTaskFront', {
      method: 'POST',
      body: JSON.stringify({
        name: `gly_probe_${Date.now().toString().slice(-5)}`, type: '1', catCode: 'A01',
        projectId: PROJECT.id, projectCode: Number(PROJECT.code),
        personCharge: String(probeUserId), executionType: 'PARALLEL',
        crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'DATAX', draftJson: '{}',
      }),
    })
    const taskId = draft?.data?.id
    if (taskId) {
      await probe('自动建表', '/da/dataSource/createTable', {
        method: 'POST',
        body: JSON.stringify({
          datasourceType: 'MySql', datasourceConfig: '{}', ip: '127.0.0.1', port: 3306,
          dbname: 'qdata_platform_ods', tableName: `gly_dst_${Date.now().toString().slice(-5)}`,
          columnsList: [{ colName: 'id', dataType: 'bigint', nullable: true, colKey: false, colPosition: 1 }],
        }),
      })
      await probe('删除草稿(回滚)', `/dpp/etlTask/${taskId}`, { method: 'DELETE' })
    }
  } finally {
    if (probeUserId) {
      const del = await fetch(`${BASE}/system/user/${probeUserId}`, { method: 'DELETE', headers: adminH }).then((r) => r.json())
      console.log(`\n清理临时账号：code=${del.code} msg=${del.msg || ''}`)
    }
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
