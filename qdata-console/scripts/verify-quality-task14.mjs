/** 用任务 14 实测：执行后各接口能否反映"最近执行时间"。 */
const BASE = 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const ID = 14

async function redisGet(key) {
  const net = await import('node:net')
  const cmd = (...p) => `*${p.length}\r\n` + p.map((x) => `$${Buffer.byteLength(x)}\r\n${x}\r\n`).join('')
  return new Promise((res, rej) => {
    const s = net.connect(16379, '127.0.0.1')
    let b = ''
    let a = false
    s.setTimeout(6000)
    s.on('connect', () => s.write(cmd('AUTH', PW)))
    s.on('data', (c) => {
      b += c.toString()
      if (!a) { if (b.includes('+OK')) { a = true; b = ''; s.write(cmd('GET', key)) } return }
      const m = b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/)
      if (m) { s.end(); res(m[2]) }
    })
    s.on('timeout', () => { s.destroy(); rej(new Error('timeout')) })
    s.on('error', rej)
  })
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

;(async () => {
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  const code = cap.captchaEnabled ? (await redisGet(`captcha_codes:${cap.uuid}`)).replace(/^"|"$/g, '') : ''
  const lg = await (await fetch(`${BASE}/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'qData123', code, uuid: cap.uuid }),
  })).json()
  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN', 'Content-Type': 'application/json' }

  const listFind = async (qs = '') => {
    const j = await fetch(`${BASE}/dpp/qualityTask/list?pageNum=1&pageSize=200${qs}`, { headers: H }).then((r) => r.json())
    const row = (j.data?.rows || []).find((r) => Number(r.id) === ID)
    return row ? { lastExecuteTime: row.lastExecuteTime, score: row.score, problemData: row.problemData, status: row.status } : null
  }
  const detail = async () => {
    const j = await fetch(`${BASE}/dpp/qualityTask/${ID}`, { headers: H }).then((r) => r.json())
    return j.data ? { lastExecuteTime: j.data.lastExecuteTime, status: j.data.status } : null
  }
  const logTop = async (qs = '') => {
    const j = await fetch(`${BASE}/dpp/qualityLog/list?pageNum=1&pageSize=3${qs}`, { headers: H }).then((r) => r.json())
    const rows = j.data?.rows || []
    return { total: j.data?.total, top: rows.map((r) => `${r.id}@${r.qualityId}`) }
  }

  console.log('--- 执行前 ---')
  console.log('list(默认)      :', JSON.stringify(await listFind()))
  console.log('list(assetFlag) :', JSON.stringify(await listFind('&assetFlag=1')))
  console.log('detail          :', JSON.stringify(await detail()))
  console.log('log(全部)       :', JSON.stringify(await logTop()))
  console.log('log(qualityId)  :', JSON.stringify(await logTop(`&qualityId=${ID}`)))

  const run = await fetch(`${BASE}/dpp/qualityTask/startDppQualityTask/${ID}`, { method: 'PUT', headers: H }).then((r) => r.json())
  console.log('\n执行返回：', `code=${run.code} msg=${JSON.stringify(run.msg)}`)

  for (let i = 1; i <= 5; i++) {
    await sleep(3000)
    const l1 = await listFind()
    const l2 = await listFind('&assetFlag=1')
    const lg1 = await logTop(`&qualityId=${ID}`)
    console.log(`第${i}次轮询(${i * 3}s)：list默认=${JSON.stringify(l1?.lastExecuteTime)} assetFlag=${JSON.stringify(l2?.lastExecuteTime)} 日志top=${JSON.stringify(lg1.top)}`)
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
