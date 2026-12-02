/**
 * 逐页冒烟：模拟 17 个 system 页面挂载时的请求，校验返回形状可被页面消费。
 * 通过 Vite 代理（http://127.0.0.1:82/api）发起，等价于浏览器里的调用。
 */
const PROXY = process.env.PROXY || 'http://127.0.0.1:82/api'

const PASSWORD = 'J98%FHF#9h@e88h9fre9'

async function redisGet(key) {
  const net = await import('node:net')
  const cmd = (...p) => `*${p.length}\r\n` + p.map((x) => `$${Buffer.byteLength(x)}\r\n${x}\r\n`).join('')
  return new Promise((res, rej) => {
    const s = net.connect(16379, '127.0.0.1')
    let b = ''
    let a = false
    s.setTimeout(5000)
    s.on('connect', () => s.write(cmd('AUTH', PASSWORD)))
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

async function login() {
  const cap = await (await fetch(`${PROXY}/captchaImage`)).json()
  const code = cap.captchaEnabled ? (await redisGet(`captcha_codes:${cap.uuid}`)).replace(/^"|"$/g, '') : ''
  const r = await fetch(`${PROXY}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'accept-language': 'zh_CN' },
    body: JSON.stringify({ username: 'admin', password: 'qData123', code, uuid: cap.uuid }),
  })
  const j = await r.json()
  if (!j.token) throw new Error('login failed: ' + j.msg)
  return j.token
}

let token = ''
/** 当前项目 code，登录后解析；dpp 接口必须带上 */
let PROJECT_CODE = ''
const call = async (path, params) => {
  let url = PROXY + path
  if (params) {
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') qs.append(k, String(v))
    url += '?' + qs
  }
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}`, 'accept-language': 'zh_CN' } })
  return JSON.parse(await r.text())
}

const results = []
function record(page, ok, detail) {
  results.push({ page, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${page}${detail ? ' — ' + detail : ''}`)
}

const isRows = (j) => Array.isArray(j?.rows) && typeof j?.total !== 'undefined'
const isList = (j) => Array.isArray(j?.data)
/** 三种分页形态任一都算通过（顶层 rows / data 数组 / data.{rows,total}；空结果 rows 可能为 null） */
const isPaged = (j) =>
  Array.isArray(j?.rows) ||
  Array.isArray(j?.data) ||
  (j?.data && typeof j.data === 'object' && ('rows' in j.data || 'total' in j.data))
const isObj = (j) => j && typeof j === 'object' && j.code === 200

// 每个页面：挂载时会发的请求 + 期望的返回形状
const pages = [
  {
    page: '用户管理',
    steps: [
      ['/system/user/list', { pageNum: 1, pageSize: 20 }, isRows],
      ['/system/user/deptTree', undefined, isList],
      ['/system/dict/data/type/sys_normal_disable', undefined, isList],
      ['/system/role/optionselect', undefined, isList],
      ['/system/post/optionselect', undefined, isList],
    ],
  },
  {
    page: '部门管理',
    steps: [
      ['/system/dept/list', undefined, isList],
      ['/system/dict/data/type/sys_normal_disable', undefined, isList],
    ],
  },
  {
    page: '岗位管理',
    steps: [
      ['/system/post/list', { pageNum: 1, pageSize: 20 }, isRows],
      ['/system/dict/data/type/sys_normal_disable', undefined, isList],
    ],
  },
  {
    page: '角色管理',
    steps: [
      ['/system/role/list', { pageNum: 1, pageSize: 20 }, isRows],
      ['/system/menu/roleMenuTreeselect/2', undefined, (j) => Array.isArray(j?.checkedKeys) && Array.isArray(j?.menus)],
      ['/system/role/deptTree/2', undefined, (j) => Array.isArray(j?.depts) && Array.isArray(j?.checkedKeys)],
      ['/system/role/authUser/allocatedList', { roleId: 2, pageNum: 1, pageSize: 10 }, isRows],
      ['/system/role/authUser/unallocatedList', { roleId: 2, pageNum: 1, pageSize: 10 }, isRows],
      ['/system/role/optionselect', undefined, isList],
    ],
  },
  {
    page: '菜单管理',
    steps: [
      ['/system/menu/list', undefined, isList],
      ['/system/menu/treeselect', undefined, isList],
    ],
  },
  {
    page: '字典管理',
    steps: [
      ['/system/dict/type/list', { pageNum: 1, pageSize: 20 }, isRows],
      ['/system/dict/data/list', { dictType: 'sys_normal_disable', pageNum: 1, pageSize: 20 }, isRows],
    ],
  },
  {
    page: '参数设置',
    steps: [['/system/config/list', { pageNum: 1, pageSize: 20 }, isRows]],
  },
  {
    page: '通知公告',
    steps: [['/system/notice/list', { pageNum: 1, pageSize: 20 }, isRows]],
  },
  {
    page: '操作日志',
    steps: [['/monitor/operlog/list', { pageNum: 1, pageSize: 20 }, isRows]],
  },
  {
    page: '登录日志',
    steps: [['/monitor/logininfor/list', { pageNum: 1, pageSize: 20 }, isRows]],
  },
  {
    page: '在线用户',
    steps: [['/monitor/online/list', undefined, isRows]],
  },
  {
    page: '定时任务',
    steps: [
      ['/monitor/job/list', { pageNum: 1, pageSize: 20 }, isRows],
      ['/monitor/jobLog/list', { pageNum: 1, pageSize: 10 }, isRows],
      ['/system/dict/data/type/sys_job_group', undefined, isList],
    ],
  },
  {
    page: '服务监控',
    steps: [['/monitor/server', undefined, (j) => !!(j?.data?.cpu && j?.data?.mem && j?.data?.jvm && j?.data?.sys)]],
  },
  {
    page: '缓存监控',
    steps: [['/monitor/cache', undefined, (j) => !!(j?.data?.info && Array.isArray(j?.data?.commandStats))]],
  },
  {
    page: '缓存列表',
    steps: [['/monitor/cache/getNames', undefined, isList]],
  },
  {
    page: '代码生成',
    steps: [
      ['/tool/gen/list', { pageNum: 1, pageSize: 20 }, isRows],
      ['/tool/gen/db/list', { pageNum: 1, pageSize: 10 }, isRows],
    ],
  },
  {
    page: '个人中心',
    steps: [
      ['/system/user/profile', undefined, (j) => !!j?.data?.userName],
      ['/system/dict/data/type/sys_user_sex', undefined, isList],
    ],
  },

  // ---------- dpp 数据研发 ----------
  {
    page: '数据源（dpp）',
    steps: [
      // 必须带 projectCode，否则后端直接返回空页（这正是"数据源为空"的根因）
      ['/da/dataSource/dpp/list', () => ({ pageNum: 1, pageSize: 20, projectCode: PROJECT_CODE }), isPaged],
      ['/att/project/list', { pageNum: 1, pageSize: 50 }, isPaged],
    ],
  },
  {
    page: '数据集成类目',
    steps: [['/att/taskCat/list', undefined, isList]],
  },
  {
    page: '数据开发类目',
    steps: [['/att/dataDevCat/list', undefined, isList]],
  },
  {
    page: '数据集成任务',
    steps: [
      ['/dpp/etlTask/getDppEtlTaskPage', () => ({ pageNum: 1, pageSize: 20, type: '1', projectCode: PROJECT_CODE }), isPaged],
      ['/att/taskCat/list', undefined, isList],
    ],
  },
  {
    page: '数据开发任务',
    steps: [
      ['/dpp/etlTask/getDppEtlTaskPage', () => ({ pageNum: 1, pageSize: 20, type: '3', projectCode: PROJECT_CODE }), isPaged],
      ['/att/dataDevCat/list', undefined, isList],
    ],
  },
  {
    page: '敏感等级',
    steps: [
      ['/da/sensitiveLevel/list', () => ({ pageNum: 1, pageSize: 20 }), isPaged],
    ],
  },
  {
    page: '资产审核',
    steps: [
      ['/da/assetOperateApply/list', () => ({ pageNum: 1, pageSize: 20 }), isPaged],
    ],
  },
  {
    page: '数据质量',
    steps: [
      ['/dpp/qualityTask/list', () => ({ pageNum: 1, pageSize: 20, projectCode: PROJECT_CODE }), isPaged],
      ['/dpp/qualityLog/list', () => ({ pageNum: 1, pageSize: 20 }), isPaged],
    ],
  },
  {
    page: '资产目录',
    steps: [
      ['/da/asset/list', () => ({ pageNum: 1, pageSize: 20, projectCode: PROJECT_CODE }), isPaged],
      ['/da/asset/getTreeData', undefined, isList],
      ['/da/assetColumn/getColumnByAssetId', () => ({ assetId: 34 }), isList],
    ],
  },
  {
    page: '数据加工',
    steps: [
      ['/dpp/etlTask/getDppEtlTaskPage', () => ({ pageNum: 1, pageSize: 20, type: '3', projectCode: PROJECT_CODE }), isPaged],
      ['/da/dataSource/dpp/list', () => ({ pageNum: 1, pageSize: 100, projectCode: PROJECT_CODE }), isPaged],
      ['/att/dataDevCat/list', undefined, isList],
    ],
  },
  {
    page: '成员角色管理',
    steps: [
      ['/att/projectUserRel/list', () => ({ pageNum: 1, pageSize: 20, projectId: 1 }), isPaged],
      ['/att/projectUserRel/role/list', () => ({ pageNum: 1, pageSize: 20, projectId: 1 }), isPaged],
    ],
  },
  {
    page: '任务实例（合并页）',
    steps: [['/dpp/etlTaskInstance/list', () => ({ pageNum: 1, pageSize: 20, projectCode: PROJECT_CODE }), isPaged]],
  },
]

;(async () => {
  token = await login()

  // 项目上下文：取 id 最小的项目（与前端的默认选择一致）
  const projects = await call('/att/project/list', { pageNum: 1, pageSize: 50 })
  const projectRows = projects.data?.rows || []
  const picked = [...projectRows].sort((a, b) => a.id - b.id)[0]
  PROJECT_CODE = picked?.code || ''
  console.log(`登录成功；项目上下文 = ${picked?.name ?? '(无)'} / ${PROJECT_CODE}\n`)
  console.log('开始逐页冒烟（通过 Vite 代理）\n')
  for (const { page, steps } of pages) {
    let okAll = true
    const details = []
    for (const [path, paramsRef, check] of steps) {
      const params = typeof paramsRef === 'function' ? paramsRef() : paramsRef
      try {
        const j = await call(path, params)
        if (j.code !== 200) { okAll = false; details.push(`${path} code=${j.code} msg=${j.msg}`); continue }
        if (!check(j)) { okAll = false; details.push(`${path} 形状不符 keys=${Object.keys(j).join(',')}`) }
      } catch (e) {
        okAll = false
        details.push(`${path} ERR ${e.message}`)
      }
    }
    record(page, okAll, okAll ? `${steps.length} 个请求形状正确` : details.join(' | '))
  }
  const pass = results.filter((r) => r.ok).length
  console.log(`\n=== 合计 ${pass}/${results.length} 个页面冒烟通过 ===`)
  process.exit(pass === results.length ? 0 : 1)
})().catch((e) => { console.log('FATAL', e.message); process.exit(1) })
