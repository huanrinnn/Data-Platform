/** 验证后端修复：已上线(status=1)任务也能手动执行；不再返回"任务状态错误"。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const TASK_ID = Number(process.env.TASK_ID || 19)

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
  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN', 'Content-Type': 'application/json' }

  const setStatus = async (status) => {
    const r = await fetch(`${BASE}/dpp/qualityTask/updateDppQualityTaskStatus`, {
      method: 'POST',
      headers: H,
      body: JSON.stringify({ id: TASK_ID, status }),
    }).then((x) => x.json())
    return r
  }

  const up = await setStatus('1')
  const detail = await fetch(`${BASE}/dpp/qualityTask/${TASK_ID}`, { headers: H }).then((r) => r.json())
  console.log(`上线：code=${up.code}；当前 status=${detail.data?.status}`)

  const run = await fetch(`${BASE}/dpp/qualityTask/startDppQualityTask/${TASK_ID}`, { method: 'PUT', headers: H }).then((r) => r.json())
  const msg = String(run.msg ?? '')
  console.log(`已上线任务执行：code=${run.code} msg=${JSON.stringify(msg)}`)
  console.log('是否仍报"任务状态错误": ' + (/status is invalid|任务状态/i.test(msg) ? '是（未修好）' : '否（已修好）'))

  // 还原为草稿，避免留下状态
  await setStatus('0')
  console.log('已还原 status=0')
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
