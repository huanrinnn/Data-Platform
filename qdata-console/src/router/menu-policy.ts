import type { NavNode } from '@/stores/permission'

/**
 * 菜单裁剪策略（不修改后端 `system_menu`）。
 *
 * 后端 `getRouters` 是**能力清单**，不等于**产品导航**：它按历史模块堆积，
 * 同一个业务对象常有两个入口。新前端在组树后套一层策略，做三件事：
 *   1. 去掉真正的重复入口（hide），保留一个权威页面；
 *   2. 把散落的同类能力收拢到同一个一级板块（move + hideSection）；
 *   3. 把泛化/空标题的板块重命名，并按使用者心智排序（rename + order）；
 *   4. 标出每个板块的「重点页」（featured），用于工作台与置顶。
 *
 * 所有裁剪都是**声明式**的：改这里即可回退，后端与旧壳不受影响。
 */
export interface MenuPolicy {
  /** 彻底隐藏的页面（按后端 component 字符串） */
  hideComponents: string[]
  /** 整块隐藏的一级板块（按板块 path，通常配合 move 把子页搬走后使用） */
  hideSections: string[]
  /** 一级板块重命名：板块 path → 新标题 */
  sectionTitles: Record<string, string>
  /** 页面重命名：component → 新标题（合并后常需要改名） */
  componentTitles: Record<string, string>
  /** 把页面移动到另一个板块：component → 目标板块 path */
  moveComponents: Record<string, string>
  /**
   * 只剩一个子页的分组，直接"拍平"成一级菜单项（分组标题保留）。
   * 用途：数据质量的「任务 / 日志」两页合并成一页后，菜单不该再套一层折叠，
   * 应该像「数据同步」那样直接是一个可点的页面。
   */
  flattenSections?: string[]
  /** 一级板块顺序（未列出的排在最后） */
  sectionOrder: string[]
  /** 每个板块的重点页（component），用于置顶与工作台展示 */
  featured: Record<string, string[]>
  /**
   * 注入新页面（后端菜单里没有、由新前端自己加的入口）。
   * 现状：后端 `system_menu` 里没有「数据加工」这个能力，但它和「数据集成」是同级的产品页面，
   * 又不想动后端菜单表，所以在这里声明式插入。
   */
  injectNodes: Array<{
    /** 挂在哪个节点下（path） */
    parentPath: string
    path: string
    title: string
    component: string
    /** 插到哪个 component 之后；不填则追加到末尾 */
    afterComponent?: string
    icon?: string
  }>
}

/**
 * 当前默认策略。
 *
 * 盘点依据（真实菜单树，见 docs/qdata-console/information-architecture.md）：
 *  - dpp「项目资产」与 da「资产地图」是同一对象的两套页面 → 保留数据资产，去掉研发侧重复入口；
 *  - dpp「数据连接」与 da「数据连接」共用 da_datasource 表、两套接口 → 保留研发侧（按项目隔离、已重设计）；
 *  - 系统监控 / 系统工具作为一级板块占用导航位，实际是低频运维动作 → 收进「系统管理」；
 *  - 一级板块 `/` 无标题（只为挂智能问数）→ 重命名为「智能问数」；
 *  - 「基础管理」名不副实（规则/项目/来源系统/类目）→ 重命名为「基础配置」。
 */
