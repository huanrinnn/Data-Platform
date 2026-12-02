/** 从 DataX 日志里提取脏数据/写失败的明细。 */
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
  const log = String(res.data?.log || '')
  console.log(`日志长度 ${log.length}\n`)

  const patterns = [
    /脏数据/i,
    /ERROR/i,
    /Exception/i,
    /Incorrect string value/i,
    /Data too long/i,
    /Duplicate entry/i,
    /cannot be null/i,
    /违反/i,
    /WARN.*record/i,
    /读写失败总数/,
    /错误记录/i,
    /DirtyRecord/i,
  ]
  const lines = log.split('\n')
  const hits = []
  lines.forEach((line, index) => {
    if (patterns.some((re) => re.test(line))) hits.push({ index, line: line.trim() })
  })
  console.log(`命中 ${hits.length} 行：\n`)
  for (const hit of hits.slice(0, 40)) console.log(`L${hit.index}: ${hit.line.slice(0, 300)}`)

  // 统计摘要段
  const summaryIndex = lines.findIndex((l) => /任务启动时刻/.test(l))
  if (summaryIndex >= 0) {
    console.log('\n=== 执行摘要 ===')
    console.log(lines.slice(summaryIndex, summaryIndex + 10).map((l) => l.trim()).join('\n'))
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
