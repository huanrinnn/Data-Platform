/**
 * 联调探针：直连 qdata-server，验证前端消费的接口契约。
 * 用法：node probe-api.mjs <captchaCode> <uuid>
 * 输出每个接口的 HTTP 状态、顶层字段、首行字段，用于和 src/api/types.ts 对照。
 */
const BASE = 'http://127.0.0.1:8080'
const [, , codeArg, uuidArg, userArg, passArg] = process.argv
const USERNAME = userArg || 'qData'
const PASSWORD = passArg || 'qData123'

/** 极简 RESP 客户端：直接读 Redis 里的验证码答案，避免依赖 redis-cli 子进程。 */
async function redisGet(key) {
  const net = await import('node:net')
  const PASSWORD = 'J98%FHF#9h@e88h9fre9'
  const cmd = (...parts) => `*${parts.length}\r\n` + parts.map((p) => `$${Buffer.byteLength(p)}\r\n${p}\r\n`).join('')
  return new Promise((resolve, reject) => {
    const sock = net.connect(16379, '127.0.0.1')
    let buf = ''
    let authed = false
    sock.setTimeout(5000)
    sock.on('connect', () => sock.write(cmd('AUTH', PASSWORD)))
    sock.on('data', (chunk) => {
      buf += chunk.toString('utf8')
      if (!authed) {
        if (buf.includes('+OK')) {
          authed = true
          buf = ''
          sock.write(cmd('GET', key))
        } else if (buf.includes('-ERR') || buf.includes('-WRONGPASS')) {
          sock.destroy()
          reject(new Error('redis auth failed: ' + buf.trim()))
        }
        return
      }
      const m = buf.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/)
      if (m) {
        sock.end()
        resolve(m[2])
      }
    })
    sock.on('timeout', () => { sock.destroy(); reject(new Error('redis timeout')) })
    sock.on('error', reject)
  })
}

const log = (...a) => console.log(...a)

async function call(path, { method = 'GET', token, body, params } = {}) {
  let url = BASE + path
  if (params) {
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) qs.append(k, String(v))
    url += '?' + qs.toString()
  }
  const headers = { 'accept-language': 'zh_CN' }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body) headers['Content-Type'] = 'application/json;charset=utf-8'
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined })
  const text = await res.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    json = { __raw: text.slice(0, 120) }
  }
  return { status: res.status, json }
}

function shape(obj) {
  if (obj === null || obj === undefined) return String(obj)
  if (Array.isArray(obj)) return `Array(${obj.length})`
  if (typeof obj === 'object') return Object.keys(obj).join(',')
  return typeof obj
}

function rowKeys(json) {
  const rows = json?.rows ?? json?.data?.rows
  const list = Array.isArray(rows) ? rows : Array.isArray(json?.data) ? json.data : null
  if (!list) return null
  return { count: list.length, keys: list[0] ? Object.keys(list[0]).join(',') : '(empty)' }
}

