import { describe, expect, it } from 'vitest'
import {
  buildProcessSql,
  findRenameCandidates,
  findUncoveredRequiredColumns,
  isSameTable,
  type FieldRule,
} from '@/views/dpp/process/build-process-sql'

const baseFields: FieldRule[] = [
  { key: 'customer_id', enabled: true, sourceName: 'customer_id', targetName: 'customer_id', kind: 'plain' },
  { key: 'city', enabled: true, sourceName: 'city', targetName: 'city', kind: 'plain' },
]

describe('buildProcessSql', () => {
  it('新建表：DROP + CREATE TABLE AS SELECT', () => {
    const sql = buildProcessSql({
      sourceTable: 'ods_app_customers',
      targetTable: 'dwd_customers',
      targetMode: 'new',
      fields: baseFields,
    })
    expect(sql).toContain('DROP TABLE IF EXISTS `dwd_customers`;')
    expect(sql).toContain('CREATE TABLE `dwd_customers` AS')
    expect(sql).toContain('SELECT `customer_id`,')
    expect(sql).toContain('FROM `ods_app_customers`;')
  })

  it('写入已有表：DELETE + INSERT ... SELECT，按输出列名对齐', () => {
    const sql = buildProcessSql({
      sourceTable: 'ods_app_customers',
      targetTable: 'dwd_customers',
      targetMode: 'existing',
      fields: baseFields,
    })
    expect(sql).toContain('DELETE FROM `dwd_customers`;')
    expect(sql).toContain('INSERT INTO `dwd_customers` (`customer_id`, `city`)')
    expect(sql).toContain('FROM `ods_app_customers`;')
  })

  it('改列名会生成 AS 别名', () => {
    const sql = buildProcessSql({
      sourceTable: 's',
      targetTable: 't',
      targetMode: 'new',
      fields: [{ key: 'a', enabled: true, sourceName: 'city', targetName: '城市', kind: 'rename' }],
    })
    expect(sql).toContain('`city` AS `城市`')
  })

  it('拼接多列生成 CONCAT + 分隔符', () => {
    const sql = buildProcessSql({
      sourceTable: 's',
      targetTable: 't',
      targetMode: 'new',
      fields: [
        {
          key: 'r',
          enabled: true,
          sourceName: '',
          targetName: 'region',
          kind: 'concat',
          concatColumns: ['city', 'status'],
          separator: '-',
        },
      ],
    })
    expect(sql).toContain("CONCAT(`city`, '-', `status`) AS `region`")
  })

  it('值映射生成 CASE WHEN，未命中保留原值', () => {
    const sql = buildProcessSql({
      sourceTable: 's',
      targetTable: 't',
      targetMode: 'new',
      fields: [
        {
          key: 'm',
          enabled: true,
          sourceName: 'status',
          targetName: 'status_name',
          kind: 'map',
          mapRules: [
            { from: 'ACTIVE', to: '启用' },
            { from: 'LOCKED', to: '停用' },
          ],
        },
      ],
    })
    expect(sql).toContain("WHEN `status` = 'ACTIVE' THEN '启用'")
    expect(sql).toContain("WHEN `status` = 'LOCKED' THEN '停用'")
    expect(sql).toContain('ELSE `status` END AS `status_name`')
  })

  it('空值替换生成 COALESCE，常量列生成字面量', () => {
    const sql = buildProcessSql({
      sourceTable: 's',
      targetTable: 't',
      targetMode: 'new',
      fields: [
        { key: 'c', enabled: true, sourceName: 'phone', targetName: 'phone', kind: 'coalesce', nullDefault: '-' },
        { key: 'k', enabled: true, sourceName: '', targetName: 'etl_source', kind: 'const', constValue: 'dwd' },
      ],
    })
    expect(sql).toContain("COALESCE(`phone`, '-') AS `phone`")
    expect(sql).toContain("'dwd' AS `etl_source`")
  })

  it('未勾选的字段不进入 SQL', () => {
    const sql = buildProcessSql({
      sourceTable: 's',
      targetTable: 't',
      targetMode: 'new',
      fields: [
        { key: 'a', enabled: true, sourceName: 'a', targetName: 'a', kind: 'plain' },
        { key: 'b', enabled: false, sourceName: 'b', targetName: 'b', kind: 'plain' },
      ],
    })
    expect(sql).toContain('`a`')
    expect(sql).not.toContain('`b`')
  })

  it('整行去重加 DISTINCT', () => {
    const sql = buildProcessSql({
      sourceTable: 's',
      targetTable: 't',
      targetMode: 'new',
      fields: baseFields,
      distinct: true,
    })
    expect(sql).toContain('SELECT DISTINCT')
  })

  it('缺少源表/目标表/字段时返回空串（前端据此拦住提交）', () => {
    expect(buildProcessSql({ sourceTable: '', targetTable: 't', targetMode: 'new', fields: baseFields })).toBe('')
    expect(buildProcessSql({ sourceTable: 's', targetTable: '', targetMode: 'new', fields: baseFields })).toBe('')
    expect(buildProcessSql({ sourceTable: 's', targetTable: 't', targetMode: 'new', fields: [] })).toBe('')
  })

  it('单引号会被转义，避免 SQL 注入/语法错误', () => {
    const sql = buildProcessSql({
      sourceTable: 's',
      targetTable: 't',
      targetMode: 'new',
      fields: [{ key: 'k', enabled: true, sourceName: '', targetName: 'note', kind: 'const', constValue: "it's" }],
    })
    expect(sql).toContain("'it''s' AS `note`")
  })

  it('反斜杠会被双写（MySQL 默认会话把 \\ 当转义符，C:\\temp 否则会变成制表符）', () => {
    const sql = buildProcessSql({
      sourceTable: 's',
      targetTable: 't',
      targetMode: 'new',
      fields: [
        { key: 'p', enabled: true, sourceName: '', targetName: 'path', kind: 'const', constValue: 'C:\\temp' },
        // 末尾反斜杠：不转义会让整条语句语法错误
        { key: 'q', enabled: true, sourceName: '', targetName: 'tail', kind: 'const', constValue: 'end\\' },
      ],
    })
    expect(sql).toContain("'C:\\\\temp' AS `path`")
    expect(sql).toContain("'end\\\\' AS `tail`")
  })

  it('映射值 / 空值替换里的反斜杠同样双写', () => {
    const sql = buildProcessSql({
      sourceTable: 's',
      targetTable: 't',
      targetMode: 'new',
      fields: [
        {
          key: 'm',
          enabled: true,
          sourceName: 'status',
          targetName: 'status_text',
          kind: 'map',
          mapRules: [{ from: 'A\\B', to: 'C:\\tmp' }],
        },
        { key: 'c', enabled: true, sourceName: 'phone', targetName: 'phone', kind: 'coalesce', nullDefault: '\\N' },
      ],
    })
    expect(sql).toContain("WHEN `status` = 'A\\\\B' THEN 'C:\\\\tmp'")
    expect(sql).toContain("COALESCE(`phone`, '\\\\N') AS `phone`")
  })

  it('清洗字段会补上目标列别名（否则建表后的列名是表达式本身）', () => {
    const sql = buildProcessSql({
      sourceTable: 's',
      targetTable: 't',
      targetMode: 'new',
      fields: [
        {
          key: 'p',
          enabled: true,
          sourceName: 'phone',
          targetName: 'clean_phone',
          kind: 'clean',
          expr: 'TRIM(phone)',
          cleanSteps: [{ code: 'TRIM_SPACE' }],
        },
      ],
    })
    expect(sql).toContain('TRIM(phone) AS `clean_phone`')
  })

  it('源表与目标表相同时不生成 SQL（否则会先删数据再回读空表）', () => {
    const same = buildProcessSql({
      sourceTable: 'ods_customer',
      targetTable: 'ods_customer',
      targetMode: 'existing',
      fields: baseFields,
    })
    expect(same).toBe('')
    // 大小写/空格不同也算同一张表
    expect(
      buildProcessSql({
        sourceTable: ' ODS_Customer ',
        targetTable: 'ods_customer',
        targetMode: 'new',
        fields: baseFields,
      }),
    ).toBe('')
    expect(isSameTable('ods_customer', 'dwd_customer')).toBe(false)
    expect(isSameTable('', '')).toBe(false)
  })

  it('行级过滤表达式进入 WHERE', () => {
    const sql = buildProcessSql({
      sourceTable: 's',
      targetTable: 't',
      targetMode: 'existing',
      fields: baseFields,
      rowFilters: ["NOT (`city` IS NULL OR TRIM(`city`) = '')"],
    })
    expect(sql).toContain("WHERE (NOT (`city` IS NULL OR TRIM(`city`) = ''))")
  })

  it('行级去重：窗口函数在源表行上算，外层只投影业务列', () => {
    const sql = buildProcessSql({
      sourceTable: 's',
      targetTable: 't',
      targetMode: 'existing',
      fields: baseFields,
      rowWindows: ['ROW_NUMBER() OVER (PARTITION BY `customer_id` ORDER BY `city` DESC) = 1'],
    })
    // INSERT 列清单是 2 列，SELECT 也必须正好是这 2 列（__rn 只存在于内层子查询）
    expect(sql).toContain('INSERT INTO `t` (`customer_id`, `city`)')
    const selectPart = sql.split('INSERT INTO `t` (`customer_id`, `city`)')[1].trim()
    expect(selectPart.startsWith('SELECT `customer_id`,\n       `city`\nFROM (')).toBe(true)
    // 窗口层直接读源表整行，避免"外层算窗口、内层只有改名后的列"
    expect(selectPart).toContain('SELECT __src.*, (ROW_NUMBER() OVER (PARTITION BY `customer_id` ORDER BY `city` DESC)) AS __rn')
    expect(selectPart).toContain('FROM `s` __src')
    expect(selectPart).toContain('WHERE __rn = 1')
  })

  it('行级去重 + 新建表：建出来的表同样只有业务列', () => {
    const sql = buildProcessSql({
      sourceTable: 's',
      targetTable: 't',
      targetMode: 'new',
      fields: baseFields,
      rowWindows: ['ROW_NUMBER() OVER (PARTITION BY `customer_id` ORDER BY `city` DESC) = 1'],
    })
    expect(sql).toContain('CREATE TABLE `t` AS')
    expect(sql).toContain('CREATE TABLE `t` AS\nSELECT `customer_id`,\n       `city`\nFROM (')
    expect(sql).toContain('WHERE __rn = 1')
  })

  it('行级去重 + 字段改名：窗口表达式仍用源列名，不会变成未知列', () => {
    const sql = buildProcessSql({
      sourceTable: 'ods_customer',
      targetTable: 'dwd_customer',
      targetMode: 'existing',
      fields: [
        { key: 'id', enabled: true, sourceName: 'id', targetName: 'customer_id', kind: 'rename' },
        { key: 'name', enabled: true, sourceName: 'name', targetName: 'name', kind: 'plain' },
      ],
      rowWindows: ['ROW_NUMBER() OVER (PARTITION BY `id` ORDER BY `created_at` DESC) = 1'],
    })
    // 内层是源表整行：PARTITION BY `id`、ORDER BY `created_at` 都能解析
    expect(sql).toContain('FROM `ods_customer` __src')
    expect(sql).toContain('PARTITION BY `id` ORDER BY `created_at` DESC')
    // 外层只输出改名后的业务列，源列名不出现在投影里
    expect(sql).toContain('SELECT `id` AS `customer_id`,')
    expect(sql).toContain('INSERT INTO `dwd_customer` (`customer_id`, `name`)')
  })

  it('行级过滤 + 去重：过滤条件仍然作用在源表上', () => {
    const sql = buildProcessSql({
      sourceTable: 's',
      targetTable: 't',
      targetMode: 'existing',
      fields: baseFields,
      rowFilters: ["`city` IS NOT NULL"],
      rowWindows: ['ROW_NUMBER() OVER (PARTITION BY `customer_id` ORDER BY `city` DESC) = 1'],
    })
    expect(sql).toContain('FROM `s` __src\nWHERE (`city` IS NOT NULL)\n) __base')
  })
})

