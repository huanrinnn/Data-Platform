import type { SyncNode, SyncRelation } from '@/api/dpp/sync'

export interface DevTaskBuildInput {
  /** 节点名（一般用任务名） */
  name: string
  /** 执行的 SQL，可多语句 */
  sql: string
  /** 目标数据源 */
  datasource: {
    datasourceId: number
    datasourceType?: string
    datasourceConfig?: string
    ip?: string
    port?: number
    dbname?: string
  }
  projectId?: number
  projectCode?: string
  /** 生成节点唯一编号（测试可注入固定值），必须是数字 */
  newCode?: () => number
}

export interface DevTaskBuildResult {
  nodes: SyncNode[]
  relations: SyncRelation[]
  locations: Array<{ taskCode: number | string; x: number; y: number }>
}

/**
 * 生成节点编号。
 * 开发任务的节点 JSON 会被后端 `BeanUtil.copyToList(list, TaskDefinition.class)` 转成
 * `TaskDefinition`，其 `code` 是 Long —— 传字符串会解析成 null，导致
 * `DPP_ETL_NODE.code` 插入失败（Field 'code' doesn't have a default value）。
 */
const defaultCode = (): number => Number(String(Date.now()) + String(Math.floor(Math.random() * 900 + 100)))

/**
 * 生成「数据开发任务」的节点报文（SQL 单节点）。
 *
 * 结构照抄库里真实的开发任务（任务 36 等）：
 * - 节点级 `componentType='1'`、`taskType='SQL'`
 * - `taskParams.componentType=51`（SQL 组件）、`taskParams.taskType='SQL'`
 * - `taskParams.datasources` 是数据源快照，`typaCode` 是库类型
 * - 其余 flink 相关字段用默认值占位（本部署走 JDBC 本地执行，不用到）
 */
export function buildDevTaskNode(input: DevTaskBuildInput): DevTaskBuildResult {
  const newCode = input.newCode || defaultCode
  const code = newCode()
  const ds = input.datasource

  const node: SyncNode = {
    code,
    name: input.name,
    taskType: 'SQL',
    componentType: '1',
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
    taskParams: {
      sql: input.sql,
      sqlType: 1,
      taskType: 'SQL',
      componentType: 51,
      taskPriority: 'MEDIUM',
      datasourceId: ds.datasourceId,
      typaCode: ds.datasourceType,
      datasources: {
        ip: ds.ip,
        port: ds.port,
        dbname: ds.dbname,
        datasourceId: ds.datasourceId,
        datasource_id: ds.datasourceId,
        datasourceType: ds.datasourceType,
        datasourceConfig: ds.datasourceConfig,
      },
      failRetryTimes: 0,
      failRetryInterval: 1,
      delayTime: 0,
      // 以下为 flink/yarn 参数，本地 JDBC 执行用不到，按库里真实数据的默认值填
      driverCores: 1,
      executorCores: 1,
      parallelism: 1,
      slot: 1,
      numExecutors: 1,
      workerGroup: 'default',
      localParams: [],
      jobManagerMemory: '1G',
      driverMemory: '512M',
      executorMemory: '1G',
      taskManagerMemory: '2G',
      taskManager: 2,
      yarnQueue: '',
      executeMode: '',
      segm: '',
    },
  }

  return {
    nodes: [node],
    relations: [
      {
        name: '',
        preTaskCode: 0,
        preTaskVersion: 0,
        postTaskCode: code,
        postTaskVersion: 1,
        conditionType: 'NONE',
        conditionParams: {},
      },
    ],
    locations: [{ taskCode: code, x: 0, y: 0 }],
  }
}
