/** 复现"新增任务报系统内部错误"：按 UI 的调用顺序逐步打请求，打印完整错误。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT = { id: 1, code: '141883958809440' }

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
  const call = async (label, path, init = {}) => {
    const r = await fetch(BASE + path, { headers: H, ...init })
    const t = await r.text()
    let body = t
    try { body = JSON.stringify(JSON.parse(t)) } catch { /* keep raw */ }
    console.log(`${r.status === 200 ? 'OK  ' : 'FAIL'} ${label} → HTTP ${r.status} ${body.slice(0, 400)}`)
    return { status: r.status, raw: t }
  }

  const stamp = Date.now().toString().slice(-6)

  // 1) 数据开发类目列表（加工页打开时先调它）
  await call('类目列表 /att/dataDevCat/list', '/att/dataDevCat/list')

  // 2) 数据同步：新建任务草稿
  await call('同步：createEtlTaskFront', '/dpp/etlTask/createEtlTaskFront', {
    method: 'POST',
    body: JSON.stringify({
      name: `新建测试_${stamp}`, type: '1', catCode: 'A01',
      projectId: PROJECT.id, projectCode: Number(PROJECT.code),
      personCharge: '1', contactNumber: '15888888888',
      executionType: 'PARALLEL', crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'DATAX',
      draftJson: '{}',
    }),
  })

  // 3) 数据开发：新建草稿
  await call('开发：createEtlTaskFront', '/dpp/etlTask/createEtlTaskFront', {
    method: 'POST',
    body: JSON.stringify({
      name: `新建开发_${stamp}`, type: '3', catCode: 'A01',
      projectId: PROJECT.id, projectCode: Number(PROJECT.code),
      personCharge: '1', contactNumber: '15888888888',
      executionType: 'PARALLEL', crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'JDBC',
      draftJson: '{}',
    }),
  })

  // 4) 数据加工：新建草稿（catCode=A02 数据加工）
  await call('加工：createEtlTaskFront', '/dpp/etlTask/createEtlTaskFront', {
    method: 'POST',
    body: JSON.stringify({
      name: `新建加工_${stamp}`, type: '3', catCode: 'A02',
      projectId: PROJECT.id, projectCode: Number(PROJECT.code),
      personCharge: '1', contactNumber: '15888888888',
      executionType: 'PARALLEL', crontab: '0 0 0 1 1 ? 2099', scheduler: 'QUARTZ', actuator: 'JDBC',
      draftJson: '{}',
    }),
  })
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
