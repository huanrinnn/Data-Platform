/**
 * 验证本轮安全/并发修复（需后端已用新 jar 启动在 8080）。
 *
 * 覆盖：
 *  1. 匿名访问：/dpp/etlTask/list、DELETE /dpp/etlTask/{id} 等接口未带 token 必须 401；/captchaImage 仍匿名。
 *  2. 行级清洗规则编译：column 为空也能用 params 编译出表达式（不再被丢成空串）。
 *  3. 表结构接口注入：dataLength / 表名里塞 SQL 片段不能改变语句结构。
 *  4. 运行锁：Redis 里已有别人的锁时，触发执行必须被拒绝（且不能把别人的锁删掉）；跑完必须释放锁。
 *
 * 临时表由外层 PowerShell 用 mysql 建好，脚本只读写不建表。
 */
const BASE = process.env.API_BASE || 'http://127.0.0.1:8080'
const PW = 'J98%FHF#9h@e88h9fre9'
const PROJECT = { id: 1, code: '141883958809440' }
const DS_ID = Number(process.env.DS_ID || 13)
const TABLE = process.env.INJECT_TABLE || ''

import net from 'node:net'

let fails = 0
const check = (label, ok, detail = '') => {
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`)
}

/* ---------------- redis 小客户端（node 直接说 RESP 协议） ---------------- */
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
      if (!sent) {
        if (text.includes('+OK')) {
          sent = true
          buf = Buffer.alloc(0)
          s.write(payload)
        }
        return
      }
      // 增量解析 bulk string：必须等值本身收全，不能只看第一行
      const headerEnd = text.indexOf('\r\n')
      if (headerEnd < 0) return
      const header = text.slice(0, headerEnd)
      const m = header.match(/^\$(-?\d+)$/)
      if (!m) { s.end(); res(header); return }
      const len = Number(m[1])
      if (len < 0) { s.end(); res(null); return }
      const need = headerEnd + 2 + len + 2
      if (Buffer.byteLength(text) >= need) {
        s.end()
        res(text.slice(headerEnd + 2, headerEnd + 2 + len))
      }
    })
    s.on('timeout', () => { s.destroy(); rej(new Error('redis timeout')) })
    s.on('error', rej)
  })
}
async function redisGet(key) {
  return redisCmd('GET', key)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

;(async () => {
  // ---------- 登录 ----------
  const cap = await (await fetch(`${BASE}/captchaImage`)).json()
  check('匿名 /captchaImage 仍可访问', cap.code === 200, `code=${cap.code}`)
  const redisCap = await redisGet(`captcha_codes:${cap.uuid}`)
  const code = cap.captchaEnabled ? String(redisCap || '').replace(/^"|"$/g, '') : ''
  const lg = await (await fetch(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'qData123', code, uuid: cap.uuid }),
  })).json()
  check('登录仍可用', lg.code === 200 && !!lg.token, `code=${lg.code} msg=${lg.msg || ''}`)
  const H = { Authorization: `Bearer ${lg.token}`, 'accept-language': 'zh_CN', 'Content-Type': 'application/json' }
  const call = async (path, init = {}, headers = H) => {
    const r = await fetch(BASE + path, { headers, ...init })
    const t = await r.text()
    try { return { status: r.status, json: JSON.parse(t) } } catch { return { status: r.status, json: { __raw: t.slice(0, 200) } } }
  }

  // ---------- 1) 匿名访问 ----------
  const anon = { 'accept-language': 'zh_CN', 'Content-Type': 'application/json' }
  const anonList = await call('/dpp/etlTask/list?pageNum=1&pageSize=5', {}, anon)
  check('匿名 GET /dpp/etlTask/list 被拒（401）', anonList.json.code === 401, `code=${anonList.json.code} msg=${anonList.json.msg || ''}`)
  const anonDel = await call('/dpp/etlTask/999999', { method: 'DELETE' }, anon)
  check('匿名 DELETE /dpp/etlTask/{id} 被拒（401）', anonDel.json.code === 401, `code=${anonDel.json.code}`)
  const anonDs = await call(`/da/dataSource/${DS_ID}`, {}, anon)
  check('匿名 GET /da/dataSource/{id} 被拒（401）', anonDs.json.code === 401, `code=${anonDs.json.code}`)
  const anonLog = await call('/dpp/etlTaskInstance/getLogByTaskInstanceId?taskInstanceId=1', {}, anon)
  check('匿名读实例日志被拒（401）', anonLog.json.code === 401, `code=${anonLog.json.code}`)
  const authList = await call('/dpp/etlTask/list?pageNum=1&pageSize=5')
  check('带 token 的同一接口正常返回', authList.json.code === 200, `code=${authList.json.code}`)

  // ---------- 2) 行级规则编译 ----------
  const compile = (column, steps) => call('/att/cleanRule/compile', { method: 'POST', body: JSON.stringify({ column, steps }) })
  const dedup = await compile('', [{ code: 'DEDUP_BY_COLUMNS', params: { columns: '`id`', orderBy: '`code`', orderDir: 'DESC' } }])
  check(
    '行级去重规则（column 为空）能编译',
    dedup.json.code === 200 && /ROW_NUMBER\(\) OVER \(PARTITION BY `id` ORDER BY `code` DESC\)/.test(String(dedup.json.data)),
    `data=${JSON.stringify(dedup.json.data)}`,
  )
  const expire = await compile('', [{ code: 'EXPIRE_FILTER', params: { column: '`create_time`', days: '7' } }])
  check(
    '行级过期清理规则能编译',
    expire.json.code === 200 && String(expire.json.data).includes('DATE_SUB(NOW(), INTERVAL 7 DAY)'),
    `data=${JSON.stringify(expire.json.data)}`,
  )
  const incomplete = await compile('', [{ code: 'DEDUP_BY_COLUMNS', params: {} }])
  check('参数不全时返回空串（前端据此拦住保存）', incomplete.json.code === 200 && incomplete.json.data === '', `data=${JSON.stringify(incomplete.json.data)}`)
  const fieldMulti = await compile('name', [{ code: 'TRIM_SPACE' }, { code: 'LENGTH_LIMIT', params: { maxLen: '5' } }])
  check('字段级多步套娃不受影响', fieldMulti.json.data === 'LEFT(TRIM(name), 5)', `data=${JSON.stringify(fieldMulti.json.data)}`)

  // ---------- 3) 表结构接口注入 ----------
  if (TABLE) {
    const colCheck = async (label) => {
      const cols = await call('/da/dataSource/columnsList', { method: 'POST', body: JSON.stringify({ id: DS_ID, type: 'MySql', tableName: TABLE }) })
      const name = (cols.json.data || []).find((c) => String(c.engName).toLowerCase() === 'name')
      return { name, label }
    }
    const fileDs = (await call(`/da/dataSource/${DS_ID}`)).json.data || {}
    const cfg = JSON.parse(fileDs.datasourceConfig || '{}')
    const basePayload = {
      datasourceType: fileDs.datasourceType, datasourceConfig: fileDs.datasourceConfig,
      ip: fileDs.ip, port: fileDs.port, dbname: cfg.dbname, tableName: TABLE,
    }
    // 长度里塞 SQL
    const injectLen = await call('/da/dataSource/modifyColumnType', {
      method: 'POST',
      body: JSON.stringify({ ...basePayload, columnsList: [{ colName: 'name', dataType: 'varchar', dataLength: '10); DROP TABLE qdata.dpp_etl_task; --' }] }),
    })
    const existsAfter = await call('/da/dataSource/columnsList', { method: 'POST', body: JSON.stringify({ id: DS_ID, type: 'MySql', tableName: TABLE }) })
    const stillThere = (existsAfter.json.data || []).some((c) => String(c.engName).toLowerCase() === 'name')
    check('长度注入：接口未把 SQL 片段拼进语句（临时表仍在）', stillThere, `code=${injectLen.json.code} data=${JSON.stringify(injectLen.json.data)}`)
    const colInfo = (existsAfter.json.data || []).find((c) => String(c.engName).toLowerCase() === 'name')
    check('非法长度不会改变列类型（回退为默认 varchar）', /varchar/i.test(String(colInfo?.columnType)), `type=${colInfo?.columnType} len=${colInfo?.columnLength}`)
    // 表名里塞反引号 + SQL
    const injectTable = await call('/da/dataSource/modifyColumnType', {
      method: 'POST',
      body: JSON.stringify({ ...basePayload, tableName: '`; DROP TABLE qdata.dpp_etl_task; --', columnsList: [{ colName: 'name', dataType: 'varchar', dataLength: '10' }] }),
    })
    check('表名注入：反引号被转义，语句未被执行（返回失败/0 列）', injectTable.json.code !== 200 || injectTable.json.data === 0, `code=${injectTable.json.code} data=${JSON.stringify(injectTable.json.data)}`)
  } else {
    console.log('SKIP  注入用例（未传 INJECT_TABLE）')
  }

  // ---------- 4) 运行锁 ----------
  const cats = (await call('/att/dataDevCat/list')).json.data || []
  const procCat = cats.find((c) => c.name === '数据加工')
  if (!procCat) throw new Error('缺少「数据加工」类目')
  const dsList = (await call(`/da/dataSource/dpp/list?pageNum=1&pageSize=100&projectCode=${PROJECT.code}`)).json.data?.rows || []
  const ds = dsList.find((d) => d.id === DS_ID)
  const dsCfg = JSON.parse(ds.datasourceConfig || '{}')
  const nodeCode = Number(String(Date.now()).slice(-11) + '2')
  const node = {
    code: nodeCode, name: '锁验证 SQL', taskType: 'SQL', componentType: '1', version: 1, priority: 'MEDIUM',
    failRetryTimes: 0, failRetryInterval: 1, timeout: 0, delayTime: 0, cpuQuota: -1, memoryMax: -1,
    projectId: PROJECT.id, projectCode: PROJECT.code,
    taskParams: {
      sql: 'SELECT 1 AS ok;', sqlType: 0, taskType: 'SQL', componentType: 51, taskPriority: 'MEDIUM',
      datasourceId: DS_ID, typaCode: ds.datasourceType,
      datasources: { ip: ds.ip, port: ds.port, dbname: dsCfg.dbname, datasourceId: DS_ID, datasource_id: DS_ID, datasourceType: ds.datasourceType, datasourceConfig: ds.datasourceConfig },
      failRetryTimes: 0, failRetryInterval: 1, delayTime: 0, localParams: [], segm: '', limit: 100, displayRows: 5,
    },
  }
  const relations = [{ name: '', preTaskCode: 0, preTaskVersion: 0, postTaskCode: nodeCode, postTaskVersion: 1, conditionType: 'NONE', conditionParams: {} }]
  const baseCfg = {
    name: `lock_verify_${Date.now().toString().slice(-6)}`, type: '3', catCode: procCat.code,
    projectId: PROJECT.id, projectCode: Number(PROJECT.code), personCharge: '1', contactNumber: '15888888888',
    description: '运行锁验证', executionType: 'PARALLEL', crontab: '0 0 2 * * ?', scheduler: 'QUARTZ', actuator: 'JDBC',
  }
  const draft = await call('/dpp/etlTask/createEtlTaskFront', { method: 'POST', body: JSON.stringify({ ...baseCfg, draftJson: '{}' }) })
  const taskId = draft.json.data?.id
  const taskCode = draft.json.data?.code
  await call('/dpp/etlTask/createEtlTaskFrontPostposition', {
    method: 'POST',
    body: JSON.stringify({
      ...baseCfg, id: String(taskId), code: taskCode, version: 1, releaseState: '0',
      locations: [{ taskCode: nodeCode, x: 0, y: 0 }],
      taskRelationJson: JSON.stringify(relations), taskDefinitionList: JSON.stringify([node]),
    }),
  })
  const lockKey = `dpp:data-development:run:${taskId}`

  const waitInstance = async (before) => {
    let latest = null
    for (let i = 0; i < 15; i++) {
      await sleep(2000)
      const list = await call(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=5&taskId=${taskId}`)
      latest = (list.json.data?.rows || [])[0]
      if (latest && latest.id !== before && ['5', '6', '7', '9', '13'].includes(String(latest.status))) return latest
    }
    return latest
  }
  const firstList = await call(`/dpp/etlTaskInstance/list?pageNum=1&pageSize=5&taskId=${taskId}`)
  let lastId = (firstList.json.data?.rows || [])[0]?.id

  // 模拟"另一个实例正在跑"：先在 Redis 里放一把别人的锁
  await redisCmd('SET', lockKey, 'someone-else', 'EX', '120')
  await call(`/dpp/etlTask/startDppEtlTask/${taskId}`, { method: 'PUT' })
  const blocked = await waitInstance(lastId)
  lastId = blocked?.id ?? lastId
  check(
    '已有运行锁时触发被拒绝（不会并行跑）',
    String(blocked?.status) === '6' && /still running|previous execution|运行中|正在运行/i.test(String(blocked?.remark || '')),
    `status=${blocked?.status} remark=${String(blocked?.remark || '').slice(0, 80)}`,
  )
  const lockAfter = await redisGet(lockKey)
  check('被拒绝的执行没有删掉别人的锁', lockAfter === 'someone-else', `value=${lockAfter}`)

  // 清掉锁再跑：应成功，且跑完后锁被释放
  await redisCmd('DEL', lockKey)
  await call(`/dpp/etlTask/startDppEtlTask/${taskId}`, { method: 'PUT' })
  const okRun = await waitInstance(lastId)
  lastId = okRun?.id ?? lastId
  check('清掉锁后执行成功', String(okRun?.status) === '7', `status=${okRun?.status} remark=${String(okRun?.remark || '').slice(0, 60)}`)
  await sleep(1500)
  const lockEnd = await redisGet(lockKey)
  check('执行结束后锁已释放', lockEnd === null, `value=${lockEnd}`)

  // 收尾：删任务
  const del = await call(`/dpp/etlTask/${taskId}`, { method: 'DELETE' })
  console.log(`CLEANUP taskId=${taskId} deleteCode=${del.json.code}`)
  console.log(`\n=== ${fails === 0 ? '全部通过' : fails + ' 项失败'} ===`)
  process.exit(fails === 0 ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
