import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defaultMenuPolicy } from '@/router/menu-policy'

/**
 * 类目入口的摆放守卫。
 *
 * 设计原则：类目入口跟着使用处走。
 *  - 集中式「基础配置 → 类目管理」6 页 + 「数据研发 → 设置」2 页不再出现在菜单和视图注册表里；
 *  - 每个用到类目的业务页自己带「管理类目」抽屉（CatManagerDrawer）；
 *  - 抽屉内是共用的 CatTreePanel（不带页头，可嵌进抽屉）。
 */
const here = dirname(fileURLToPath(import.meta.url))
const projectRoot = resolve(here, '../..')
const read = (relative: string) => readFileSync(resolve(projectRoot, relative), 'utf8')

const registrySource = read('src/router/view-registry.ts')

/** 这些类目页应该已经不再单独存在 */
const REMOVED_PAGES = [
  'src/views/att/cat/cleanCat/CleanCatView.vue',
  'src/views/att/cat/modelCat/ModelCatView.vue',
  'src/views/att/cat/assetCat/AssetCatView.vue',
  'src/views/att/cat/dataElemCat/DataElemCatView.vue',
  'src/views/att/cat/qualityCat/QualityCatView.vue',
  'src/views/att/cat/tagCat/TagCatView.vue',
  'src/views/dpp/setting/taskCat/TaskCatView.vue',
  'src/views/dpp/setting/dataDevCat/DataDevCatView.vue',
  'src/views/dpp/setting/CatTreePage.vue',
]

/**
 * 类目入口应该出现的位置 → 页面文件、使用的类目接口、按钮文案。
 * 文案必须写清是哪个类目（不能只写「管理类目」），入口放在页头新建按钮旁边而不是表单里。
 */
const CAT_ENTRYPOINTS: Array<{ page: string; api: string; label: string }> = [
  { page: 'src/views/dpp/task/TaskListView.vue', api: 'taskCatApi', label: '管理任务类目' },
  { page: 'src/views/dpp/process/ProcessTaskView.vue', api: 'dataDevCatApi', label: '管理任务类目' },
  { page: 'src/views/da/quality/QualityTaskView.vue', api: 'qualityCatApi', label: '管理质量类目' },
  { page: 'src/views/dp/dataElem/DataElemView.vue', api: 'dataElemCatApi', label: '管理数据元类目' },
]

describe('类目入口跟着使用处走', () => {
  it('集中式类目页已删除，不再有页面文件', () => {
    for (const page of REMOVED_PAGES) {
      expect(existsSync(resolve(projectRoot, page)), `${page} 应已删除`).toBe(false)
    }
  })

  it('视图注册表里不再登记集中式类目页', () => {
    expect(registrySource).not.toContain("'att/cat/")
    expect(registrySource).not.toContain("'dpp/setting/taskCat/index'")
    expect(registrySource).not.toContain("'dpp/setting/dataDevCat/index'")
  })

  it('菜单策略把集中式类目页隐藏掉', () => {
    const hidden = defaultMenuPolicy.hideComponents || []
    for (const component of [
      'att/cat/cleanCat/index',
      'att/cat/modelCat/index',
      'att/cat/assetCat/index',
      'att/cat/dataElemCat/index',
      'att/cat/qualityCat/index',
      'att/cat/tagCat/index',
      'dpp/setting/taskCat/index',
      'dpp/setting/dataDevCat/index',
    ]) {
      expect(hidden, `菜单没有隐藏 ${component}`).toContain(component)
    }
  })

  it('用到类目的业务页都挂了自己的类目抽屉，按钮文案写清具体类目', () => {
    for (const { page, api, label } of CAT_ENTRYPOINTS) {
      const source = read(page)
      expect(source, `${page} 没有挂 CatManagerDrawer`).toContain('CatManagerDrawer')
      expect(source, `${page} 用错了类目接口（期望 ${api}）`).toContain(api)
      expect(source, `${page} 的按钮文案应为「${label}」`).toContain(label)
    }
  })

  it('质量任务抽屉里不再放类目管理入口（入口在页面右上角）', () => {
    const drawer = read('src/views/da/quality/QualityTaskDrawer.vue')
    expect(drawer).not.toContain('CatManagerDrawer')
    expect(drawer).not.toContain('管理类目')
  })

  it('资产目录提供「按数据域 / 按数仓分层」两种浏览，且不再有第四套「资产类目」', () => {
    const source = read('src/views/da/asset/AssetCatalogView.vue')
    expect(source).not.toContain('assetCatApi')
    expect(source).not.toContain('catCode')
    // 两种浏览方式：业务维度（数据域）+ 技术维度（数仓分层）
    expect(source).toContain('listDataDomain')
    expect(source).toContain('listDataLayer')
    expect(source).toContain('按数据域')
    expect(source).toContain('按数仓分层')
    // 主题域仍作为筛选
    expect(source).toContain('listThemeDomain')
    expect(source).toContain('listTag')
    expect(source).toContain('tagIdList')
  })

  it('基础配置仍保留规则/项目/来源系统三个页面', () => {
    for (const component of [
      'att/rule/cleanRule/index',
      'att/rule/auditRule/index',
      'att/project/index',
      'att/sourceSystem/index',
    ]) {
      expect(registrySource, `注册表缺少 ${component}`).toContain(component)
    }
  })

  it('类目面板是可内嵌的（不带页头），供抽屉复用', () => {
    const panel = read('src/components/cat/CatTreePanel.vue')
    expect(panel).not.toContain('PageHeader')
    expect(read('src/components/cat/CatManagerDrawer.vue')).toContain('CatTreePanel')
  })
})
