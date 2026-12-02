import { describe, expect, it } from 'vitest'
import {
  buildDraftJson,
  buildProcessConfigSnapshot,
  hydrateRowRules,
  parseProcessConfig,
  type RowRuleState,
} from '@/views/dpp/process/process-config'

const meta = {
  DEDUP_BY_COLUMNS: {
    name: '按列去重',
    kind: 'window' as const,
    schema: [{ key: 'columns', label: '去重列', required: true }],
  },
  EXPIRE_FILTER: {
    name: '过期数据清理',
    kind: 'filter' as const,
    schema: [{ key: 'days', default: 30 }],
  },
}

const rowRules: RowRuleState[] = [
  {
    code: 'EXPIRE_FILTER',
    name: '过期数据清理',
    kind: 'filter',
    params: { column: '`create_time`', days: '7' },
    schema: meta.EXPIRE_FILTER.schema,
    expr: "`create_time` >= DATE_SUB(NOW(), INTERVAL 7 DAY)",
  },
  {
    code: 'DEDUP_BY_COLUMNS',
    name: '按列去重',
    kind: 'window',
    params: { columns: '`id`', orderBy: '`created_at`', orderDir: 'DESC' },
    schema: meta.DEDUP_BY_COLUMNS.schema,
    expr: 'ROW_NUMBER() OVER (PARTITION BY `id` ORDER BY `created_at` DESC) = 1',
  },
]

const snapshotInput = () => ({
  sourceTable: 'ods_customer',
  targetMode: 'existing' as const,
  targetTable: 'dwd_customer',
  distinct: false,
  fields: [
    { key: 'id', enabled: true, sourceName: 'id', targetName: 'customer_id', kind: 'rename' as const },
  ],
  rowRules,
  advanced: false,
  sql: '',
})

describe('加工配置的存取（编辑往返）', () => {
  it('行级规则按"规则码 + 参数"存下来，回填后参数一致', () => {
    const draftJson = buildDraftJson(null, buildProcessConfigSnapshot(snapshotInput()))
    const saved = parseProcessConfig(draftJson)
    expect(saved?.rowRules).toEqual([
      { code: 'EXPIRE_FILTER', kind: 'filter', params: { column: '`create_time`', days: '7' } },
      {
        code: 'DEDUP_BY_COLUMNS',
        kind: 'window',
        params: { columns: '`id`', orderBy: '`created_at`', orderDir: 'DESC' },
      },
    ])

    const restored = hydrateRowRules(saved, meta)
    expect(restored.map((r) => r.code)).toEqual(['EXPIRE_FILTER', 'DEDUP_BY_COLUMNS'])
    expect(restored.map((r) => r.kind)).toEqual(['filter', 'window'])
    expect(restored[1].params).toEqual({ columns: '`id`', orderBy: '`created_at`', orderDir: 'DESC' })
    // 编译结果不落库：回填时是空的，交给 compileRowRules 重新算
    expect(restored.every((r) => r.expr === '')).toBe(true)
    // 元数据（名称/参数表单）从规则库补回，界面才能继续编辑参数
    expect(restored[0].name).toBe('过期数据清理')
    expect(restored[1].schema).toEqual(meta.DEDUP_BY_COLUMNS.schema)
  })

  it('规则被删掉时仍保留参数，不会静默清空', () => {
    const saved = parseProcessConfig(
      buildDraftJson(null, buildProcessConfigSnapshot(snapshotInput())),
    )
    const restored = hydrateRowRules(saved, {})
    expect(restored).toHaveLength(2)
    expect(restored[0].code).toBe('EXPIRE_FILTER')
    expect(restored[0].name).toBe('EXPIRE_FILTER')
    expect(restored[0].params.days).toBe('7')
  })

  it('手写 SQL 模式会被记住，回填后仍是高级模式且 SQL 不变', () => {
    const sql = 'INSERT INTO `t` SELECT * FROM `s` WHERE 1 = 1;'
    const draftJson = buildDraftJson(null, buildProcessConfigSnapshot({ ...snapshotInput(), advanced: true, sql }))
    const saved = parseProcessConfig(draftJson)
    expect(saved?.advanced).toBe(true)
    expect(saved?.sql).toBe(sql)
  })

  it('可视化模式下不保存 sql 快照（避免旧 SQL 覆盖重新生成的 SQL）', () => {
    const saved = parseProcessConfig(
      buildDraftJson(null, buildProcessConfigSnapshot({ ...snapshotInput(), advanced: false, sql: 'SELECT 1' })),
    )
    expect(saved?.advanced).toBe(false)
    expect(saved?.sql).toBe('')
  })

  it('保留 draft_json 里的其它字段（执行延迟/重试等）', () => {
    const base = JSON.stringify({ failRetryTimes: 3, delayTime: 5, processConfig: { advanced: false } })
    const draftJson = buildDraftJson(base, buildProcessConfigSnapshot(snapshotInput()))
    const parsed = JSON.parse(draftJson)
    expect(parsed.failRetryTimes).toBe(3)
    expect(parsed.delayTime).toBe(5)
    expect(parsed.processConfig.targetTable).toBe('dwd_customer')
  })

  it('脏 draft_json / 老任务没有 processConfig 时安全返回 null', () => {
    expect(parseProcessConfig('')).toBeNull()
    expect(parseProcessConfig('not json')).toBeNull()
    expect(parseProcessConfig('{"foo":1}')).toBeNull()
    expect(parseProcessConfig('{"processConfig":null}')).toBeNull()
    expect(hydrateRowRules(null, meta)).toEqual([])
  })

  it('连续两次保存结果稳定（不会累积/丢规则）', () => {
    const first = buildDraftJson(null, buildProcessConfigSnapshot(snapshotInput()))
    const restored = hydrateRowRules(parseProcessConfig(first), meta)
    const second = buildDraftJson(first, buildProcessConfigSnapshot({ ...snapshotInput(), rowRules: restored }))
    expect(parseProcessConfig(second)?.rowRules).toEqual(parseProcessConfig(first)?.rowRules)
  })
})
