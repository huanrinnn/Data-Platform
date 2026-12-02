import { describe, expect, it } from 'vitest'
import { mergeTagIds } from '@/utils/tagging'

/** 批量打标：后端整表替换，合并规则必须可预期 */
describe('mergeTagIds', () => {
  it('append 保留已有标签并去重', () => {
    expect(mergeTagIds([13, 16], [16, 17], 'append')).toEqual([13, 16, 17])
  })

  it('append 支持字符串形式的已存在 id', () => {
    expect(mergeTagIds(['13'], [14], 'append')).toEqual([13, 14])
  })

  it('replace 只保留本次选择', () => {
    expect(mergeTagIds([13, 16], [17], 'replace')).toEqual([17])
  })

  it('空选择时 append 保持原样、replace 清空', () => {
    expect(mergeTagIds([13], [], 'append')).toEqual([13])
    expect(mergeTagIds([13], [], 'replace')).toEqual([])
  })

  it('过滤非法 id', () => {
    expect(mergeTagIds(['abc', 0], [0, 13], 'append')).toEqual([13])
  })
})
