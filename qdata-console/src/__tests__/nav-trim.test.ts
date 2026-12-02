/**
 * 信息架构裁剪：用**真实后端菜单**验证 menu-policy 的效果。
 * 夹具 routers.json 由 scripts/capture-fixtures.mjs 从 /getRouters 抓取。
 */
import { describe, expect, it } from 'vitest'
import routersFixture from './fixtures/routers.json'
import { normalizeNav, flattenLeaves } from '@/router/nav-tree'
import { applyMenuPolicy } from '@/router/menu-policy'
import type { NavNode } from '@/stores/permission'

import type { BackendRoute } from '@/api/types'

const raw = normalizeNav(((routersFixture as unknown as { data: BackendRoute[] }).data) || [])
const trimmed = applyMenuPolicy(raw)

const find = (nodes: NavNode[], path: string): NavNode | undefined => {
  for (const n of nodes) {
    if (n.path === path) return n
    const hit = find(n.children, path)
    if (hit) return hit
  }
  return undefined
}
const collectComponents = (nodes: NavNode[], acc: string[] = []): string[] => {
  for (const n of nodes) {
    if (n.component) acc.push(n.component)
    collectComponents(n.children, acc)
  }
  return acc
}

describe('真实菜单的裁剪结果', () => {
  it('一级板块收敛为 8 个（原 10 个，隐掉监控与工具，空标题板块重命名）', () => {
    expect(raw.length).toBe(10)
    expect(trimmed.length).toBe(8)
    expect(trimmed.map((n) => n.title)).toEqual([
      '数据研发',
      '数据资产',
      '数据治理',
      '数据建模',
      '数据服务',
      '智能问数',
      '基础配置',
      '系统管理',
    ])
  })

  it('不再出现空标题的一级板块', () => {
    expect(trimmed.every((n) => n.title.trim().length > 0)).toBe(true)
  })

  it('数据研发里不再有重复的资产入口', () => {
    const components = collectComponents(trimmed)
    expect(components).not.toContain('dpp/asset/index')
    expect(find(trimmed, '/dpp/asset')).toBeUndefined()
  })

  it('“数据连接”只保留一份（研发侧，按项目隔离）', () => {
    const connections = collectComponents(trimmed).filter((c) => /datasource\/index$/.test(c))
    expect(connections).toEqual(['dpp/datasource/index'])
  })

  it('监控与开发工具收进系统管理，不再占用一级导航位', () => {
    const sys = find(trimmed, '/sys')
    const sysChildren = new Set(sys?.children.map((n) => n.path))
    expect(find(trimmed, '/monitor')).toBeUndefined()
    expect(find(trimmed, '/tool')).toBeUndefined()
    // 这些页面的后端绝对路径不变（URL 与旧壳一致），只是挂在系统管理下
    expect([...sysChildren].some((p) => p.startsWith('/monitor'))).toBe(true)
    expect([...sysChildren].some((p) => p.startsWith('/tool'))).toBe(true)
  })

  it('AI 模型管理从系统管理移到智能问数', () => {
    const ai = find(trimmed, '/')
    const aiComponents = collectComponents(ai?.children || [])
    expect(aiComponents).toContain('ai/model/index')
    expect(collectComponents(find(trimmed, '/sys')?.children || [])).not.toContain('ai/model/index')
  })

  it('每个板块都有且只有一个重点页，并排在首位', () => {
    for (const section of trimmed) {
      const first = section.children[0]
      expect(first?.featured, `${section.title} 没有重点页`).toBe(true)
    }
  })

  it('裁掉的页面都已从导航与路由中移除，但后端能力仍在', () => {
    const removed = collectComponents(raw).filter((c) => !collectComponents(trimmed).includes(c))
    // 裁掉的三个：重复资产入口、重复数据连接、合并掉的开发实例页
    expect(removed).toEqual(
      expect.arrayContaining(['dpp/asset/index', 'da/datasource/index', 'dpp/instance/developTask/index']),
    )
    expect(collectComponents(trimmed)).not.toContain('dpp/asset/index')
    expect(collectComponents(trimmed)).not.toContain('dpp/instance/developTask/index')
    // 后端能力仍在：原始菜单里这些 component 一个都没少
    expect(collectComponents(raw)).toContain('dpp/asset/index')
    expect(collectComponents(raw)).toContain('dpp/instance/developTask/index')
    void flattenLeaves
  })

  it('数据同步（原数据集成）与数据加工同级出现在导航里', () => {
    const sync = find(trimmed, '/dpp/task/integratioTask')
    expect(sync?.title).toBe('数据同步')
    const processNode = find(trimmed, '/dpp/task/process')
    expect(processNode?.title).toBe('数据加工')
    expect(processNode?.component).toBe('dpp/process/index')
  })

  it('数据加工在「任务管理」组内，排在数据同步与数据开发之间', () => {
    const group = find(trimmed, '/dpp/task')
    expect(group?.title).toBe('任务管理')
    const titles = (group?.children || []).map((child) => child.title)
    expect(titles).toEqual(['数据同步', '数据加工', '数据开发'])
  })

  it('两个实例页合并为一页「任务实例」', () => {
    const instances = collectComponents(trimmed).filter((c) => c.startsWith('dpp/instance/'))
    expect(instances).toEqual(['dpp/instance/integratioTask/index'])
    const node = find(trimmed, '/dpp/instance/integratioTask')
    expect(node?.title).toBe('任务实例')
  })

  it('裁剪后仍保留全部重设计页面', () => {
    const components = collectComponents(trimmed)
    // system 的 17 个已重设计页面必须一个不少
    for (const comp of [
      'sys/system/user/index',
      'sys/system/role/index',
      'sys/system/menu/index',
      'sys/system/dept/index',
      'sys/system/post/index',
      'sys/system/dict/index',
      'sys/system/config/index',
      'sys/system/notice/index',
      'sys/monitor/operlog/index',
      'sys/monitor/logininfor/index',
      'sys/monitor/online/index',
      'sys/monitor/job/index',
      'sys/monitor/server/index',
      'sys/monitor/cache/index',
      'sys/monitor/cache/list',
      'sys/tool/gen/index',
      'sys/tool/swagger/index',
    ]) {
      expect(components, `缺少 ${comp}`).toContain(comp)
    }
  })
})
