/**
 * 验证两个"打包后才生效"的修复：
 * 1) 幽灵任务（没有 dpp_etl_task_ext 扩展记录）可以被删除
 * 2) 在线任务改调度（releaseTaskCrontab）生效
 */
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
  const call = async (path, init = {}) => {
    const r = await fetch(BASE + path, { headers: H, ...init })
    const t = await r.text()
    try { return { status: r.status, json: JSON.parse(t) } } catch { return { status: r.status, json: { __raw: t.slice(0, 200) } } }
  }
  let fails = 0
  const check = (label, ok, detail = '') => {
    if (!ok) fails++
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`)
  }

  // ---------- 1. 幽灵任务删除（id 由环境变量传入，需事先在库里插一条无 ext 的任务）----------
  const ghostId = Number(process.env.GHOST_ID || 0)
  if (ghostId) {
    const before = (await call(`/dpp/etlTask/getDppEtlTaskPage?pageNum=1&pageSize=100&type=1&projectCode=${PROJECT.code}`)).json.data?.rows || []
    check('幽灵任务在列表里', before.some((r) => Number(r.id) === ghostId), `总数=${before.length}`)

    const del = await call(`/dpp/etlTask/${ghostId}`, { method: 'DELETE' })
    check('幽灵任务可以删除（不再报"暂无数据"）', del.json.code === 200, `code=${del.json.code} msg=${String(del.json.msg || '').slice(0, 60)}`)

    const after = (await call(`/dpp/etlTask/getDppEtlTaskPage?pageNum=1&pageSize=100&type=1&projectCode=${PROJECT.code}`)).json.data?.rows || []
    check('删除后从列表消失', !after.some((r) => Number(r.id) === ghostId), `总数=${after.length}`)
  } else {
    console.log('（跳过幽灵任务验证：未提供 GHOST_ID）')
  }

  // ---------- 2. 在线任务改调度 ----------
  const taskId = Number(process.env.TASK_ID || 0)
  if (taskId) {
    const task = (await call(`/dpp/etlTask/${taskId}`)).json.data || {}
    console.log(`任务 ${taskId}「${task.name}」status=${task.status} cron=${task.cronExpression || '(空)'}`)

    if (String(task.status) !== '1') {
      const online = await call('/dpp/etlTask/updateReleaseTask', {
        method: 'POST',
        body: JSON.stringify({ id: taskId, code: task.code, releaseState: '1', projectCode: PROJECT.code }),
      })
      check('任务上线', online.json.code === 200, `code=${online.json.code}`)
    }

    const newCron = '0 30 3 * * ?'
    const upd = await call('/dpp/etlTask/releaseTaskCrontab', {
      method: 'POST',
      body: JSON.stringify({ id: taskId, crontab: newCron, projectCode: PROJECT.code }),
    })
    check('在线状态改调度成功', upd.json.code === 200, `code=${upd.json.code} msg=${String(upd.json.msg || '').slice(0, 60)}`)

    const after = (await call(`/dpp/etlTask/${taskId}`)).json.data || {}
    check('新 cron 已生效', String(after.cronExpression || '') === newCron, `cron=${after.cronExpression}`)

    // 还原成"仅手动执行"，避免留下每天 3:30 的定时
    await call('/dpp/etlTask/releaseTaskCrontab', {
      method: 'POST',
      body: JSON.stringify({ id: taskId, crontab: '0 0 0 1 1 ? 2099', projectCode: PROJECT.code }),
    })
    await call('/dpp/etlTask/updateReleaseTask', {
      method: 'POST',
      body: JSON.stringify({ id: taskId, code: task.code, releaseState: '0', projectCode: PROJECT.code }),
    })
    console.log('（已还原调度并下线）')
  } else {
    console.log('（跳过调度验证：未提供 TASK_ID）')
  }

  console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
