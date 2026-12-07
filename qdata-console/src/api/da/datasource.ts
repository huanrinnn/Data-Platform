import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'

/** 数据源配置（后端以 JSON 字符串存在 datasourceConfig 字段里） */
export interface DatasourceConfig {
  username?: string
  password?: string
  dbname?: string
  sid?: string
  /** 部分类型（HDFS/Kafka/API）会用到的额外键 */
  [key: string]: unknown
}

/** 数据源与项目的绑定关系（后端 DaDatasourceProjectRelDO） */
export interface DatasourceProjectRel {
  projectId: number
  projectCode?: string
  projectName?: string
  datasourceName?: string
  description?: string
  validFlag?: boolean
  /** 是否由数据研发侧创建（dpp 列表据此区分来源） */
  dppAssigned?: boolean
}

export interface DataSourceItem {
  id?: number
  datasourceName?: string
  /** MySql / Oracle / SqlServer / DM8 / PostgreSql / Hive / Hdfs / Kafka / Api ... */
  datasourceType?: string
  /** JSON 字符串，反序列化为 DatasourceConfig */
  datasourceConfig?: string
  /** 绑定的项目（dpp 页面靠它过滤，创建时必须带上完整字段） */
  projectList?: DatasourceProjectRel[]
  projectName?: string
  ip?: string
  port?: string | number
  listCount?: number
  syncCount?: number
  dataSize?: number
  description?: string
  validFlag?: boolean
  /** 创建/修改时跳过真实连库校验（连不上时仍可保存，保存后为停用状态） */
  skipConnectionValidation?: boolean
  createBy?: string
  createTime?: string
  updateTime?: string
}

/**
 * GET /da/dataSource/dpp/list —— 数据研发视角的数据源清单（按项目 code 过滤）
 * 分页形态是 data.{rows,total}
 */
export function listDppDataSource(query?: {
  pageNum?: number
  pageSize?: number
  datasourceName?: string
  datasourceType?: string
  projectCode?: string
}) {
  return request.get<AjaxResult<{ rows?: DataSourceItem[]; total?: number }>>('/da/dataSource/dpp/list', query)
}

/** GET /da/dataSource/dppNoKafka/list —— 排除 Kafka 的数据源（下游表类任务用） */
export function listDppNoKafkaDataSource(query?: Record<string, unknown>) {
  return request.get<AjaxResult<{ rows?: DataSourceItem[]; total?: number }>>('/da/dataSource/dppNoKafka/list', query)
}

/** GET /da/dataSource/{id} */
export function getDataSource(id: number) {
  return request.get<AjaxResult<DataSourceItem>>(`/da/dataSource/${id}`)
}

/** POST /da/dataSource —— 创建（后端会校验配置并可能真实连库，见 skipConnectionValidation） */
export function addDataSource(data: DataSourceItem) {
  return request.post<AjaxResult>('/da/dataSource', data, { headers: { hideErrorMessage: true } })
}

/** PUT /da/dataSource */
export function updateDataSource(data: DataSourceItem) {
  return request.put<AjaxResult>('/da/dataSource', data, { headers: { hideErrorMessage: true } })
}

/**
 * DELETE /da/dataSource/{ids}/{type}
 * 注意：路径变量 `type` 在 Java 里是 **Long**，传 'dpp' 会 500
 * （"参数 [type] 要求类型为 [java.lang.Long]"）。实测实现并未使用该值，
 * 这里用 1 表示数据研发视角。
 */
export function removeDppOrDa(id: number | number[], type: 0 | 1 = 1) {
  const value = Array.isArray(id) ? id.join(',') : id
  return request.delete<AjaxResult>(`/da/dataSource/${value}/${type}`, undefined, {
    headers: { hideErrorMessage: true },
  })
}

/** POST /da/dataSource/testConnection —— 用表单里尚未保存的配置试连 */
export function testConnection(data: Partial<DataSourceItem>) {
  return request.post<AjaxResult>('/da/dataSource/testConnection', data, {
    // 失败由页面统一翻译，避免请求层先弹一次英文
    headers: { hideErrorMessage: true },
  })
}

/** GET /da/dataSource/clientsTest/{id} —— 用已保存的数据源试连 */
export function clientsTest(id: number) {
  return request.get<AjaxResult>(`/da/dataSource/clientsTest/${id}`)
}

/** GET /da/dataSource/editDatasourceStatus/{id}/{status} —— status 1 启用 / 0 停用 */
export function changeDataSourceStatus(id: number, status: 0 | 1) {
  return request.get<AjaxResult>(`/da/dataSource/editDatasourceStatus/${id}/${status}`, undefined, {
    headers: { hideErrorMessage: true },
  })
}

/**
 * GET /da/dataSource/tableList/{id} —— 该数据源下的表清单
 *
 * 注意：后端返回的是 `List<DbTable>`（对象数组 `{tableName, tableComment}`），
 * 不是表名字符串数组。按字符串处理会让下拉项渲染成空 label。
 */
export interface DbTable {
  tableName: string
  tableComment?: string
}

export function listTables(id: number) {
  return request.get<AjaxResult<DbTable[]>>(`/da/dataSource/tableList/${id}`)
}

/** 数据源类型下拉（写死常用集合；后端未提供字典接口） */
export const DATASOURCE_TYPES = [
  { label: 'MySQL', value: 'MySql' },
  { label: 'Oracle', value: 'Oracle' },
  { label: 'SQL Server', value: 'SqlServer' },
  { label: '达梦 DM8', value: 'DM8' },
  { label: 'PostgreSQL', value: 'PostgreSql' },
  { label: 'Hive', value: 'Hive' },
  { label: 'HDFS', value: 'Hdfs' },
  { label: 'Kafka', value: 'Kafka' },
  { label: 'API', value: 'Api' },
]

/**
 * GET /da/dataSource/list —— 全部数据源（不按项目过滤）
 *
 * 采集任务、治理等场景需要跨项目选数据源，用这个；列表页仍用 dpp 版本按当前项目过滤。
 */
export function listAllDataSource(query?: { pageNum?: number; pageSize?: number; datasourceName?: string }) {
  return request.get<AjaxResult<{ rows?: DataSourceItem[]; total?: number }>>('/da/dataSource/list', query)
}