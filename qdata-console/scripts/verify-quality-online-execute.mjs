/** 验证「必须先上线才能执行」：未上线被拒、上线后能跑出执行记录。 */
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

  const setStatus = (status) =>
    fetch(`${BASE}/dpp/qualityTask/updateDppQualityTaskStatus`, {
      method: 'POST', headers: H, body: JSON.stringify({ id: TASK_ID, status }),
    }).then((r) => r.json())

  const run = () =>
    fetch(`${BASE}/dpp/qualityTask/startDppQualityTask/${TASK_ID}`, { method: 'PUT', headers: H }).then((r) => r.json())

  const logs = () =>
    fetch(`${BASE}/dpp/qualityLog/list?pageNum=1&pageSize=3&qualityId=${TASK_ID}`, { headers: H })
      .then((r) => r.json())
      .then((j) => j.data?.rows || [])

  // 1) 未上线 → 应被拒
  await setStatus('0')
  const offlineRun = await run()
  console.log(`未上线执行：code=${offlineRun.code} msg=${JSON.stringify(offlineRun.msg)}`)

  // 2) 上线 → 应允许，并且真的产生执行记录
  await setStatus('1')
  const before = (await logs())[0]?.id ?? 0
  const onlineRun = await run()
  console.log(`上线后执行：code=${onlineRun.code} msg=${JSON.stringify(onlineRun.msg)}`)

  let latest = null
  for (let i = 0; i < 20; i++) {
    await sleep(2000)
    const rows = await logs()
    if (rows[0] && rows[0].id !== before) { latest = rows[0]; break }
  }
  if (latest) {
    console.log(`新增执行记录：id=${latest.id} 开始=${latest.startTime} 结束=${latest.endTime} 问题数据=${latest.problemData}`)
  } else {
    console.log('40 秒内没有新增执行记录（执行器可能仍在跑或被拒）')
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
