/** 触发一次任务执行并等待结束，打印实例状态（用于快速验证配置是否跑得通）。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const TASK_ID = process.env.TASK_ID || '84'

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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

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
    try { return { status: r.status, json: JSON.parse(t) } } catch { return { status: r.status, json: { __raw: t.slice(0, 200) } } }
  }

  const trigger = await call(`/dpp/etlTask/startDppEtlTask/${TASK_ID}`, { method: 'PUT' })
  console.log(`触发执行：code=${trigger.json.code} msg=${trigger.json.msg || ''}`)

  let inst = null
  for (let i = 0; i < 15; i++) {
    await sleep(2000)
    const list = await call(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=3&taskId=${TASK_ID}`)
    inst = (list.json.data?.rows || [])[0]
    if (inst && ['5', '6', '7', '9', '13'].includes(String(inst.status))) break
  }
  console.log(`实例 ${inst?.id} status=${inst?.status}`)
  const log = String((await call(`/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${inst?.id}`)).json.data?.log || '')
  const tail = log.slice(-700)
  console.log('日志尾部：\n' + (tail || '(空)'))
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