describe('findUncoveredRequiredColumns（写入已有表的必填列预检）', () => {
  const target = [
    { engName: 'customer_id', nullableFlag: '1' },
    { engName: 'customer_code', nullableFlag: '1' },
    { engName: 'const_1', nullableFlag: '0' },
  ]

  it('把 customer_id 改名后，能识别出它没被覆盖', () => {
    const uncovered = findUncoveredRequiredColumns(
      [
        { key: 'a', enabled: true, sourceName: 'customer_id', targetName: 'customer_id111', kind: 'rename' },
        { key: 'b', enabled: true, sourceName: 'customer_code', targetName: 'customer_code', kind: 'plain' },
      ],
      target,
    )
    expect(uncovered).toEqual(['customer_id'])
  })

  it('必填列都覆盖时不报错，可为空的列不算必填', () => {
    const uncovered = findUncoveredRequiredColumns(
      [
        { key: 'a', enabled: true, sourceName: 'customer_id', targetName: 'customer_id', kind: 'plain' },
        { key: 'b', enabled: true, sourceName: 'customer_code', targetName: 'customer_code', kind: 'plain' },
      ],
      target,
    )
    expect(uncovered).toEqual([])
  })

  it('未勾选的输出列不算覆盖', () => {
    const uncovered = findUncoveredRequiredColumns(
      [
        { key: 'a', enabled: false, sourceName: 'customer_id', targetName: 'customer_id', kind: 'plain' },
        { key: 'b', enabled: true, sourceName: 'customer_code', targetName: 'customer_code', kind: 'plain' },
      ],
      target,
    )
    expect(uncovered).toEqual(['customer_id'])
  })
})
describe('findRenameCandidates（改列名应识别为"重命名目标列"）', () => {
  const target = [
    { engName: 'id', nullableFlag: '1' },
    { engName: 'name', nullableFlag: '0' },
  ]

  it('id → id111：源列存在、新列不存在 → 判为重命名', () => {
    const renames = findRenameCandidates(
      [{ key: 'a', enabled: true, sourceName: 'id', targetName: 'id111', kind: 'rename' }],
      target,
    )
    expect(renames).toEqual([{ oldName: 'id', newName: 'id111' }])
  })

  it('新列名已存在时不判为重命名（避免 Duplicate column）', () => {
    const renames = findRenameCandidates(
      [{ key: 'a', enabled: true, sourceName: 'id', targetName: 'name', kind: 'rename' }],
      target,
    )
    expect(renames).toEqual([])
  })

  it('常量列（无源列）不算重命名', () => {
    const renames = findRenameCandidates(
      [{ key: 'c', enabled: true, sourceName: '', targetName: 'const_1', kind: 'const', constValue: 'x' }],
      target,
    )
    expect(renames).toEqual([])
  })

  it('未勾选的列不算重命名', () => {
    const renames = findRenameCandidates(
      [{ key: 'a', enabled: false, sourceName: 'id', targetName: 'id111', kind: 'rename' }],
      target,
    )
    expect(renames).toEqual([])
  })
})