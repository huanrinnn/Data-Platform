/** 明细接口探针：验证详情/对象类接口的真实字段结构。 */
const BASE = 'http://127.0.0.1:8080'

async function login() {
  const net = await import('node:net')
  const PASSWORD = 'J98%FHF#9h@e88h9fre9'
  const cmd = (...p) => `*${p.length}\r\n` + p.map((x) => `$${Buffer.byteLength(x)}\r\n${x}\r\n`).join('')
  const redisGet = (k) =>
    new Promise((res, rej) => {
      const s = net.connect(16379, '127.0.0.1')
      let b = ''
      let a = false
      s.setTimeout(5000)
      s.on('connect', () => s.write(cmd('AUTH', PASSWORD)))
      s.on('data', (c) => {
        b += c.toString()
        if (!a) {
          if (b.includes('+OK')) { a = true; b = ''; s.write(cmd('GET', k)) }
          return
        }
        const m = b.match(/^\$(\d+)\r\n([\s\S]*?)\r\n/)
        if (m) { s.end(); res(m[2]) }
      })
      s.on('timeout', () => { s.destroy(); rej(new Error('timeout')) })
      s.on('error', rej)
    })

  const cap = await (await fetch(BASE + '/captchaImage')).json()
  const code = cap.captchaEnabled ? (await redisGet(`captcha_codes:${cap.uuid}`)).replace(/^"|"$/g, '') : ''
  const r = await fetch(BASE + '/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'qData123', code, uuid: cap.uuid }),
  })
  const j = await r.json()
  if (!j.token) throw new Error('login failed: ' + j.msg)
  return j.token
}

const shape = (o) => (o === null || o === undefined ? String(o) : Array.isArray(o) ? `Array(${o.length})` : typeof o === 'object' ? Object.keys(o).join(',') : typeof o)

;(async () => {
  const token = await login()
  const get = async (path) => {
    const r = await fetch(BASE + path, { headers: { Authorization: `Bearer ${token}`, 'accept-language': 'zh_CN' } })
    return JSON.parse(await r.text())
  }

  const targets = [
    '/system/user/1',
    '/system/user/profile',
    '/system/user/authRole/1',
    '/system/user/deptTree',
    '/system/role/2',
    '/system/role/deptTree/2',
    '/system/menu/roleMenuTreeselect/2',
    '/system/menu/100',
    '/system/dict/type/1',
    '/system/config/configKey/sys.account.registerUser',
    '/system/notice/alertNotice',
    '/monitor/server',
    '/monitor/cache',
  ]

  for (const path of targets) {
    const j = await get(path)
    const d = j.data
    console.log(`\n${path} -> code=${j.code} data=${shape(d)}`)
    if (Array.isArray(d) && d[0]) {
      console.log('   firstKeys:', Object.keys(d[0]).join(','))
      console.log('   first:', JSON.stringify(d[0]).slice(0, 220))
    } else if (d && typeof d === 'object') {
      for (const [k, v] of Object.entries(d)) {
        if (k === 'info') { console.log('   info keys(sample):', Object.keys(v).slice(0, 8).join(','), '... total', Object.keys(v).length); continue }
        if (k === 'commandStats' && Array.isArray(v)) { console.log('   commandStats[0]:', JSON.stringify(v[0])); continue }
        console.log(`   ${k}: ${shape(v)}${Array.isArray(v) && v[0] ? ' → ' + Object.keys(v[0]).join(',') : ''}`)
      }
    }
  }
})().catch((e) => console.log('FATAL', e.message))
