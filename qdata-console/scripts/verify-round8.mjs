/**
 * 第 8 轮修复验证：
 *  A. 节点加载失败（无可用节点）→ 任务实例必须收尾成「失败」，不能永远运行中
 *  B. 遗留实例收尾：有"执行中"标记的实例保持运行中，没标记的被收尾为失败
 *
 * 环境变量：
 *   NODE_TASK_ID       预建好的任务（节点已删）→ 用于 A
 *   FAKE_TASK_ID       带两个假 RUNNING 实例的任务 → 用于 B
 *   FAKE_INSTANCE_IDS  "存活id,残留id"
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const DS_ID = 13
const OWN = { id: 1, code: '141883958809440' }
const sfx = String(Date.now()).slice(-6)

import net from 'node:net'

let fails = 0
const check = (label, ok, detail = '') => {
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`)
}

function redisCmd(...args) {
  const payload = `*${args.length}\r\n` + args.map((a) => `$${Buffer.byteLength(a)}\r\n${a}\r\n`).join('')
  const auth = `*2\r\n$4\r\nAUTH\r\n$${Buffer.byteLength(PW)}\r\n${PW}\r\n`
  return new Promise((res, rej) => {
    const s = net.connect(16379, '127.0.0.1')
    let buf = Buffer.alloc(0)
    let sent = false
    s.setTimeout(5000)
    s.on('connect', () => s.write(auth))
    s.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk])
      const text = buf.toString()
      if (!sent) { if (text.includes('+OK')) { sent = true; buf = Buffer.alloc(0); s.write(payload) } return }
      const headerEnd = text.indexOf('\r\n')
      if (headerEnd < 0) return
      const m = text.slice(0, headerEnd).match(/^\$(-?\d+)$/)
      if (!m) { s.end(); res(text.slice(0, headerEnd)); return }
      const len = Number(m[1])
      if (len < 0) { s.end(); res(null); return }
      if (Buffer.byteLength(text) >= headerEnd + 2 + len + 2) { s.end(); res(text.slice(headerEnd + 2, headerEnd + 2 + len)) }
    })
    s.on('timeout', () => { s.destroy(); rej(new Error('redis timeout')) })
    s.on('error', rej)
  })
}

async function login(username, password) {
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  const code = cap.captchaEnabled ? String((await redisCmd('GET', `captcha_codes:${cap.uuid}`)) || '').replace(/^"|"$/g, '') : ''
  return (await (await fetch(`${BASE}/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, code, uuid: cap.uuid }),
  })).json())
}

const call = (token) => async (path, init = {}) => {
  const r = await fetch(BASE + path, { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'accept-language': 'zh_CN' }, ...init })
  const t = await r.text()
  try { return JSON.parse(t) } catch { return { __raw: t.slice(0, 300) } }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function pollInstance(a, taskId, excludeIds = []) {
  let inst = null
  for (let i = 0; i < 12; i++) {
    await sleep(2000)
    const list = await a(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=20&taskId=${taskId}`)
    const rows = (list.data?.rows || []).filter((r) => !excludeIds.includes(String(r.id)))
    inst = rows[0]
    if (inst && ['5', '6', '7', '9', '13'].includes(String(inst.status))) break
  }
  return inst
}

;(async () => {
  const admin = await login('admin', 'qData123')
  const a = call(admin.token)
  check('管理员登录', admin.code === 200)

  // ---------- A. 无可用节点 ----------
  const taskIdA = process.env.NODE_TASK_ID || ''
  check('A: 任务就绪（节点已由 SQL 删除）', !!taskIdA, `id=${taskIdA}`)
  await a(`/dpp/etlTask/startDppEtlTask/${taskIdA}`, { method: 'PUT' })
  const instA = await pollInstance(a, String(taskIdA))
  check(
    'A: 节点加载失败后实例收尾为失败（不是一直运行中）',
    String(instA?.status) === '6',
    `status=${instA?.status} remark=${String(instA?.remark || '').slice(0, 50)}`,
  )

  // ---------- B. 遗留实例收尾 ----------
  const fakeTaskId = process.env.FAKE_TASK_ID || ''
  const fakeIds = (process.env.FAKE_INSTANCE_IDS || '').split(',').filter(Boolean)
  if (fakeTaskId && fakeIds.length === 2) {
    const [aliveId, deadId] = fakeIds
    await redisCmd('SET', `dpp:task:running:${fakeTaskId}`, aliveId, 'EX', '300')
    await a(`/dpp/etlTask/startDppEtlTask/${fakeTaskId}`, { method: 'PUT' })
    await pollInstance(a, String(fakeTaskId), fakeIds)
    const list = await a(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=20&taskId=${fakeTaskId}`)
    const rows = list.data?.rows || []
    const rowAlive = rows.find((r) => String(r.id) === aliveId)
    const rowDead = rows.find((r) => String(r.id) === deadId)
    check('B: 有运行标记的超时实例保持运行中', String(rowAlive?.status) === '1', `status=${rowAlive?.status}`)
    check('B: 无标记的超时实例被收尾为失败', String(rowDead?.status) === '6', `status=${rowDead?.status}`)
    await redisCmd('DEL', `dpp:task:running:${fakeTaskId}`)
  } else {
    console.log('SKIP B（未传 FAKE_TASK_ID / FAKE_INSTANCE_IDS）')
  }

  for (const id of [taskIdA, fakeTaskId].filter(Boolean)) {
    await a('/dpp/etlTask/updateReleaseJobTask', { method: 'POST', body: JSON.stringify({ id: String(id), releaseState: '0' }) })
    const del = await a(`/dpp/etlTask/${id}`, { method: 'DELETE' })
    console.log(`CLEANUP task=${id} deleteCode=${del.code}`)
  }
  console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
