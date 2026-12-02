/** 诊断：当前是否有执行在进行、最近执行记录、执行器报错。 */
const net = await import('node:net')
const PW = 'J98%FHF#9h@e88h9fre9'
const BASE = 'http://127.0.0.1:8080'

function redisCmd(cmds) {
  // 逐条执行，避免 RESP 多回复解析问题
  return cmds.reduce(async (prev, cmdArr) => {
    const acc = await prev
    const value = await new Promise((resolve, reject) => {
      const s = net.connect(16379, '127.0.0.1')
      let buffer = ''
      s.setTimeout(6000)
      s.on('connect', () => {
        s.write(`*2\r\n${'$'}4\r\nAUTH\r\n${'$'}${Buffer.byteLength(PW)}\r\n${PW}\r\n`)
      })
      s.on('data', (chunk) => {
        buffer += chunk.toString()
        if (buffer.includes('+OK') && !buffer.includes(`\r\n*`)) {
          s.write(`*${cmdArr.length}\r\n` + cmdArr.map((x) => `${'$'}${Buffer.byteLength(x)}\r\n${x}\r\n`).join(''))
        }
        const arr = buffer.match(/^\*\d+\r\n([\s\S]*)$/)
        if (arr) {
          const items = [...arr[1].matchAll(/\$\d+\r\n([\s\S]*?)\r\n/g)].map((m) => m[1])
          s.end()
          resolve(items)
        }
      })
      s.on('timeout', () => { s.destroy(); resolve(null) })
      s.on('error', reject)
    })
    acc[cmdArr.join(' ')] = value
    return acc
  }, Promise.resolve({}))
}

async function redisGet(key) {
  const out = await redisCmd([['GET', key]])
  return Object.values(out)[0]
}

async function redisKeys(pattern) {
  const out = await redisCmd([['KEYS', pattern]])
  return Object.values(out)[0] || []
}

;(async () => {
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  const code = cap.captchaEnabled ? (await redisGet(`captcha_codes:${cap.uuid}`) || [''])[0] : ''
  const cleanCode = String(code || '').replace(/^"|"$/g, '')
  const lg = await (await fetch(`${BASE}/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'qData123', code: cleanCode, uuid: cap.uuid }),
  })).json()
  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN' }

  const locks = await redisKeys('executeQualityTask-*')
  console.log(`Redis 运行中锁：${locks.length ? locks.join(', ') : '(无)'}`)

  const j = await (await fetch(`${BASE}/dpp/qualityLog/list?pageNum=1&pageSize=6`, { headers: H })).json()
  console.log('\n最近执行记录：')
  for (const r of j.data?.rows || []) {
    console.log(`  id=${r.id} task=${r.qualityId} success=${r.successFlag} start=${r.startTime} end=${r.endTime} problems=${r.problemData}`)
  }
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
