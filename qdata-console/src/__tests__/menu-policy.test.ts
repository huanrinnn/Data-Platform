/**
 * menu-policy 单测：裁剪层是本次"信息架构重设计"的核心，必须可验证、可回退。
 */
import { describe, expect, it } from 'vitest'
import { applyMenuPolicy, defaultMenuPolicy, type MenuPolicy } from '@/router/menu-policy'
import type { NavNode } from '@/stores/permission'

function node(path: string, title: string, opts: Partial<NavNode> = {}): NavNode {
  return {
    key: path,
    title,
    path,
    hidden: false,
    migrated: true,
    children: [],
    ...opts,
  }
}

function tree(): NavNode[] {
  return [
    node('/dpp', '数据研发', {
      children: [
        node('/dpp/datasource', '数据连接', { component: 'dpp/datasource/index' }),
        node('/dpp/asset', '项目资产', { component: 'dpp/asset/index' }),
        node('/dpp/task', '任务管理', {
          children: [node('/dpp/task/integratioTask', '数据集成', { component: 'dpp/task/integratioTask/index' })],
        }),
      ],
    }),
    node('/da', '数据资产', {
      children: [
        node('/da/asset', '资产地图', { component: 'da/asset/index' }),
        node('/da/datasource', '数据连接', { component: 'da/datasource/index' }),
      ],
    }),
    node('/monitor', '系统监控', {
      children: [
        node('/monitor/online', '在线用户', { component: 'sys/monitor/online/index' }),
        node('/monitor/cache', '缓存监控', { component: 'sys/monitor/cache/index' }),
      ],
    }),
    node('/sys', '系统管理', {
      children: [
        node('/sys/user', '用户管理', { component: 'sys/system/user/index' }),
        node('/sys/log', '日志管理', {
          children: [node('/sys/log/operlog', '操作日志', { component: 'sys/monitor/operlog/index' })],
        }),
      ],
    }),
    node('/', '', { children: [node('/ai', '智能问数', { component: 'ai/chat/index/index' })] }),
    node('/tool', '系统工具', {
      children: [node('/tool/gen', '代码生成', { component: 'sys/tool/gen/index' })],
    }),
  ]
}

const titles = (nodes: NavNode[]) => nodes.map((n) => n.title)
const find = (nodes: NavNode[], path: string): NavNode | undefined => {
  for (const n of nodes) {
    if (n.path === path) return n
    const hit = find(n.children, path)
    if (hit) return hit
  }
  return undefined
}

describe('applyMenuPolicy', () => {
  const result = applyMenuPolicy(tree())

  it('裁掉与数据资产重复的研发侧资产入口', () => {
    expect(find(result, '/dpp/asset')).toBeUndefined()
  })

  it('裁掉重复的数据连接页（保留研发侧那一份）', () => {
    expect(find(result, '/da/datasource')).toBeUndefined()
    expect(find(result, '/dpp/datasource')).toBeDefined()
  })

  it('把监控与开发工具收进系统管理，并隐藏空掉的一级板块', () => {
    expect(find(result, '/monitor')).toBeUndefined()
    expect(find(result, '/tool')).toBeUndefined()
    // 被搬动的节点保留后端给的绝对路径（URL 与旧壳一致），只是层级换了父亲
    const sysChildren = find(result, '/sys')?.children.map((n) => n.path) ?? []
    expect(sysChildren).toContain('/monitor/online')
    expect(sysChildren).toContain('/tool/gen')
    expect(find(result, '/monitor/online')?.moved).toBe(true)
  })

  it('搬空的分组会被摘掉（日志管理只剩两个子页被搬走）', () => {
    const logGroup = find(result, '/sys/log')
    expect(logGroup).toBeUndefined()
  })

  it('空标题板块被重命名，泛化板块改为名副其实', () => {
    expect(titles(result)).toContain('智能问数')
    expect(titles(result)).not.toContain('')
  })

  it('一级板块按策略排序', () => {
    const order = result.map((n) => n.path)
    expect(order.slice(0, 2)).toEqual(['/dpp', '/da'])
    expect(order.indexOf('/sys')).toBeGreaterThan(order.indexOf('/da'))
  })

  it('重点页被标记，并在板块内置顶', () => {
    const dpp = find(result, '/dpp')
    expect(dpp?.children[0]?.path).toBe('/dpp/task')
    const integrated = find(result, '/dpp/task/integratioTask')
    expect(integrated?.featured).toBe(true)
  })

  it('空策略时完全是原树（可回退）', () => {
    const noop: MenuPolicy = {
      hideComponents: [],
      hideSections: [],
      sectionTitles: {},
      componentTitles: {},
      moveComponents: {},
      sectionOrder: [],
      featured: {},
      injectNodes: [],
    }
    const untouched = applyMenuPolicy(tree(), noop)
    expect(untouched.map((n) => n.path)).toEqual(tree().map((n) => n.path))
    expect(find(untouched, '/dpp/asset')).toBeDefined()
    expect(find(untouched, '/monitor')).toBeDefined()
  })

  it('裁剪掉的页面数等于策略命中数（合成树里只放了其中 2 个）', () => {
    const before = countLeaves(tree())
    const after = countLeaves(result)
    // 合成树包含 dpp/asset 与 da/datasource（隐藏 2 个）；
    // 注入节点只有在合成树里存在父节点时才会真正挂上（这里是 /dpp/task）
    const appliedInjects = defaultMenuPolicy.injectNodes.filter((spec) => find(tree(), spec.parentPath)).length
    expect(before - after).toBe(2 - appliedInjects)
  })
})

