import { describe, expect, it } from 'vitest'
import {
  decideWriteMode,
  normalizeDbType,
  buildCreateTableColumns,
  buildSyncNodes,
  resolveTargetTableName,
} from '@/views/dpp/task/components/build-sync-nodes'
import { buildCreateTableSql, type NodeField } from '@/api/dpp/sync'

const fields: NodeField[] = [
  { columnName: 'customer_id', columnType: 'bigint', columnLength: 19, columnScale: 0, nullableFlag: '1', pkFlag: '1' },
  { columnName: 'full_name', columnType: 'varchar', columnLength: 100, columnScale: 0, nullableFlag: '0', pkFlag: '0' },
  { columnName: 'amount', columnType: 'decimal', columnLength: 12, columnScale: 2, nullableFlag: '1', pkFlag: '0' },
]

const input = {
  source: {
    datasourceId: 12,
    datasourceType: 'MySql',
    datasourceConfig: '{"username":"root","password":"enc","dbname":"src"}',
    ip: '127.0.0.1',
    port: 3307,
    dbname: 'src',
    tableName: 'app_customers',
  },
  target: {
    datasourceId: 13,
    datasourceType: 'MySql',
    datasourceConfig: '{"username":"root","password":"enc","dbname":"ods"}',
    ip: '127.0.0.1',
    port: 3306,
    dbname: 'ods',
    tableName: 'ods_customers',
  },
  fields,
  autoCreate: true,
  writeMode: 2 as const,
  projectId: 1,
  projectCode: '141883958809440',
}

describe('buildCreateTableColumns', () => {
  it('字段类型转小写并带上长度，且目标表一律不继承非空/主键（同步只搬不丢）', () => {
    const cols = buildCreateTableColumns(fields)
    expect(cols).toHaveLength(3)
    expect(cols[0]).toMatchObject({
      colName: 'customer_id',
      dataType: 'bigint',
      dataLength: '19',
      dataScale: '0',
      // 源表是主键 + 非空，但同步建表不继承：脏数据才能完整搬过来
      colKey: false,
      nullable: true,
      colPosition: 1,
    })
    // 源列 NOT NULL（nullableFlag='0'）时目标列依然允许为空
    expect(cols[1]).toMatchObject({ colName: 'full_name', dataType: 'varchar', nullable: true, colKey: false })
    expect(cols[2]).toMatchObject({ dataType: 'decimal', dataLength: '12', dataScale: '2', nullable: true })
  })

  it('DM 风格大写类型也能归一化', () => {
    const cols = buildCreateTableColumns([
      { columnName: 'a', columnType: 'VARCHAR2', columnLength: 32 },
      { columnName: 'b', columnType: 'CLOB' },
    ])
    // 默认按 MySQL 目标归一化：VARCHAR2→varchar、CLOB→longtext
    expect(cols.map((c) => c.dataType)).toEqual(['varchar', 'longtext'])
  })
})

describe('resolveTargetTableName', () => {
  it('沿用源表名时不加任何后缀', () => {
    expect(resolveTargetTableName('same', 'app_customers', '')).toBe('app_customers')
    expect(resolveTargetTableName('same', 'ods_app_customers', 'ignored')).toBe('ods_app_customers')
  })

  it('自定义模式用用户输入并去空格', () => {
    expect(resolveTargetTableName('custom', 'app_customers', '  dw_customers  ')).toBe('dw_customers')
  })

  it('自定义模式允许与源表同名', () => {
    expect(resolveTargetTableName('custom', 'app_customers', 'app_customers')).toBe('app_customers')
  })

  it('没有源表/没有输入时返回空串', () => {
    expect(resolveTargetTableName('same', '', 'x')).toBe('')
    expect(resolveTargetTableName('custom', 'app_customers', '   ')).toBe('')
  })
})

describe('buildCreateTableSql', () => {
  it('按字段类型生成 MySQL 建表语句', () => {
    const sql = buildCreateTableSql('ods_customers', fields)
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS `ods_customers`')
    expect(sql).toContain('`customer_id` BIGINT NULL')
    expect(sql).toContain('`full_name` VARCHAR(100) NOT NULL')
    expect(sql).toContain('`amount` DECIMAL(12,2) NULL')
    expect(sql).toContain('ENGINE=InnoDB')
  })

  it('DM/Oracle 风格类型会被转成 MySQL 类型', () => {
    const sql = buildCreateTableSql('t', [
      { columnName: 'c1', columnType: 'varchar2', columnLength: 32 },
      { columnName: 'c2', columnType: 'clob' },
      { columnName: 'c3', columnType: 'number', columnLength: 10, columnScale: 0 },
      { columnName: 'c4', columnType: 'timestamp' },
    ])
    expect(sql).toContain('`c1` VARCHAR(32)')
    expect(sql).toContain('`c2` TEXT')
    expect(sql).toContain('`c3` DECIMAL(10,0)')
    expect(sql).toContain('`c4` DATETIME')
  })
})

