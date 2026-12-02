import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'

/** 数据源里的表（GET /da/dataSource/tableList/{id}） */
export interface DbTable {
  tableName: string
  tableComment?: string
}

/** 表字段（POST /da/dataSource/columnsList） */
export interface DbColumn {
  engName: string
  cnName?: string
  /** 后端已转换为 DM 风格类型：BIGINT / VARCHAR / DECIMAL / TEXT / DATETIME… */
  columnType: string
  columnLength?: number
  columnScale?: number
  pkFlag?: string
  nullableFlag?: string
  sortOrder?: number
}

/** 节点字段描述（DataX 参数里的 tableFields / inputFields 结构） */
export interface NodeField {
  columnName: string
  columnComment?: string
  columnType: string
  columnLength?: number
  columnScale?: number
  nullableFlag?: string
  pkFlag?: string
  source?: string
  isChecked?: boolean
}

/** 读/写数据源描述（DataX 参数里的 readerDatasource / writerDatasource） */
export interface NodeDatasource {
  datasourceType: string
  datasourceConfig?: string
  ip?: string
  port?: number
  dbname?: string
  datasource_id?: number
  target_asset_id?: number
  datasourceId?: number
}

/** 节点提交体（createEtlTaskFrontPostposition 的 taskDefinitionList 元素） */
export interface SyncNode {
  /**
   * 节点唯一编号。
   * 集成任务(DATAX)用字符串即可；数据开发任务(SQL)会被后端反序列化成 Long，
   * 所以 SQL 节点必须传数字，否则 DPP_ETL_NODE.code 为空直接报错。
   */
  code: string | number
  name: string
  /** DATAX 走集成读写组件；SQL 是数据开发任务的单节点 */
  taskType: 'DATAX' | 'SQL'
  /** '1' 读组件 / '91' 写组件 */
  componentType: string
  version: number
  priority: string
  failRetryTimes: number
  failRetryInterval: number
  timeout: number
  delayTime: number
  cpuQuota: number
  memoryMax: number
  projectId?: number
  projectCode?: string
  taskParams: Record<string, unknown>
}

/** 节点关系（注意：提交时要 JSON.stringify 成字符串） */
export interface SyncRelation {
  name: string
  preTaskCode: number | string
  preTaskVersion: number
  postTaskCode: number | string
  postTaskVersion: number
  conditionType: 'NONE'
  conditionParams: Record<string, never>
}

/** GET /da/dataSource/tableList/{id} */
export function listDbTables(datasourceId: number) {
  return request.get<AjaxResult<DbTable[]>>(`/da/dataSource/tableList/${datasourceId}`)
}

/**
 * POST /da/dataSource/columnsList
 * 入参必须是 { id: 数据源id, type: 库类型, tableName }，后端按 type 做类型映射
 */
export function listDbColumns(payload: { id: number; type?: string; tableName: string }) {
  return request.post<AjaxResult<DbColumn[]>>('/da/dataSource/columnsList', payload)
}

export interface SubmitSyncTaskPayload {
  id: string
  /**
   * 任务版本。数据开发任务（走 createProcessDefinitionQuartz）必须传，
   * 节点关系按 task_code + version 落库，缺了会导致回读不到节点。
   */
  version?: number
  /** 任务编码。开发任务路径用它写 DPP_ETL_TASK_LOG.code（NOT NULL），必须传 */
  code?: string
  projectId?: number
  /** 该 VO 的 projectCode 是 Long */
  projectCode?: number
  name: string
  type: '1' | '3'
  catCode: string
  personCharge?: string
  contactNumber?: string
  description?: string
  executionType: string
  crontab: string
  scheduler: 'QUARTZ' | 'DS'
  actuator: string
  releaseState?: string
  /**
   * 任务草稿 JSON（后端 dpp_etl_task.draft_json）。
   * 数据加工把可视化配置存在 `processConfig` 里，编辑时据此完整回填，用户不用重填一遍。
   */
  draftJson?: string
  /** 节点坐标；taskCode 与节点 code 一致（SQL 节点是数字） */
  locations: Array<{ taskCode: string | number; x: number; y: number }>
  /** JSON 字符串 */
  taskRelationJson: string
  /** JSON 字符串 */
  taskDefinitionList: string
}

/**
 * POST /dpp/etlTask/createEtlTaskFrontPostposition —— 保存节点编排（type=1 走本地 Quartz 路径）
 * 内部对 type=1 调 createEtlTask，因此必须携带已存在的草稿任务 id。
 */
export function submitSyncTask(payload: SubmitSyncTaskPayload) {
  return request.post<AjaxResult>('/dpp/etlTask/createEtlTaskFrontPostposition', payload, {
    headers: { hideErrorMessage: true },
  })
}

/**
 * POST /dpp/etlTask/updateEtlTask —— 保存已有任务的节点编排（与新建同一套报文）
 *
 * 后端限制：`status=1`（已上线）的任务不允许修改，会返回
 * "Online tasks cannot be modified; take the task offline first"，
 * 所以编辑前必须先下线。
 */
export function updateSyncTask(payload: SubmitSyncTaskPayload) {
  return request.post<AjaxResult>('/dpp/etlTask/updateEtlTask', payload, {
    headers: { hideErrorMessage: true },
  })
}

/**
 * POST /dpp/etlTask/updateProcessDefinition —— 保存「数据开发任务」的 SQL 节点。
 *
 * 注意与集成任务区分：
 * - 集成任务（DATAX）更新用 `updateEtlTask`
 * - 开发任务（SQL）更新必须用本接口（旧壳 devTask 详情页也是它）；
 *   走 `updateEtlTask` 时后端会按 DataX 任务重组节点，SQL 不会生效
 *
 * 同样要求 `code` 与 `version`（节点关系按 task_code + version 落库）。
 */
