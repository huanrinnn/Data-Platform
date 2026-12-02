/**
 * 抓取真实接口响应为渲染测试夹具。
 * 用法：node scripts/capture-fixtures.mjs
 * 需要后端 8080 + Redis 16379 可用。
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), '../src/__tests__/fixtures')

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

async function login() {
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  const code = cap.captchaEnabled ? (await redisGet(`captcha_codes:${cap.uuid}`)).replace(/^"|"$/g, '') : ''
  const r = await fetch(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'qData123', code, uuid: cap.uuid }),
  })
  const j = await r.json()
  if (!j.token) throw new Error('login failed: ' + j.msg)
  return j.token
}

const targets = {
  routers: '/getRouters',
  'role-list': '/system/role/list?pageNum=1&pageSize=20',
  'user-list': '/system/user/list?pageNum=1&pageSize=20',
  'dept-list': '/system/dept/list',
  'menu-list': '/system/menu/list',
  'post-list': '/system/post/list?pageNum=1&pageSize=20',
  'dict-type-list': '/system/dict/type/list?pageNum=1&pageSize=20',
  'config-list': '/system/config/list?pageNum=1&pageSize=20',
  'operlog-list': '/monitor/operlog/list?pageNum=1&pageSize=20',
  'logininfor-list': '/monitor/logininfor/list?pageNum=1&pageSize=20',
  'online-list': '/monitor/online/list',
  'job-list': '/monitor/job/list?pageNum=1&pageSize=20',
  'gen-list': '/tool/gen/list?pageNum=1&pageSize=20',
  'cache-names': '/monitor/cache/getNames',
  'dict-sys-normal-disable': '/system/dict/data/type/sys_normal_disable',
  'role-options': '/system/role/optionselect',
  'post-options': '/system/post/optionselect',
  'user-dept-tree': '/system/user/deptTree',
}

;(async () => {
  mkdirSync(FIXTURES, { recursive: true })
  const token = await login()
  const H = { Authorization: `Bearer ${token}`, 'accept-language': 'zh_CN' }
  for (const [name, path] of Object.entries(targets)) {
    const res = await fetch(BASE + path, { headers: H })
    const json = await res.json()
    writeFileSync(resolve(FIXTURES, `${name}.json`), JSON.stringify(json, null, 2))
    const size = Array.isArray(json.rows) ? `rows=${json.rows.length} total=${json.total}` : Array.isArray(json.data) ? `data=${json.data.length}` : `keys=${Object.keys(json).join(',')}`
    console.log(`${name.padEnd(24)} ${size}`)
  }
  console.log(`\n夹具已写入 ${FIXTURES}`)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
