const BASE = 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const KEY = 'AD42F6697B035B75'
const crypto = require('node:crypto')
const net = require('node:net')

function encrypt(text) {
  const buf = Buffer.from(text, 'utf8')
  const padLen = 16 - (buf.length % 16)
  const padded = Buffer.concat([buf, Buffer.alloc(padLen === 16 ? 0 : padLen, 0)])
  const cipher = crypto.createCipheriv('aes-128-cbc', Buffer.from(KEY, 'utf8'), Buffer.from(KEY, 'utf8'))
  cipher.setAutoPadding(false)
  return Buffer.concat([cipher.update(padded), cipher.final()]).toString('base64')
}
function redisGet(key) {
  const cmd = (...p) => `*${p.length}\r\n` + p.map((x) => `$${Buffer.byteLength(x)}\r\n${x}\r\n`).join('')
  return new Promise((res, rej) => {
    const s = net.connect(16379, '127.0.0.1')
    let b = '', a = false
    s.setTimeout(5000)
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
;(async () => {
  const cap = await (await fetch(BASE + '/captchaImage')).json()
  const code = cap.captchaEnabled ? (await redisGet('captcha_codes:' + cap.uuid)).replace(/^"|"$/g, '') : ''
  const lg = await (await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'qData123', code, uuid: cap.uuid }) })).json()
  const H = { Authorization: 'Bearer ' + lg.token, 'accept-language': 'zh_CN' }
  const sqlText = encrypt('select customer_id111, full_name from ods_app_customers limit 5')
  const url = BASE + '/da/dataSource/executeSqlQuery?id=13&pageNum=1&pageSize=5&sqlText=' + encodeURIComponent(sqlText)
  const r = await fetch(url, { headers: H })
  const j = await r.json()
  console.log('code=' + j.code + ' msg=' + JSON.stringify(j.msg))
  console.log('data keys=' + Object.keys(j.data || {}).join(',') + ' rows=' + ((j.data?.data) || []).length)
  console.log('样例=' + JSON.stringify((j.data?.data || [])[0]))
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })