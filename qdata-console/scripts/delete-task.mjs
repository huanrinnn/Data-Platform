/** 删除指定任务（走产品接口），并确认同步列表里不再出现。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const TASK_ID = Number(process.env.TASK_ID || 52)
const PROJECT_CODE = '141883958809440'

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
  const H = {
    Authorization: `Bearer ${lg.token}`,
    'accept-language': 'zh_CN',
    'Content-Type': 'application/json',
  }
  const call = async (path, init = {}) => {
    const r = await fetch(BASE + path, { headers: H, ...init })
    const t = await r.text()
    try { return { status: r.status, json: JSON.parse(t) } } catch { return { status: r.status, json: { __raw: t.slice(0, 200) } } }
  }

  const before = await call(`/dpp/etlTask/getDppEtlTaskPage?pageNum=1&pageSize=100&type=1&projectCode=${PROJECT_CODE}`)
  const beforeRows = before.json.data?.rows || []
  const target = beforeRows.find((r) => Number(r.id) === TASK_ID)
  console.log(`删除前同步任务数=${beforeRows.length}；目标任务=${target ? `「${target.name}」status=${target.status}` : '不在列表'}`)

  const del = await call(`/dpp/etlTask/${TASK_ID}`, { method: 'DELETE' })
  console.log(`删除接口返回：code=${del.json.code} msg=${del.json.msg || ''}`)

  const after = await call(`/dpp/etlTask/getDppEtlTaskPage?pageNum=1&pageSize=100&type=1&projectCode=${PROJECT_CODE}`)
  const afterRows = after.json.data?.rows || []
  const still = afterRows.find((r) => Number(r.id) === TASK_ID)
  console.log(`删除后同步任务数=${afterRows.length}；目标是否还在=${still ? '在（失败）' : '已不在（成功）'}`)
  console.log(`当前同步任务：${afterRows.map((r) => `${r.id}:${r.name}`).join(', ')}`)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
