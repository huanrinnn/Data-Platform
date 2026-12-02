/** 看实例日志接口到底返回什么（nodeInstanceList 有没有、字段名是什么）。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const INSTANCE_ID = process.env.INSTANCE_ID || '1793367881448756'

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

  const res = await (await fetch(`${BASE}/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${INSTANCE_ID}`, { headers: H })).json()
  console.log('code=', res.code, 'msg=', res.msg)
  console.log('data 顶层键:', res.data ? Object.keys(res.data).join(', ') : '(无 data)')
  if (res.data) {
    console.log('status=', res.data.status)
    console.log('log 长度=', String(res.data.log || '').length)
    const list = res.data.nodeInstanceList || res.data.nodeList || []
    console.log('nodeInstanceList 长度=', Array.isArray(list) ? list.length : '(非数组)')
    if (Array.isArray(list) && list.length) {
      console.log('首项键:', Object.keys(list[0]).join(', '))
      console.log('首项:', JSON.stringify(list[0]).slice(0, 400))
    }
  }
  console.log('\n=== data 原文（前 600 字）===')
  console.log(JSON.stringify(res.data ?? res).slice(0, 600).replace(/\\n/g, ' '))
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