export const defaultMenuPolicy: MenuPolicy = {
  hideComponents: [
    // 与数据资产重复：研发视角的资产清单将在「数据资产」里用"项目范围"筛选表达
    'dpp/asset/index',
    // 与研发侧数据连接重复：同表同能力，保留 dpp 那份（按项目隔离）
    'da/datasource/index',
    // 实测后端实例列表并不按 taskType 过滤（1/2/3/4 都返回 16 条，不带参数返回 40 条），
    // 旧壳"开发实例"与"集成实例"拿到的是同一份数据 → 合并为「任务实例」一页
    'dpp/instance/developTask/index',
    // 质量任务与执行日志已合并到「数据质量」一页（左侧任务、右侧日志），旧日志页不再单独出现
    'da/quality/qualityTaskLog/index',
    // 类目入口跟着使用处走：这些集中式类目页不再出现在菜单里，
    // 改为在「数据同步/开发任务」「数据加工」「质量任务」「数据元」「资产目录」页内用「管理类目」抽屉维护。
    'att/cat/cleanCat/index',
    'att/cat/modelCat/index',
    'att/cat/assetCat/index',
    'att/cat/dataElemCat/index',
    'att/cat/qualityCat/index',
    'att/cat/tagCat/index',
    'dpp/setting/taskCat/index',
    'dpp/setting/dataDevCat/index',
    // 轻量编目阶段不提供建模能力：模型 / 物化 / 标准文档尚未迁移，
    // 等「完整建模」（模型 → 物化 → 资产）接入后再放开。
    'dp/model/index',
    'dp/materializedModel/index',
    'dp/document/search/index',
    'dp/document/national/index',
    'dp/document/industry/index',
    'dp/document/provincial/index',
    'dp/document/group/index',
    // 二次优化：主题域降级为「数据域」下的二级节点，不再单独入口；
    // 业务分类与数据域重复，停止使用（表和接口保留，不再出现在菜单里）。
    'dm/themeDomain/index',
    'dm/businessCategory/index',
    // 未发布 / 已发布元数据表合并成一个「元数据台账」页（用状态筛选），已发布入口不再单独出现
    'meta/released/structured/table/index',
    // 数据服务对普通用户只保留「服务目录」一个入口；
    // 应用/日志/类目属于管理动作，收进目录页右上角的「管理服务」，不再占导航位
    'ds/apiLog/index',
    'ds/client/index',
    'ds/apiCat/index',
  ],
  hideSections: ['/monitor', '/tool'],
  // 数据质量（任务+日志已合并为一页）不再套折叠分组，直接当一级页面
  flattenSections: ['/da/quality'],
  sectionTitles: {
    '/att': '基础配置',
    '/': '智能问数',
    '/sys': '系统管理',
    '/dpp': '数据研发',
    '/da': '数据资产',
    '/dg': '数据治理',
    '/dm': '数据建模',
    '/ds': '数据服务',
  },
  moveComponents: {
    // 资产标签是横切标记，入口放到「基础配置」（原来挂在数据资产下面）
    'att/tag/index': '/att',
    // AI 相关集中到「智能问数」
    'ai/model/index': '/',
    // 低频运维与开发工具收进系统管理
    'sys/monitor/operlog/index': '/sys',
    'sys/monitor/logininfor/index': '/sys',
    'sys/monitor/online/index': '/sys',
    'sys/monitor/job/index': '/sys',
    'sys/monitor/server/index': '/sys',
    'sys/monitor/cache/index': '/sys',
    'sys/monitor/cache/list': '/sys',
    'sys/tool/gen/index': '/sys',
    'sys/tool/swagger/index': '/sys',
  },
  componentTitles: {
    // 两个实例页合并后，剩下这一页要改名为更准确的名字
    'dpp/instance/integratioTask/index': '任务实例',
    // 「数据集成」按用户习惯改叫「同步」：这一页只负责原样搬运
    'dpp/task/integratioTask/index': '数据同步',
    'dpp/setting/taskCat/index': '同步类目',
    // 旧壳「资产地图」是画布式，新页面按"找数据"组织，改叫「资产目录」更直观
    'da/asset/index': '资产目录',
    // 数据服务对普通用户只剩一个入口：服务目录（管理动作收进页面右上角）
    'ds/api/index': '服务目录',
  },
  injectNodes: [
    {
      // 数据加工挂在「任务管理」分组里，位置在「数据同步」和「数据开发」之间：
      // 同步只搬、加工只做派生/清洗、开发写 SQL 脚本，三者是同级任务类型
      parentPath: '/dpp/task',
      path: '/dpp/task/process',
      title: '数据加工',
      component: 'dpp/process/index',
      afterComponent: 'dpp/task/integratioTask/index',
    },
    {
      // 后端菜单没有「变更记录」入口，但 mc_table_log / mc_column_log 一直在写，
      // 页面挂在「元数据管理」下、紧挨元数据台账，追溯补全/发布前后的结构变化
      parentPath: '/dg/meta',
      path: '/dg/meta/changelog',
      title: '变更记录',
      component: 'meta/changelog/index',
      afterComponent: 'meta/unreleased/structured/table/index',
    },
  ],
  sectionOrder: ['/dpp', '/da', '/dg', '/dm', '/ds', '/', '/att', '/sys'],
  featured: {
    // 每个板块的"进来先看这一页"
    '/dpp': ['dpp/task/integratioTask/index'],
    '/da': ['da/asset/index'],
    '/dg': ['mc/task/structured/index'],
    '/dm': ['dm/dataDomain/index'],
    '/ds': ['ds/api/index'],
    '/': ['ai/chat/index/index'],
    '/att': ['att/project/index'],
    '/sys': ['sys/system/user/index'],
  },
}

function sortByPolicy(nodes: NavNode[]): NavNode[] {
  return [...nodes].sort((a, b) => {
    // 重点页（含"其下有重点页"的分组）置顶
    const fa = a.featured ? 0 : 1
    const fb = b.featured ? 0 : 1
    return fa - fb
  })
}

