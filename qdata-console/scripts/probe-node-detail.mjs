/** 验证前端「节点」页签将拿到的数据（日志接口列表 + 逐条详情合并）。 */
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
  const get = async (p) => (await fetch(BASE + p, { headers: H })).json()

  const log = await get(`/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=${INSTANCE_ID}`)
  const brief = log.data?.nodeInstanceList || []
  console.log(`实例 ${INSTANCE_ID} 状态=${log.data?.status}，日志 ${String(log.data?.log || '').length} 字`)
  console.log(`节点数=${brief.length}（日志接口只给 id/name/nodeCode/status）\n`)

  for (const node of brief) {
    const detail = (await get(`/dpp/etlNodeInstance/${node.id}`)).data || {}
    const role = String(detail.componentType) === '1' ? '读取' : String(detail.componentType) === '91' ? '写入' : '节点'
    console.log(`[${role}] ${detail.name}`)
    console.log(`   状态=${detail.status}  执行器=${detail.nodeType || '—'}`)
    console.log(`   开始=${detail.startTime || '—'}  结束=${detail.endTime || '—'}`)
    console.log(`   提交=${detail.submitTime || '—'}  重试=${detail.retryTimes ?? 0}`)
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
