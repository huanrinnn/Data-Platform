import {
  buildCreateTableSql,
  type CreateTableColumn,
  type NodeField,
  type SyncNode,
  type SyncRelation,
} from '@/api/dpp/sync'

export interface SyncBuildInput {
  source: {
    datasourceId: number
    datasourceType?: string
    datasourceConfig?: string
    ip?: string
    port?: number
    dbname?: string
    tableName: string
  }
  target: {
    datasourceId: number
    datasourceType?: string
    datasourceConfig?: string
    ip?: string
    port?: number
    dbname?: string
    tableName: string
  }
  /** 已确认要同步的字段（columnName 已是目标列名） */
  fields: NodeField[]
  /** 表不存在时是否把建表语句写进 preSql */
  autoCreate: boolean
  /** 1 全量覆盖 / 2 追加 */
  /** 1=全量覆盖（先 truncate）、2=追加、3=按主键更新（存在则替换） */
  writeMode: 1 | 2 | 3
  projectId?: number
  projectCode?: string
  /** 生成节点唯一编号（测试可注入固定值） */
  newCode?: () => string
}

export interface SyncBuildResult {
  nodes: SyncNode[]
  relations: SyncRelation[]
  locations: Array<{ taskCode: string; x: number; y: number }>
  /** 需要在目标库执行的建表语句（autoCreate 关闭时为空串） */
  createTableSql: string
}

const defaultCode = (): string =>
  String(Date.now()) + String(Math.floor(Math.random() * 900 + 100))

/** 目标表命名方式：沿用源表名 / 自定义 */
export type TargetNamingMode = 'same' | 'custom'

/**
 * 解析最终使用的目标表名。
 * - `same`：直接沿用源表名（自动建表时不加任何后缀）
 * - `custom`：用用户填的名字（去空格）
 */
export function resolveTargetTableName(
  mode: TargetNamingMode,
  sourceTable: string,
  customName: string,
): string {
  if (mode === 'same') return sourceTable || ''
  return (customName || '').trim()
}

/**
 * 把节点字段转换成后端建表接口的列定义（`DbColumn`）。
 * 后端 `MySqlDialect.getColumnType` 认 varchar/int/bigint/decimal/text/datetime 等小写类型名，
 * 所以这里统一转小写。
 */
/**
 * 按源字段生成目标表列定义。
 *
 * **同步只做原样搬运**：目标表一律不继承源表的非空/主键约束。
 * 原因：源表常有脏数据（NULL、空串），一旦目标列带 NOT NULL，DataX 会把这些行判为脏数据丢弃，
 * 导致"同步了 8 行只进去 6 行"。约束（非空、唯一、质量规则）应该在加工层或数据治理里做，
 * 同步层的职责是"一行不落地搬过来"。
 */
/**
 * 把源端（DM/Oracle 风格）的类型归一化成目标库能接受的类型。
 *
 * 后端 columnsList 返回的是 DM 风格（VARCHAR2 / CLOB / NUMBER …），直接拿去 MySQL 建表会
 * 报 "bad SQL grammar"（MySQL 没有 clob/number 这些类型），同步任务就会在建表这一步失败。
 */
export function normalizeDbType(columnType?: string, targetDbType?: string): string {
  const raw = String(columnType || 'varchar').trim().toLowerCase()
  const base = raw.split('(')[0].trim()
  const target = String(targetDbType || 'mysql').toLowerCase()
  const isMysql = target.includes('mysql') || target.includes('mariadb')

  if (!isMysql) return base // 非 MySQL 目标：Oracle/PG 本身就认 varchar2/number，原样透传

  switch (base) {
    case 'varchar2':
    case 'nvarchar2':
    case 'nvarchar':
    case 'varchar':
    case 'char':
    case 'nchar':
    case 'string':
      return 'varchar'
    case 'clob':
    case 'nclob':
    case 'long':
    case 'text':
      return 'longtext'
    case 'blob':
    case 'raw':
    case 'longraw':
      return 'longblob'
    case 'number':
    case 'numeric':
    case 'decimal':
      return 'decimal'
    case 'integer':
    case 'int':
      return 'int'
    case 'smallint':
      return 'smallint'
    case 'bigint':
      return 'bigint'
    case 'tinyint':
      return 'tinyint'
    case 'float':
    case 'real':
      return 'float'
    case 'double':
    case 'double precision':
      return 'double'
    case 'date':
      return 'date'
    case 'datetime':
    case 'timestamp':
      return 'datetime'
    case 'time':
      return 'time'
    case 'boolean':
    case 'bool':
      return 'tinyint'
    case 'json':
      return 'json'
    default:
      // 未知类型按文本兜底，避免建表直接失败
      return 'varchar'
  }
}

export function buildCreateTableColumns(fields: NodeField[], targetDbType?: string): CreateTableColumn[] {
  return fields.map((f, index) => ({
    colName: f.columnName,
    dataType: normalizeDbType(f.columnType, targetDbType),
    dataLength: f.columnLength != null ? String(f.columnLength) : undefined,
    dataScale: f.columnScale != null ? String(f.columnScale) : undefined,
    // 不建主键、不设非空：避免脏数据在同步阶段被丢弃
    colKey: false,
    nullable: true,
    colComment: f.columnComment || '',
    colPosition: index + 1,
  }))
}

/**
 * 生成 DataX 单表同步的节点报文。
 *
 * 结构与真实任务（updateQuery 回读）完全一致：
 *  读节点 componentType='1'，写节点 componentType='91'，
 *  关系是「0 → 读」（头节点）+「读 → 写」两条。
 * 表不存在时靠写节点的 preSql 执行 CREATE TABLE IF NOT EXISTS —— DataX mysqlwriter
 * 会在写入前执行 preSql，因此无需后端提供建表接口。
 */
