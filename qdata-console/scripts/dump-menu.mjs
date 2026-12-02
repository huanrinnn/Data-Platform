/** 打印真实菜单树（标题 / 路径 / component），用于信息架构盘点。 */
import { writeFileSync } from 'node:fs'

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

  const lines = []
  const walk = (nodes, depth) => {
    for (const n of nodes) {
      const indent = '  '.repeat(depth)
      const title = n.meta?.title || n.name || ''
      const comp = n.component || ''
      lines.push(`${indent}${title}  [${n.path}]${comp ? '  ← ' + comp : ''}`)
      if (n.children?.length) walk(n.children, depth + 1)
    }
  }
  walk(routers.data || [], 0)
  writeFileSync('D:/qData-develop/.devtools/menu-tree.txt', lines.join('\n'), 'utf8')
  console.log(lines.join('\n'))
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