/** 在导航树上应用策略（纯函数，便于测试与回退） */
export function applyMenuPolicy(tree: NavNode[], policy: MenuPolicy = defaultMenuPolicy): NavNode[] {
  const hidden = new Set(policy.hideComponents)
  const hiddenSections = new Set(policy.hideSections)

  // 1) 抠掉隐藏页面，并把需要移动的页面收集出来
  const movedInto = new Map<string, NavNode[]>()
  const strip = (nodes: NavNode[]): NavNode[] =>
    nodes
      .map((node) => {
        if (node.children.length) return { ...node, children: strip(node.children) }
        return node
      })
      .filter((node) => {
        const comp = node.component || ''
        if (hidden.has(comp)) return false
        const target = policy.moveComponents[comp]
        if (target && !node.children.length) {
          const list = movedInto.get(target) || []
          list.push({ ...node, moved: true })
          movedInto.set(target, list)
          return false
        }
        return true
      })

  let result = strip(tree).map((node) => {
    const extra = movedInto.get(node.path)
    const children = extra ? [...node.children, ...extra] : node.children
    return { ...node, children }
  })

  // 2) 整块隐藏（子页已通过 move 搬走）
  result = result.filter((node) => !hiddenSections.has(node.path))

  // 2.1) 摘掉被搬空的分组（原本是 ParentView、现在没有任何子页）
  const pruneEmpty = (nodes: NavNode[]): NavNode[] =>
    nodes
      .map((node) => (node.children.length ? { ...node, children: pruneEmpty(node.children) } : node))
      .filter((node) => !!node.component || node.children.length > 0)
  result = pruneEmpty(result)

  // 2.2) 注入后端菜单里没有、但产品需要的页面
  if (policy.injectNodes?.length) {
    const injectInto = (nodes: NavNode[], parentPath: string): NavNode[] =>
      nodes.map((node) => {
        if (node.path === parentPath) {
          const children = [...node.children]
          for (const spec of policy.injectNodes) {
            if (spec.parentPath !== parentPath) continue
            if (children.some((child) => child.path === spec.path)) continue
            const injected: NavNode = {
              key: spec.path,
              title: spec.title,
              icon: spec.icon,
              path: spec.path,
              component: spec.component,
              hidden: false,
              migrated: true,
              children: [],
            }
            const anchor = spec.afterComponent
              ? children.findIndex((child) => child.component === spec.afterComponent)
              : -1
            if (anchor >= 0) children.splice(anchor + 1, 0, injected)
            else children.push(injected)
          }
          return { ...node, children }
        }
        if (!node.children.length) return node
        return { ...node, children: injectInto(node.children, parentPath) }
      })
    for (const parentPath of new Set(policy.injectNodes.map((spec) => spec.parentPath))) {
      result = injectInto(result, parentPath)
    }
  }

  // 3) 重命名（板块级 + 页面级）
  result = result.map((node) => {
    const title = policy.sectionTitles[node.path]
    return title ? { ...node, title } : node
  })

  const renameComponents = (nodes: NavNode[]): NavNode[] =>
    nodes.map((node) => {
      const title = node.component ? policy.componentTitles[node.component] : undefined
      return {
        ...node,
        title: title || node.title,
        children: node.children.length ? renameComponents(node.children) : node.children,
      }
    })
  result = renameComponents(result)

  // 3.5) 只有一个子页的分组 → 拍平成该层级下的可点页面（保留分组标题与图标）
  if (policy.flattenSections?.length) {
    const flattenSet = new Set(policy.flattenSections)
    // 必须递归：/da/quality 是二级节点，只处理顶级节点不会有任何效果
    const flatten = (nodes: NavNode[]): NavNode[] =>
      nodes.map((node) => {
        if (flattenSet.has(node.path) && node.children.length === 1) {
          const only = node.children[0]
          return {
            ...only,
            title: node.title,
            icon: node.icon || only.icon,
            children: flatten(only.children),
          }
        }
        return node.children.length ? { ...node, children: flatten(node.children) } : node
      })
    result = flatten(result)
  }

  // 4) 一级顺序 + 板块内重点页置顶
  const orderIndex = new Map(policy.sectionOrder.map((path, index) => [path, index]))
  result = [...result].sort((a, b) => {
    const ia = orderIndex.has(a.path) ? (orderIndex.get(a.path) as number) : 999
    const ib = orderIndex.has(b.path) ? (orderIndex.get(b.path) as number) : 999
    return ia - ib
  })

  const markFeatured = (nodes: NavNode[], sectionPath: string): NavNode[] => {
    const featuredSet = new Set(policy.featured[sectionPath] || [])
    return nodes.map((node) => {
      const children = node.children.length ? markFeatured(node.children, sectionPath) : []
      // 分组自身不含 component，若其下有重点页，则整组也视为重点（置顶）
      const featured = featuredSet.has(node.component || '') || children.some((child) => child.featured)
      return { ...node, featured, children }
    })
  }

  return result.map((node) => ({
    ...node,
    children: node.children.length ? sortByPolicy(markFeatured(node.children, node.path)) : node.children,
  }))
}
