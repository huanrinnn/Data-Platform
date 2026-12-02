import { describe, expect, it } from 'vitest'
import {
  FIRST_TABLE_CHANGE,
  changeSummary,
  columnChangeTypeLabels,
  formatBytes,
  isStorageOnly,
  parseColumnChange,
  parseTableChange,
  tableChangeTypeLabels,
} from '@/utils/metadata-change'

/**
 * 变更说明是后端写死的英文句式，展示层负责翻成中文；
 * 固定样例保证句式变化时测试能第一时间报出来。
 */
describe('metadata-change', () => {
  it('识别仅存储大小变化', () => {
    expect(isStorageOnly('4')).toBe(true)
    expect(isStorageOnly('2,4')).toBe(false)
    expect(isStorageOnly('')).toBe(false)
    expect(isStorageOnly(null)).toBe(false)
  })

  it('变更类型码转中文标签（含组合与未知码）', () => {
    expect(tableChangeTypeLabels('1,2')).toEqual(['表属性', '字段结构'])
    expect(tableChangeTypeLabels('4')).toEqual(['存储大小'])
    expect(columnChangeTypeLabels('1,3,9')).toEqual(['注释', '长度', '可空'])
    expect(tableChangeTypeLabels('8')).toEqual(['类型 8'])
    expect(tableChangeTypeLabels(null)).toEqual([])
  })

  it('表注释/索引/存储变化翻译成中文', () => {
    const lines = parseTableChange(
      [
        'Table comment changed; previous comment: , new comment: 客户主表;',
        'Table index fields changed; previous indexes: , new index fields: idx_code;',
        'Table storage size changed; previous size: 0, new size: 16384;',
      ].join('\n'),
    )
    expect(lines).toHaveLength(3)
    expect(lines[0]).toMatchObject({ code: '1', label: '表注释', text: '（空） → 「客户主表」' })
    expect(lines[1]).toMatchObject({ code: '3', label: '索引', text: '（空） → 「idx_code」' })
    expect(lines[2]).toMatchObject({ code: '4', label: '存储大小', text: '0 B → 16 KB' })
  })

  it('字段增删改翻译成中文', () => {
    const lines = parseTableChange('Added: 2 columns: a,b;\nDeleted: 1 columns: c;\nUpdated: 1 columns: d;\n')
    expect(lines.map((line) => line.text)).toEqual([
      '新增 2 个字段：a、b',
      '删除 1 个字段：c',
      '修改 1 个字段：d',
    ])
  })

  it('字段级变更逐条翻译（类型/长度/可空/主键）', () => {
    const lines = parseColumnChange(
      [
        'Column type changed; previous type: varchar, new type: bigint;',
        'Column length changed; previous length: 32, new length: 64;',
        'Primary-key flag changed; previous flag: 0, new flag: 1;',
        'Nullable flag changed; previous flag: 1, new flag: 0;',
      ].join('\n'),
    )
    expect(lines.map((line) => line.text)).toEqual([
      '「varchar」 → 「bigint」',
      '「32」 → 「64」',
      '否 → 是',
      '是 → 否',
    ])
    expect(lines.map((line) => line.code)).toEqual(['2', '3', '7', '9'])
  })

  it('未知句式兜底为其他，信息不丢', () => {
    const lines = parseTableChange('Table partition changed; previous: p0, new: p1')
    expect(lines).toEqual([{ code: 'other', label: '其他', text: 'Table partition changed; previous: p0, new: p1' }])
  })

  it('空说明返回空数组', () => {
    expect(parseTableChange(null)).toEqual([])
    expect(parseColumnChange('')).toEqual([])
    expect(parseTableChange('\n ;\n')).toEqual([])
  })

  it('摘要取第一条并标注总条数', () => {
    const lines = parseTableChange('Added: 1 columns: a;\nTable storage size changed; previous size: 0, new size: 1024;')
    expect(changeSummary(lines, FIRST_TABLE_CHANGE)).toBe('新增 1 个字段：a（共 2 项）')
    expect(changeSummary([], FIRST_TABLE_CHANGE)).toBe('首次采集入账（新建表版本）')
  })

  it('字节格式化覆盖 B/KB/MB', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(16384)).toBe('16 KB')
    expect(formatBytes(1024 * 1024 * 3)).toBe('3 MB')
    expect(formatBytes(null)).toBe('—')
  })
})
