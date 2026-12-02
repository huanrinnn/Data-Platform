/** 导出任务的 updateQuery 结果（用于组件测试里当 fixture）。 */
import { writeFileSync } from 'node:fs'

const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const IDS = (process.env.IDS || '29,84').split(',').map(Number)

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
  const out = {}
  for (const id of IDS) {
    const res = await fetch(`${BASE}/dpp/etlTask/updateQuery/${id}`, { headers: H })
    out[id] = (await res.json()).data
  }
  writeFileSync('scripts/task-graphs.json', JSON.stringify(out, null, 2), 'utf8')
  for (const id of IDS) {
    const g = out[id] || {}
    console.log(`任务 ${id}「${g.name}」type=${g.type} 节点=${(g.taskDefinitionList || []).length} 有配置=${String(g.draftJson || '').includes('processConfig')}`)
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