describe('injectNodes（新前端自有页面）', () => {
  const dgTree = (): NavNode[] => [
    node('/dg', '数据治理', {
      children: [
        node('/dg/meta', '元数据管理', {
          children: [
            node('/dg/meta/task', '采集任务', { component: 'mc/task/structured/index' }),
            node('/dg/meta/management', '元数据台账', { component: 'meta/unreleased/structured/table/index' }),
          ],
        }),
      ],
    }),
  ]

  it('变更记录注入在元数据台账之后', () => {
    const result = applyMenuPolicy(dgTree())
    const meta = find(result, '/dg/meta')
    const paths = meta?.children.map((child) => child.path) || []
    expect(paths).toContain('/dg/meta/changelog')
    expect(paths.indexOf('/dg/meta/changelog')).toBe(paths.indexOf('/dg/meta/management') + 1)
    expect(find(result, '/dg/meta/changelog')?.title).toBe('变更记录')
    expect(find(result, '/dg/meta/changelog')?.component).toBe('meta/changelog/index')
  })
})

function countLeaves(nodes: NavNode[]): number {
  return nodes.reduce((sum, n) => sum + (n.children.length ? countLeaves(n.children) : 1), 0)
}

describe('flattenSections（单子页分组拍平）', () => {
  const tree: NavNode[] = [
    {
      key: '/da',
      title: '数据资产',
      path: '/da',
      icon: '',
      component: '',
      hidden: false,
      migrated: false,
      children: [
        {
          key: '/da/quality',
          title: '数据质量',
          path: '/da/quality',
          icon: 'icon-quality',
          component: '',
          hidden: false,
          migrated: false,
          children: [
            {
              key: '/da/quality/qualityTask',
              title: '数据质量任务',
              path: '/da/quality/qualityTask',
              icon: '',
              component: 'da/quality/qualityTask/index',
              hidden: false,
              migrated: true,
              children: [],
            },
          ],
        },
      ],
    },
  ]

  it('只剩一个子页时，分组变成可点的一级页面（沿用分组标题与图标）', () => {
    const result = applyMenuPolicy(tree, { ...defaultMenuPolicy, flattenSections: ['/da/quality'] })
    const quality = result[0].children.find((n) => n.path === '/da/quality/qualityTask')
    expect(quality).toBeTruthy()
    expect(quality?.title).toBe('数据质量')
    expect(quality?.icon).toBe('icon-quality')
    expect(quality?.component).toBe('da/quality/qualityTask/index')
    expect(quality?.children).toHaveLength(0)
    // 原来的分组节点不应再作为不可点的空壳存在
    expect(result[0].children.some((n) => n.path === '/da/quality' && !n.component)).toBe(false)
  })

  it('有多个子页时不拍平', () => {
    const multi = JSON.parse(JSON.stringify(tree)) as NavNode[]
    multi[0].children[0].children.push({
      key: '/da/quality/log',
      title: '质量任务日志',
      path: '/da/quality/log',
      icon: '',
      component: 'da/quality/otherLog/index',
      hidden: false,
      migrated: true,
      children: [],
    })
    const result = applyMenuPolicy(multi, { ...defaultMenuPolicy, flattenSections: ['/da/quality'] })
    expect(result[0].children.some((n) => n.path === '/da/quality' && n.children.length === 2)).toBe(true)
  })
})