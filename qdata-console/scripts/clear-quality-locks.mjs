/** 清理质量执行器的"运行中"锁（Redis key: executeQualityTask-<taskId>，TTL 20 分钟）。 */
const net = await import('node:net')
const PW = 'J98%FHF#9h@e88h9fre9'

function connect() {
  return new Promise((resolve, reject) => {
    const s = net.connect(16379, '127.0.0.1')
    s.setTimeout(8000)
    s.on('error', reject)
    s.on('timeout', () => { s.destroy(); reject(new Error('redis timeout')) })
    resolve(s)
  })
}

function send(socket, cmdArr) {
  socket.write(`*${cmdArr.length}\r\n` + cmdArr.map((x) => `$${Buffer.byteLength(x)}\r\n${x}\r\n`).join(''))
}

function readReply(socket, pending) {
  // 极简 RESP 解析：只处理 +OK / $n / *n
  return new Promise((resolve) => {
    let buffer = ''
    const onData = (chunk) => {
      buffer += chunk.toString()
      const parse = () => {
        if (/^\+/.test(buffer)) { const i = buffer.indexOf('\r\n'); if (i < 0) return null; return { value: buffer.slice(1, i), used: i + 2 } }
        if (/^\$/.test(buffer)) {
          const i = buffer.indexOf('\r\n'); if (i < 0) return null
          const len = Number(buffer.slice(1, i))
          if (len === -1) return { value: null, used: i + 2 }
          if (buffer.length < i + 2 + len + 2) return null
          return { value: buffer.slice(i + 2, i + 2 + len), used: i + 2 + len + 2 }
        }
        if (/^\*/.test(buffer)) {
          const i = buffer.indexOf('\r\n'); if (i < 0) return null
          const count = Number(buffer.slice(1, i))
          if (count === -1) return { value: [], used: i + 2 }
          let offset = i + 2
          const items = []
          for (let k = 0; k < count; k++) {
            if (buffer[offset] !== '$') return null
            const j = buffer.indexOf('\r\n', offset); if (j < 0) return null
            const len = Number(buffer.slice(offset + 1, j))
            if (buffer.length < j + 2 + len + 2) return null
            items.push(buffer.slice(j + 2, j + 2 + len))
            offset = j + 2 + len + 2
          }
          return { value: items, used: offset }
        }
        return null
      }
      const out = parse()
      if (out) { socket.off('data', onData); buffer = buffer.slice(out.used); resolve(out.value) }
    }
    socket.on('data', onData)
    pending?.()
  })
}

;(async () => {
  const s = await connect()
  await readReply(s, () => send(s, ['AUTH', PW]))
  const reply = await readReply(s, () => send(s, ['KEYS', 'executeQualityTask-*']))
  const keys = Array.isArray(reply) ? reply : []
  console.log(`发现运行中锁 ${keys.length} 个：${keys.join(', ') || '(无)'}`)
  for (const key of keys) {
    await readReply(s, () => send(s, ['DEL', key]))
    console.log(`已删除 ${key}`)
  }
  s.end()
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