describe('buildSyncNodes', () => {
  it('产出 1 读 1 写 + 2 条关系 + 2 个坐标', () => {
    const result = buildSyncNodes({ ...input, newCode: (() => {
      let i = 0
      return () => `code${++i}`
    })() })
    expect(result.nodes).toHaveLength(2)
    expect(result.relations).toHaveLength(2)
    expect(result.locations).toHaveLength(2)
    expect(result.nodes.map((n) => n.componentType)).toEqual(['1', '91'])
  })

  it('关系是头节点 0 → 读 → 写', () => {
    const result = buildSyncNodes({ ...input, newCode: (() => {
      let i = 0
      return () => `n${++i}`
    })() })
    expect(result.relations[0].preTaskCode).toBe(0)
    expect(result.relations[0].postTaskCode).toBe('n1')
    expect(result.relations[1].preTaskCode).toBe('n1')
    expect(result.relations[1].postTaskCode).toBe('n2')
    expect(result.relations.every((r) => r.conditionType === 'NONE')).toBe(true)
  })

  it('自动建表时生成建表语句，但不写入 preSql（DataX 时序不允许）', () => {
    const result = buildSyncNodes(input)
    const writer = result.nodes[1]
    expect(writer.taskParams.preSql).toBe('')
    expect(result.createTableSql).toContain('CREATE TABLE IF NOT EXISTS `ods_customers`')
    expect(result.createTableSql).toContain('`full_name` VARCHAR(100) NOT NULL')
  })

  it('关闭自动建表时不生成建表语句', () => {
    const result = buildSyncNodes({ ...input, autoCreate: false })
    expect(result.nodes[1].taskParams.preSql).toBe('')
    expect(result.createTableSql).toBe('')
  })

  it('读写数据源分别带上各自的 datasourceId 与库名', () => {
    const [reader, writer] = buildSyncNodes(input).nodes
    expect((reader.taskParams.readerDatasource as Record<string, unknown>).datasourceId).toBe(12)
    expect((reader.taskParams.readerDatasource as Record<string, unknown>).dbname).toBe('src')
    expect((writer.taskParams.writerDatasource as Record<string, unknown>).datasourceId).toBe(13)
    expect((writer.taskParams.writerDatasource as Record<string, unknown>).dbname).toBe('ods')
  })

  it('写模式与字段列表进入报文', () => {
    const result = buildSyncNodes({ ...input, writeMode: 1 })
    const writer = result.nodes[1]
    expect(writer.taskParams.writeModeType).toBe(1)
    expect(writer.taskParams.target_columns).toEqual(['customer_id', 'full_name', 'amount'])
    expect(result.nodes[0].taskParams.table_name).toBe('app_customers')
  })
})

describe('normalizeDbType（DM 风格类型 → 目标库类型）', () => {
  it('MySQL 目标：varchar2/clob/number 都归一化', () => {
    expect(normalizeDbType('VARCHAR2', 'MySQL')).toBe('varchar')
    expect(normalizeDbType('CLOB', 'MySQL')).toBe('longtext')
    expect(normalizeDbType('NUMBER', 'MySQL')).toBe('decimal')
    expect(normalizeDbType('BLOB', 'MySQL')).toBe('longblob')
    expect(normalizeDbType('TIMESTAMP', 'MySQL')).toBe('datetime')
  })

  it('MySQL 目标：本来就合法的类型保持不变', () => {
    expect(normalizeDbType('BIGINT', 'MySQL')).toBe('bigint')
    expect(normalizeDbType('DECIMAL', 'MySQL')).toBe('decimal')
    expect(normalizeDbType('VARCHAR', 'MySQL')).toBe('varchar')
  })

  it('非 MySQL 目标：原样透传（Oracle/PG 自己认 varchar2/number）', () => {
    expect(normalizeDbType('VARCHAR2', 'Oracle')).toBe('varchar2')
    expect(normalizeDbType('NUMBER', 'PostgreSQL')).toBe('number')
  })

  it('未知类型按文本兜底，避免建表失败', () => {
    expect(normalizeDbType('SOMETHING_NEW', 'MySQL')).toBe('varchar')
    expect(normalizeDbType(undefined, 'MySQL')).toBe('varchar')
  })
})
describe('decideWriteMode（写入方式自动决策）', () => {
  it('目标表将新建 → 追加（首次写入不可能冲突）', () => {
    expect(decideWriteMode({ strategy: 'auto', targetExists: false, hasPrimaryKey: false })).toBe(2)
    expect(decideWriteMode({ strategy: 'auto', targetExists: false, hasPrimaryKey: true })).toBe(2)
  })

  it('已存在且有主键 → 按主键更新（幂等，不报错不丢行）', () => {
    expect(decideWriteMode({ strategy: 'auto', targetExists: true, hasPrimaryKey: true })).toBe(3)
  })

  it('已存在但无主键 → 追加（不清空历史数据）', () => {
    expect(decideWriteMode({ strategy: 'auto', targetExists: true, hasPrimaryKey: false })).toBe(2)
  })

  it('用户显式选「每次全量覆盖」→ 先清空再写', () => {
    expect(decideWriteMode({ strategy: 'overwrite', targetExists: true, hasPrimaryKey: true })).toBe(1)
    expect(decideWriteMode({ strategy: 'overwrite', targetExists: false, hasPrimaryKey: false })).toBe(1)
  })
})