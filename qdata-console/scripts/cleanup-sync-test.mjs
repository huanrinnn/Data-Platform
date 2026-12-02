/** 清理 P0 验证期间产生的测试任务与测试表。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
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
  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN' }

  const list = await (await fetch(`${BASE}/dpp/etlTask/getDppEtlTaskPage?pageNum=1&pageSize=100&type=1&projectCode=${PROJECT_CODE}`, { headers: H })).json()
  const junk = (list.data?.rows || []).filter((r) => /^(e2e_sync_|run_sync_|e2e_task_)/.test(r.name || ''))
  console.log(`待清理任务 ${junk.length} 条`)
  for (const t of junk) {
    const res = await (await fetch(`${BASE}/dpp/etlTask/${t.id}`, { method: 'DELETE', headers: H })).json()
    console.log(`  删除任务 id=${t.id} ${t.name} -> code=${res.code} ${res.msg || ''}`)
  }

  const after = await (await fetch(`${BASE}/dpp/etlTask/getDppEtlTaskPage?pageNum=1&pageSize=100&type=1&projectCode=${PROJECT_CODE}`, { headers: H })).json()
  console.log('剩余集成任务:', (after.data?.rows || []).map((r) => `${r.id}:${r.name}`).join(' | '))
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