export function buildSyncNodes(input: SyncBuildInput): SyncBuildResult {
  const newCode = input.newCode || defaultCode
  const readerCode = newCode()
  const writerCode = newCode()

  const fields = input.fields
  const createTableSql = input.autoCreate
    ? buildCreateTableSql(input.target.tableName, fields)
    : ''

  const base = {
    taskType: 'DATAX' as const,
    version: 1,
    priority: 'MEDIUM',
    failRetryTimes: 0,
    failRetryInterval: 1,
    timeout: 0,
    delayTime: 0,
    cpuQuota: -1,
    memoryMax: -1,
    projectId: input.projectId,
    projectCode: input.projectCode,
  }

  const reader: SyncNode = {
    ...base,
    code: readerCode,
    name: '表输入组件',
    componentType: '1',
    taskParams: {
      type: 1,
      typeName: '表输入组件',
      taskType: 'DATAX',
      table_name: input.source.tableName,
      asset_id: input.source.tableName,
      datasourceId: '',
      datasource_id: '',
      // 1 = 全量（P0 只做全量；增量是 P1）
      readModeType: '1',
      querySql: '',
      where: '',
      logicOperator: 'and',
      batchSize: '1024',
      topic: '',
      csvFile: '',
      config: '',
      clmt: '0',
      parentId: '',
      columns: fields.map((f) => f.columnName),
      columnsList: fields.map((f) => ({ colName: f.columnName, dataType: f.columnType })),
      tableFields: fields,
      inputFields: fields.map((f) => ({ ...f, source: '表输入组件' })),
      outputFields: fields.map((f) => ({ ...f, source: '表输入组件' })),
      dateIncrementConfig: { logic: 'and', dateFormat: '', column: '' },
      idIncrementConfig: { incrementStart: '' },
      readerDatasource: {
        datasourceType: input.source.datasourceType,
        datasourceConfig: input.source.datasourceConfig,
        ip: input.source.ip,
        port: input.source.port,
        dbname: input.source.dbname,
        datasource_id: input.source.datasourceId,
        datasourceId: input.source.datasourceId,
      },
    },
  }

  const writer: SyncNode = {
    ...base,
    code: writerCode,
    name: '表输出组件',
    componentType: '91',
    taskParams: {
      type: 2,
      typeName: '表输出组件',
      taskType: 'DATAX',
      target_table_name: input.target.tableName,
      target_asset_id: input.target.tableName,
      target_datasource_id: '',
      datasourceId: '',
      writeModeType: input.writeMode,
      /**
       * 这里刻意**不**把建表语句塞进 preSql。
       * 实测两个硬约束：
       *  1) 后端 DBWriterComponent 用 `preSql.split(",")` 切分语句 —— 多列 DDL 里的逗号会被拆碎；
       *  2) DataX 在初始化阶段就校验目标表是否存在（getTableColumnsByConn），早于 preSql 执行，
       *     所以 preSql 建表在时序上不成立（实测报 "Table ... doesn't exist"）。
       * 因此建表语句由界面展示 + 一键复制，人工/DBA 在目标库执行后再试跑。
       */
      preSql: '',
      postSql: '',
      where: '',
      batchSize: '1024',
      config: '',
      parentId: '',
      columns: fields.map((f) => f.columnName),
      target_columns: fields.map((f) => f.columnName),
      selectedColumns: [],
      selectedColumn: '',
      toColumnsList: fields.map((f) => ({ ...f, isChecked: true })),
      tableFields: fields.map((f) => ({ ...f, source: '表输入组件', isChecked: true })),
      inputFields: fields.map((f) => ({ ...f, source: '表输入组件' })),
      outputFields: fields.map((f) => ({ ...f, source: '表输出组件' })),
      writerDatasource: {
        datasourceType: input.target.datasourceType,
        datasourceConfig: input.target.datasourceConfig,
        ip: input.target.ip,
        port: input.target.port,
        dbname: input.target.dbname,
        target_asset_id: input.target.datasourceId,
        datasourceId: input.target.datasourceId,
      },
    },
  }

  return {
    nodes: [reader, writer],
    relations: [
      {
        name: '',
        preTaskCode: 0,
        preTaskVersion: 0,
        postTaskCode: readerCode,
        postTaskVersion: 1,
        conditionType: 'NONE',
        conditionParams: {},
      },
      {
        name: '',
        preTaskCode: readerCode,
        preTaskVersion: 1,
        postTaskCode: writerCode,
        postTaskVersion: 1,
        conditionType: 'NONE',
        conditionParams: {},
      },
    ],
    locations: [
      { taskCode: readerCode, x: 220, y: 360 },
      { taskCode: writerCode, x: 470, y: 360 },
    ],
    createTableSql,
  }
}

/**
 * 写入方式自动决策（用户不用选）。
 *
 * 目标：任何情况下都不因为写入方式报错、也不静默丢数据。
 *   1) 用户显式选「每次全量覆盖」→ 1（先 truncate 再写）
 *   2) 目标表将新建            → 2（首次写入，不可能主键冲突）
 *   3) 目标表已存在且有主键    → 3（REPLACE 幂等：重复执行不报错、不丢行）
 *   4) 目标表已存在但无主键    → 2（追加，不清空历史数据）
 */
export function decideWriteMode(input: {
  strategy: 'auto' | 'overwrite'
  targetExists: boolean
  hasPrimaryKey: boolean
}): 1 | 2 | 3 {
  if (input.strategy === 'overwrite') return 1
  if (!input.targetExists) return 2
  return input.hasPrimaryKey ? 3 : 2
}