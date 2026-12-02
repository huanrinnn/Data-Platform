/**
 * 路由接缝校验：对真实 `GET /getRouters` 断言「component → 新页面」映射与路径生成正确。
 * 这是本项目最关键的一条架构约束（后端菜单驱动导航、前端只映射页面），所以单独守护。
 *
 * 需要后端 8080 + Redis 16379 可用。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const REDIS = { host: '127.0.0.1', port: 16379, password: 'J98%FHF#9h@e88h9fre9' }
const __dirname = dirname(fileURLToPath(import.meta.url))

async function redisGet(key) {
  const net = await import('node:net')
  const cmd = (...p) => `*${p.length}\r\n` + p.map((x) => `$${Buffer.byteLength(x)}\r\n${x}\r\n`).join('')
  return new Promise((resolve_, reject) => {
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
      if (m) { sock.end(); resolve_(m[2]) }
    })
    sock.on('timeout', () => { sock.destroy(); reject(new Error('redis timeout')) })
    sock.on('error', reject)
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

/** 与 src/stores/permission.ts 的 joinPath 同构 */
function joinPath(parent, child) {
  if (!child) return parent || '/'
  if (child.startsWith('/')) return child
  const base = parent.endsWith('/') ? parent.slice(0, -1) : parent
  return `${base}/${child}`.replace(/\/{2,}/g, '/')
}

;(async () => {
  // 从注册表源码里抽取键，避免脚本与实现漂移
  const registrySource = readFileSync(resolve(__dirname, '../src/router/view-registry.ts'), 'utf8')
  const registryKeys = [...registrySource.matchAll(/'([^']+)':\s*\(\)\s*=>/g)].map((m) => m[1])
/** menu-policy 注入的页面（后端菜单里没有这些能力，由新前端自己加） */
const injectedComponents = [...readFileSync(resolve(__dirname, '../src/router/menu-policy.ts'), 'utf8')
  .matchAll(/component:\s*'([^']+)'/g)].map((m) => m[1])

  const token = await login()
  const routers = await (await fetch(`${BASE}/getRouters`, {
    headers: { Authorization: `Bearer ${token}`, 'accept-language': 'zh_CN' },
  })).json()

  const roots = routers.data || []
  const leaves = []
  const walk = (nodes, parentPath) => {
    for (const node of nodes) {
      const path = joinPath(parentPath, node.path)
      if (node.children?.length) walk(node.children, path)
      else leaves.push({ path, component: node.component, title: node.meta?.title })
    }
  }
  walk(roots, '')

  let fails = 0
  const check = (label, ok, detail = '') => {
    if (!ok) fails++
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`)
  }

  console.log(`后端菜单：顶级 ${roots.length} / 叶子页面 ${leaves.length} / 注册表 ${registryKeys.length}\n`)

  check('叶子页面路径全部以 / 开头', leaves.every((l) => l.path.startsWith('/')))
  check('叶子页面路径无重复', new Set(leaves.map((l) => l.path)).size === leaves.length, `${new Set(leaves.map((l) => l.path)).size}/${leaves.length}`)
  check('路径中无 // 或空段', leaves.every((l) => !l.path.includes('//') && !l.path.endsWith('/')))

  const components = leaves.map((l) => l.component).filter(Boolean)
  check('每个叶子页面都有 component', components.length === leaves.length, `${components.length}/${leaves.length}`)
  check('component 无重复', new Set(components).size === components.length)

  const orphanKeys = registryKeys.filter((k) => !components.includes(k) && !injectedComponents.includes(k))
  check('注册表无孤儿键（全部命中后端菜单）', orphanKeys.length === 0, orphanKeys.join(',') || '0 个')

  const migrated = leaves.filter((l) => registryKeys.includes(l.component))
  const pending = leaves.filter((l) => l.component && !registryKeys.includes(l.component))
  // 注册表里有一部分是 menu-policy 注入的页面（后端菜单没有对应能力），要一起算
  check(
    '已重设计页面数 == 注册表键数',
    migrated.length + injectedComponents.length === registryKeys.length,
    `migrated=${migrated.length} + injected=${injectedComponents.length}`,
  )

  console.log('\n已重设计（后端路径 → component）：')
  for (const item of migrated.sort((a, b) => a.path.localeCompare(b.path))) {
    console.log(`  ${item.path.padEnd(26)} ← ${item.component}  「${item.title ?? ''}」`)
  }

  const byDomain = pending.reduce((acc, item) => {
    const domain = item.component.split('/')[0]
    acc[domain] = (acc[domain] || 0) + 1
    return acc
  }, {})
  console.log(`\n未迁移 ${pending.length} 个，按域分布：${Object.entries(byDomain).map(([k, v]) => `${k}=${v}`).join(', ')}`)

  console.log(`\n=== ${fails === 0 ? '路由接缝校验全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
