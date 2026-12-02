/**
 * 守卫：模板里用到的 Naive UI 组件（N 开头）与 Phosphor 图标（Ph 开头）必须在 <script> 里 import。
 *
 * 为什么需要它：
 * - Vue 模板里引用未导入的组件不会编译报错，运行时会渲染成空标签，
 *   表现为"这块内容整块不见了"（曾因此让资产详情的三个页签全部消失）；
 * - 图标同理：`<PhTrash />` 漏 import 时按钮只剩一块空白，而且页面不报错，
 *   只能靠人眼盯截图（历史上反复出现）。渲染函数里的 `h(PhXxx)` 漏 import 会直接抛异常。
 *
 * 这里把两类都静态扫出来，任何一处漏 import 都让单测红。
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

// 本文件在 src/__tests__ 下，上一级就是 src
const root = resolve(__dirname, '..')

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (entry.endsWith('.vue')) out.push(full)
  }
  return out
}

/**
 * 收集文件里所有 import 进来的名字。
 *
 * 不限定来源模块：图标也可能经由本地映射表（如 @/utils/icon）二次导出，
 * 只要名字在某个 import 里出现过，运行时就不会是 undefined。
 * `import { PhX as PhY }` 会把两个名字都记上。
 */
function importedNames(source: string): Set<string> {
  const names = new Set<string>()
  const importRe = /import\s+(?:type\s+)?\{([\s\S]*?)\}\s*from\s*['"][^'"]+['"]/g
  for (const match of source.matchAll(importRe)) {
    for (const piece of match[1].split(',')) {
      const clean = piece.trim()
      if (!clean) continue
      const aliasMatch = clean.split(/\s+as\s+/)
      // 原名（PhX）与别名（PhY）都算"已导入"
      for (const part of aliasMatch) {
        const name = part.trim().replace(/\s+/g, '')
        if (name) names.add(name)
      }
    }
  }
  // import * as icons from '...' 之后用 icons.PhXxx，无法静态判断，按"已导入"处理
  return names
}

/** Naive UI 组件里我们实际会用的（避免把普通大写标签误判） */
const KNOWN_NAIVE = /^N[A-Z][A-Za-z]+$/
/** Phosphor 图标命名：Ph + 大驼峰 */
const KNOWN_ICON = /^Ph[A-Z][A-Za-z0-9]*$/

/**
 * 收集一个 .vue 文件里用到的图标名。
 *
 * 三类写法都要覆盖：模板标签 `<PhTrash />`、渲染函数 `h(PhTrash, ...)`、
 * 配置对象 `icon: PhCheck` / `iconComponent: PhCheck`。
 */
function collectUsedIcons(source: string): Set<string> {
  const templateStart = source.indexOf('<template>')
  const template = templateStart >= 0 ? source.slice(templateStart) : ''
  const used = new Set<string>()
  for (const match of template.matchAll(/\b(Ph[A-Z][A-Za-z0-9]*)\b/g)) {
    used.add(match[1])
  }
  // 渲染函数与配置对象：不区分 script 在模板前还是后，直接扫全文
  for (const match of source.matchAll(/\bh\(\s*(Ph[A-Z][A-Za-z0-9]*)/g)) {
    used.add(match[1])
  }
  for (const match of source.matchAll(/\bicon(?:Component)?\s*:\s*(Ph[A-Z][A-Za-z0-9]*)/g)) {
    used.add(match[1])
  }
  return used
}

/** 返回某个 .vue 源码里"用了但没导入"的图标名 */
function missingIconImports(source: string): string[] {
  const used = collectUsedIcons(source)
  if (!used.size) return []
  const imported = importedNames(source)
  return [...used].filter((name) => KNOWN_ICON.test(name) && !imported.has(name))
}

describe('Vue 模板中用到的 Naive 组件都已导入', () => {
  const files = walk(root)

  it(`扫描 ${files.length} 个 .vue 文件`, () => {
    const problems: string[] = []

    for (const file of files) {
      const source = readFileSync(file, 'utf8')
      const templateStart = source.indexOf('<template>')
      if (templateStart < 0) continue
      const template = source.slice(templateStart)

      // 模板里出现的 <NTag ...> / <NTabs> 等
      const used = new Set<string>()
      for (const match of template.matchAll(/<([A-Z][A-Za-z0-9]*)/g)) {
        const name = match[1]
        if (!KNOWN_NAIVE.test(name)) continue
        // 只关心 naive 组件：必须出现在 naive-ui 的 import 里或已导入
        used.add(name)
      }
      if (!used.size) continue

      const scriptPart = source.slice(0, templateStart)
      const importsNaive = /from ['"]naive-ui['"]/.test(scriptPart)
      if (!importsNaive) continue

      // 收集所有 import { ... } from 'naive-ui' 里的名字
      // 注意：不能用"第一个 { 到第一个 } from 'naive-ui'"的写法，会把前面 vue 的 import 一起吞进来
      const imported = new Set<string>()
      const importRe = /import\s+(?:type\s+)?\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]/g
      for (const match of scriptPart.matchAll(importRe)) {
        if (match[2] !== 'naive-ui') continue
        for (const piece of match[1].split(',')) {
          const name = piece.trim().split(/\s+as\s+/)[0].trim()
          if (name) imported.add(name)
        }
      }

      const missing = [...used].filter((name) => !imported.has(name))
      if (missing.length) {
        problems.push(`${file.replace(root, 'src')}: 缺少 import ${missing.join(', ')}`)
      }
    }

    expect(problems).toEqual([])
  })
})

describe('Vue 文件里用到的 Phosphor 图标都已导入', () => {
  const files = walk(root)

  it(`扫描 ${files.length} 个 .vue 文件`, () => {
    const problems: string[] = []
    let scanned = 0

    for (const file of files) {
      const source = readFileSync(file, 'utf8')
      scanned += collectUsedIcons(source).size
      const missing = missingIconImports(source)
      if (missing.length) {
        problems.push(`${file.replace(root, 'src')}: 缺少图标 import ${missing.join(', ')}`)
      }
    }

    // 覆盖率自检：真的扫到了图标用法，而不是文件结构变了导致一条都没匹配上
    expect(scanned).toBeGreaterThan(50)
    expect(problems).toEqual([])
  })

  it('能识别出漏导入的图标（自检，保证守卫不会假绿）', () => {
    const broken = [
      '<template>',
      '  <NButton><PhTrash :size="14" /></NButton>',
      '</template>',
      '<script setup lang="ts">',
      "import { NButton } from 'naive-ui'",
      '</script>',
    ].join('\n')
    expect(missingIconImports(broken)).toEqual(['PhTrash'])

    const fixed = broken.replace(
      '</script>',
      "import { PhTrash } from '@phosphor-icons/vue'\n</script>",
    )
    expect(missingIconImports(fixed)).toEqual([])

    // 渲染函数里漏导入同样要能被抓到
    const brokenRender = [
      '<template><div /></template>',
      '<script setup lang="ts">',
      'const actions = () => h(NButton, null, { icon: () => h(PhEye, { size: 14 }) })',
      '</script>',
    ].join('\n')
    expect(missingIconImports(brokenRender)).toEqual(['PhEye'])
  })
})