;(async () => {
  log('=== 0. 取验证码（并从 Redis 读答案）===')
  let code = codeArg && codeArg !== '-' ? codeArg : undefined
  let uuid = uuidArg && uuidArg !== '-' ? uuidArg : undefined
  if (!code || !uuid) {
    const cap = await call('/captchaImage')
    uuid = cap.json?.uuid
    code = cap.json?.captchaEnabled ? (await redisGet(`captcha_codes:${uuid}`)).replace(/^"|"$/g, '') : ''
    log('uuid=', uuid, 'enabled=', cap.json?.captchaEnabled, 'code=', code)
  }

  log('\n=== 1. 登录 ===')
  const login = await call('/login', { method: 'POST', body: { username: USERNAME, password: PASSWORD, code, uuid } })
  log('POST /login ->', login.status, 'code=', login.json?.code, 'msg=', login.json?.msg, 'token?', !!login.json?.token)
  const token = login.json?.token
  if (!token) {
    log('登录失败，后续跳过')
    process.exit(1)
  }

  log('\n=== 2. 会话与菜单 ===')
  for (const path of ['/getInfo', '/getRouters']) {
    const r = await call(path, { token })
    log(`${path} -> ${r.status} code=${r.json?.code} | 顶层字段: ${shape(r.json)}`)
    if (path === '/getInfo') {
      // AjaxResult extends HashMap：user/roles/permissions 直接挂在顶层
      const body = r.json?.data ?? r.json
      log('   取值位置:', r.json?.data ? 'data 包裹' : '顶层平铺')
      log('   keys:', shape(body), '| roles:', shape(body?.roles), '| permissions:', Array.isArray(body?.permissions) ? body.permissions.length : 'n/a')
      log('   user keys:', shape(body?.user))
    }
    if (path === '/getRouters') {
      const body = r.json?.data ?? r.json
      log('   routes:', Array.isArray(body) ? body.length : 'n/a')
      const first = Array.isArray(body) ? body[0] : null
      if (first) log('   first node keys:', Object.keys(first).join(','), '| path:', first.path, '| title:', first.meta?.title)
      // 统计叶子页面与 component 值，核对 view-registry 覆盖
      const leaves = []
      const walk = (nodes) => nodes.forEach((n) => (n.children?.length ? walk(n.children) : leaves.push(n)))
      walk(Array.isArray(body) ? body : [])
      log('   leaf pages:', leaves.length)
      const comps = [...new Set(leaves.map((l) => l.component).filter(Boolean))]
      log('   distinct components:', comps.length)
      const fs = await import('node:fs')
      fs.writeFileSync('D:/qData-develop/.devtools/routers.json', JSON.stringify(body, null, 2))
      fs.writeFileSync('D:/qData-develop/.devtools/components.json', JSON.stringify(comps, null, 2))
      log('   components →', comps.join(' | '))
    }
  }

  log('\n=== 3. 列表接口契约 ===')
  const lists = [
    '/system/user/list',
    '/system/dept/list',
    '/system/post/list',
    '/system/role/list',
    '/system/menu/list',
    '/system/dict/type/list',
    '/system/config/list',
    '/system/notice/list',
    '/monitor/operlog/list',
    '/monitor/logininfor/list',
    '/monitor/online/list',
    '/monitor/job/list',
    '/monitor/jobLog/list',
    '/tool/gen/list',
    '/system/dict/data/type/sys_normal_disable',
  ]
  for (const path of lists) {
    const r = await call(path, { token, params: { pageNum: 1, pageSize: 2 } })
    const rk = rowKeys(r.json)
    log(`${path} -> ${r.status} code=${r.json?.code} top=${shape(r.json)}`)
    if (rk) log(`   rows=${rk.count} total=${r.json?.total ?? r.json?.data?.total ?? 'n/a'} rowKeys=${rk.keys}`)
    else log(`   data=${shape(r.json?.data)}`)
  }

  log('\n=== 4. 对象接口 ===')
  const objects = ['/monitor/server', '/monitor/cache', '/monitor/cache/getNames', '/system/user/deptTree', '/system/menu/treeselect', '/system/role/optionselect', '/system/post/optionselect']
  for (const path of objects) {
    const r = await call(path, { token })
    const d = r.json?.data
    log(`${path} -> ${r.status} code=${r.json?.code} data=${shape(d)}`)
    if (Array.isArray(d) && d[0]) log('   firstKeys=', Object.keys(d[0]).join(','))
    if (d && !Array.isArray(d) && typeof d === 'object') log('   keys=', Object.keys(d).join(','))
  }

  log('\n=== 5. 缓存三级联动 ===')
  const names = await call('/monitor/cache/getNames', { token })
  const first = names.json?.data?.[0]
  if (first) {
    log('cacheName=', first.cacheName, 'remark=', first.remark)
    const keys = await call(`/monitor/cache/getKeys/${encodeURIComponent(first.cacheName)}`, { token })
    log('getKeys ->', keys.status, 'count=', Array.isArray(keys.json?.data) ? keys.json.data.length : keys.json?.data)
  }

  log('\n=== 6. 写接口鉴权与校验（不落库：只验证拒绝路径） ===')
  const bad = await call('/system/user', { method: 'POST', token, body: {} })
  log('POST /system/user {} ->', bad.status, 'code=', bad.json?.code, 'msg=', bad.json?.msg)
})().catch((e) => {
  log('FATAL', e.message)
  process.exit(1)
})