export function updateDevTask(payload: SubmitSyncTaskPayload) {
  return request.post<AjaxResult>('/dpp/etlTask/updateProcessDefinition', payload, {
    headers: { hideErrorMessage: true },
  })
}

/** 读回任务的节点编排，用于校验与「编辑」回填（GET /dpp/etlTask/updateQuery/{id}） */
export interface TaskGraphData {
  id?: number
  name?: string
  code?: string
  type?: string
  /** 任务草稿 JSON（加工任务的可视化配置就存在这里） */
  draftJson?: string
  catCode?: string
  personCharge?: string
  personChargeName?: string
  contactNumber?: string
  description?: string
  executionType?: string
  crontab?: string
  cronExpression?: string
  scheduler?: string
  actuator?: string
  status?: string
  projectId?: number
  projectCode?: string
  createBy?: string
  createTime?: string
  updateTime?: string
  taskDefinitionList?: SyncNode[]
  taskRelationJson?: unknown[]
  locations?: unknown
  [key: string]: unknown
}

export function getTaskGraph(id: number) {
  return request.get<AjaxResult<TaskGraphData>>(`/dpp/etlTask/updateQuery/${id}`)
}

/** 建表请求里的列定义（后端 DbColumn） */
export interface CreateTableColumn {
  colName: string
  dataType: string
  dataLength?: string
  dataPrecision?: string
  dataScale?: string
  colKey?: boolean
  nullable?: boolean
  colComment?: string
  colPosition?: number
}

/** POST /da/dataSource/createTable —— 按字段定义在目标库建表 */
export interface CreateTablePayload {
  datasourceType: string
  datasourceConfig?: string
  ip?: string
  port?: number
  dbname?: string
  tableName: string
  tableComment?: string
  columnsList: CreateTableColumn[]
}

/**
 * 在目标库创建表。
 *
 * 后端实现是 `DaDatasourceController#createTable` → `creaDatasourceTeTable`，
 * 表已存在时返回 code=500「目标表已存在，无需重复创建」。
 * 之所以需要这一步：DataX 在初始化阶段就校验目标表，早于任何 SQL 执行，
 * 所以建表必须发生在任务运行之前。
 */
export function createTargetTable(payload: CreateTablePayload) {
  return request.post<AjaxResult>('/da/dataSource/createTable', payload, {
    headers: { hideErrorMessage: true },
  })
}

/** POST /da/dataSource/alterTable —— 给已有表补充列（已存在的列后端自动跳过），返回新增列数 */
export interface AlterTablePayload {
  datasourceType: string
  datasourceConfig?: string
  ip?: string
  port?: number | string
  dbname?: string
  tableName: string
  columnsList: CreateTableColumn[]
}

export function alterTargetTable(payload: AlterTablePayload) {
  return request.post<AjaxResult<number>>('/da/dataSource/alterTable', payload, {
    headers: { hideErrorMessage: true },
  })
}

/**
 * POST /da/dataSource/renameColumn —— 重命名已有表的列（ALTER TABLE ... CHANGE COLUMN）。
 *
 * 与 alterTable 的区别：alterTable 是「新增列」，这个是「把原列改名」。
 * 加工任务里把 id 改名成 id111 属于重命名，用新增列会导致原 id 列（NOT NULL）没人填。
 */
export interface RenameColumnPayload {
  datasourceType: string
  datasourceConfig?: string
  ip?: string
  port?: number | string
  dbname?: string
  tableName: string
  renames: Array<{ oldName: string; newName: string }>
}

export function renameTargetColumns(payload: RenameColumnPayload) {
  return request.post<AjaxResult<number>>('/da/dataSource/renameColumn', payload, {
    headers: { hideErrorMessage: true },
  })
}

/** 由字段生成 MySQL 建表语句，用于人工兜底（后端未升级时的降级路径） */export function buildCreateTableSql(tableName: string, fields: NodeField[]): string {
  const mysqlType = (f: NodeField): string => {
    const t = String(f.columnType || '').toUpperCase()
    if (/^(VARCHAR|VARCHAR2|CHAR|NVARCHAR|NCHAR)/.test(t)) return `VARCHAR(${f.columnLength || 255})`
    if (/^(DECIMAL|NUMERIC|NUMBER)/.test(t)) return `DECIMAL(${f.columnLength || 20},${f.columnScale || 0})`
    if (/^(TEXT|CLOB|LONGTEXT|MEDIUMTEXT)/.test(t)) return 'TEXT'
    if (/^(DATETIME|TIMESTAMP)/.test(t)) return 'DATETIME'
    if (/^DATE$/.test(t)) return 'DATE'
    if (/^(BIGINT|INT|INTEGER|SMALLINT|TINYINT)/.test(t)) return t.replace('INTEGER', 'INT')
    if (/^(FLOAT|DOUBLE)/.test(t)) return t
    if (/^(BLOB|LONGBLOB|BYTEA)/.test(t)) return 'LONGBLOB'
    return `VARCHAR(${f.columnLength || 255})`
  }
  const cols = fields
    .map((f) => `\`${f.columnName}\` ${mysqlType(f)}${f.nullableFlag === '0' ? ' NOT NULL' : ' NULL'}`)
    .join(', ')
  return `CREATE TABLE IF NOT EXISTS \`${tableName}\` (${cols}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`
}
