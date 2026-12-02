/** 验证质量任务增删改接口：建任务（含对象+规则）→ 回读 → 删除。 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'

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

  const allColumns = ['customer_id', 'customer_code', 'full_name', 'gender', 'phone', 'email', 'id_card', 'birth_date', 'city', 'registered_at', 'status']
  const evaColumns = allColumns.map((name) => ({ name, label: name }))

  const payload = {
    taskName: `probe_quality_${Date.now().toString().slice(-6)}`,
    catCode: '-1',
    contact: 'admin',
    status: '0',
    priority: 'medium',
    workerGroup: 'default',
    strategy: 'PARALLEL',
    cycle: '0 0 2 * * ?',
    dppQualityTaskObjSaveReqVO: [{ name: '资产质量_ods_app_customers', datasourceId: 13, tableName: 'ods_app_customers' }],
    dppQualityTaskEvaluateSaveReqVO: [
      {
        name: 'full_name_字段非空',
        ruleCode: 'NOT_NULL_VALIDATION',
        ruleName: '字段非空',
        ruleType: 'NOT_NULL_VALIDATION',
        dimensionType: '1',
        warningLevel: '2',
        status: '1',
        evaColumn: 'full_name',
        objName: '资产质量_ods_app_customers',
        tableName: 'ods_app_customers',
        datasourceId: 13,
        rule: JSON.stringify({ evaColumns }),
      },
      {
        name: 'phone_字段长度',
        ruleCode: 'LENGTH_VALIDATION',
        ruleName: '字段长度',
        ruleType: 'LENGTH_VALIDATION',
        dimensionType: '3',
        warningLevel: '2',
        status: '1',
        evaColumn: 'phone',
        objName: '资产质量_ods_app_customers',
        tableName: 'ods_app_customers',
        datasourceId: 13,
        rule: JSON.stringify({ minLength: '11', maxLength: '11', ignoreNullValue: '1', evaColumns }),
      },
    ],
  }

  const createRes = await fetch(`${BASE}/dpp/qualityTask`, { method: 'POST', headers: H, body: JSON.stringify(payload) }).then((r) => r.json())
  console.log(`新建：code=${createRes.code} msg=${JSON.stringify(createRes.msg)} id=${createRes.data}`)
  const id = createRes.data
  if (!id) return

  const back = await fetch(`${BASE}/dpp/qualityTask/${id}`, { headers: H }).then((r) => r.json())
  const d = back.data || {}
  console.log('回读：code=' + back.code + ' 对象=' + ((d.dppQualityTaskObjSaveReqVO || []).length) + ' 规则=' + ((d.dppQualityTaskEvaluateSaveReqVO || d.dppQualityTaskEvaluateRespVOS || []).length))
  if ((d.dppQualityTaskEvaluateRespVOS || [])[0]) {
    const r0 = d.dppQualityTaskEvaluateRespVOS[0]
    console.log(`  规则样例: ${r0.ruleCode} / ${r0.evaColumn} / rule 长度=${String(r0.rule || '').length}`)
  }

  // 列表里能看到（项目级那套）
  const list = await fetch(`${BASE}/dpp/qualityTask/list?pageNum=1&pageSize=50`, { headers: H }).then((r) => r.json())
  const found = (list.data?.rows || []).find((r) => r.id === id)
  console.log(`列表可见：${found ? '是' : '否'}（total=${list.data?.total}）`)

  const offline = await fetch(`${BASE}/dpp/qualityTask/updateDppQualityTaskStatus`, {
    method: 'POST', headers: H, body: JSON.stringify({ id, status: '0' }),
  }).then((r) => r.json())
  console.log(`下线：code=${offline.code} msg=${JSON.stringify(offline.msg)}`)

  const del = await fetch(`${BASE}/dpp/qualityTask/${id}`, { method: 'DELETE', headers: H }).then((r) => r.json())
  console.log(`删除：code=${del.code} msg=${JSON.stringify(del.msg)}`)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
