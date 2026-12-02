/** 打印 /dpp 子树的真实结构（含分组 path），用于把「数据加工」放到任务管理组内。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'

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

const walk = (nodes, depth = 0) => {
  for (const n of nodes || []) {
    const title = n.meta?.title || n.name || '(无标题)'
    const component = n.component || ''
    console.log(`${'  '.repeat(depth)}- ${title}  path=${n.path}  name=${n.name}  component=${component}`)
    if (n.children?.length) walk(n.children, depth + 1)
  }
}

;(async () => {
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  const code = cap.captchaEnabled ? (await redisGet(`captcha_codes:${cap.uuid}`)).replace(/^"|"$/g, '') : ''
  const lg = await (await fetch(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'qData123', code, uuid: cap.uuid }),
  })).json()
  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN' }
  const routers = await (await fetch(`${BASE}/getRouters`, { headers: H })).json()
  const dpp = (routers.data || []).find((r) => r.path === '/dpp')
  console.log('=== /dpp 子树 ===')
  walk(dpp ? [dpp] : [])
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
