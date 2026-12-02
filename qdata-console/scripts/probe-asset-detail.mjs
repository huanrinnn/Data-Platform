/** 探测资产详情增强与资产审核相关接口。 */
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
  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN', 'Content-Type': 'application/json' }

  const call = async (label, path, init = {}) => {
    const r = await fetch(BASE + path, { headers: H, ...init })
    const t = await r.text()
    let parsed = null
    try { parsed = JSON.parse(t) } catch { /* raw */ }
    const data = parsed?.data
    let shape = ''
    if (Array.isArray(data)) shape = `array(${data.length})`
    else if (data && typeof data === 'object') shape = `object keys=${Object.keys(data).slice(0, 8).join(',')}`
    else shape = String(data).slice(0, 80)
    console.log(`${parsed?.code === 200 ? 'OK  ' : 'FAIL'} ${label.padEnd(24)} code=${parsed?.code} ${shape}`)
    return parsed
  }

  // 找一个资产 id
  const list = await call('资产列表', `/da/asset/list?pageNum=1&pageSize=3&projectCode=${PROJECT_CODE}`)
  const asset = (list?.data?.rows || [])[0]
  const id = asset?.id
  console.log(`\n用资产 id=${id}（${asset?.name} / ${asset?.tableName}）继续探测\n`)

  await call('样例数据 preview', '/da/asset/preview', {
    method: 'POST', body: JSON.stringify({ id, limit: 5 }),
  })
  await call('血缘 dataLineage', `/da/asset/dataLineage/${id}`)
  await call('操作日志 list', '/da/assetOperateLog/list?pageNum=1&pageSize=5')
  await call('资产申请 list', '/da/assetOperateApply/list?pageNum=1&pageSize=5')
  await call('资产审核列表(listAssetTag)', `/da/asset/listAssetTag?pageNum=1&pageSize=5&projectCode=${PROJECT_CODE}`)
  await call('敏感等级 list', '/da/sensitiveLevel/list?pageNum=1&pageSize=10')
  await call('质量任务 list', '/da/quality/qualityTask/list?pageNum=1&pageSize=5')
  await call('发现表 list', '/da/discoveryTable/list?pageNum=1&pageSize=5')
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
