/** 看最近一次实例失败的具体报错（只打印关键行）。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const TASK_ID = process.env.TASK_ID || '79'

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

  const list = await (await fetch(`${BASE}/dpp/etlTaskInstance/list?pageNum=1&pageSize=5&taskId=${TASK_ID}`, { headers: H })).json()
  const inst = (list.data?.rows || [])[0]
  if (!inst) { console.log('无实例'); process.exit(1) }
  const log = String((await (await fetch(`${BASE}/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${inst.id}`, { headers: H })).json()).data?.log || '')
  console.log(`实例 ${inst.id} 状态=${inst.status} 日志 ${log.length} 字\n`)

  const keys = [/Caused by/i, /Exception/i, /ERROR .*Writer/i, /DataXException/i, /processor/i, /column/i, /Unknown|不存在|missing/i]
  const seen = new Set()
  for (const line of log.split('\n')) {
    const t = line.trim()
    if (!t || seen.has(t)) continue
    if (keys.some((re) => re.test(t)) && !/^\s*at /.test(t)) {
      seen.add(t)
      console.log(t.slice(0, 300))
    }
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
