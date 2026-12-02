import { describe, expect, it } from 'vitest'
import { buildDevTaskNode } from '@/views/dpp/task/components/build-dev-node'

const input = {
  name: '每日汇总',
  sql: 'DROP TABLE IF EXISTS tmp_x;\nCREATE TABLE tmp_x AS SELECT 1;',
  datasource: {
    datasourceId: 13,
    datasourceType: 'MySql',
    datasourceConfig: '{"username":"root","password":"enc","dbname":"ods"}',
    ip: '127.0.0.1',
    port: 3306,
    dbname: 'ods',
  },
  projectId: 1,
  projectCode: '141883958809440',
}
const fixedCode = () => 1793368749368127

describe('buildDevTaskNode', () => {
  it('只产出 1 个 SQL 节点 + 1 条前置关系 + 1 个坐标', () => {
    const result = buildDevTaskNode({ ...input, newCode: fixedCode })
    expect(result.nodes).toHaveLength(1)
    expect(result.relations).toHaveLength(1)
    expect(result.locations).toHaveLength(1)
  })

  it('节点编号是数字（后端按 Long 反序列化，字符串会变成 null）', () => {
    const result = buildDevTaskNode({ ...input, newCode: fixedCode })
    expect(typeof result.nodes[0].code).toBe('number')
    expect(result.locations[0].taskCode).toBe(fixedCode())
    expect(result.relations[0].postTaskCode).toBe(fixedCode())
  })

  it('节点类型与组件类型符合后端约定', () => {
    const node = buildDevTaskNode({ ...input, newCode: fixedCode }).nodes[0]
    expect(node.taskType).toBe('SQL')
    expect(node.componentType).toBe('1')
    expect(node.taskParams.taskType).toBe('SQL')
    expect(node.taskParams.componentType).toBe(51)
  })

  it('SQL 与数据源快照进入参数', () => {
    const params = buildDevTaskNode({ ...input, newCode: fixedCode }).nodes[0].taskParams as Record<string, unknown>
    expect(params.sql).toContain('CREATE TABLE tmp_x')
    expect(params.datasourceId).toBe(13)
    expect(params.typaCode).toBe('MySql')
    const datasources = params.datasources as Record<string, unknown>
    expect(datasources.datasourceId).toBe(13)
    expect(datasources.dbname).toBe('ods')
    expect(datasources.ip).toBe('127.0.0.1')
  })

  it('关系是头节点 0 → SQL 节点', () => {
    const relation = buildDevTaskNode({ ...input, newCode: fixedCode }).relations[0]
    expect(relation.preTaskCode).toBe(0)
    expect(relation.postTaskCode).toBe(fixedCode())
    expect(relation.conditionType).toBe('NONE')
  })
})
