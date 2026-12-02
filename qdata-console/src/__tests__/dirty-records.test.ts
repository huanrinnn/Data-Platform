import { describe, expect, it } from 'vitest'
import { parseDirtyRecords, parseLogSummary } from '@/views/dpp/instance/dirty-records'

/** 从真实实例日志里截取的两条脏数据（测试1，2026-10-30 21:44） */
const LOG = `2026-10-30 21:44:53.161 [0-0-0-writer] WARN  CommonRdbmsWriter$Task - 回滚此次写入, 采用每次写入一行方式提交. 因为:Column 'customer_code' cannot be null
2026-10-30 21:44:53.251 [0-0-0-writer] ERROR StdoutPluginCollector - 脏数据:
{"exception":"Column 'id_card' cannot be null","record":[{"byteSize":1,"index":0,"rawData":5},{"byteSize":7,"index":1,"rawData":"CUST005"},{"index":2,"rawData":"赵六"},{"index":6,"rawData":null}]}
2026-10-30 21:44:53.263 [0-0-0-writer] ERROR StdoutPluginCollector - 脏数据:
{"exception":"Column 'customer_code' cannot be null","record":[{"index":0,"rawData":8},{"index":1,"rawData":""},{"index":2,"rawData":"田小辉"}]}
2026-10-30 21:45:02.799 StandAloneJobContainerCommunicator - Total 8 records, 641 bytes | Error 2 records
任务总计耗时                    :                 14s
读出记录总数                    :                   8
读写失败总数                    :                   2`

const COLUMNS = ['customer_id', 'customer_code', 'full_name', 'gender', 'phone', 'email', 'id_card']

describe('parseDirtyRecords', () => {
  it('解析出两条脏数据及其异常', () => {
    const records = parseDirtyRecords(LOG, COLUMNS)
    expect(records).toHaveLength(2)
    expect(records[0].exception).toBe("Column 'id_card' cannot be null")
    expect(records[1].exception).toBe("Column 'customer_code' cannot be null")
  })

  it('把 index 还原成列名，空值显示为 NULL', () => {
    const records = parseDirtyRecords(LOG, COLUMNS)
    expect(records[0].fields).toContain('customer_id=5')
    expect(records[0].fields).toContain('customer_code=CUST005')
    expect(records[0].fields).toContain('id_card=NULL')
    expect(records[1].fields).toContain('customer_code=NULL')
  })

  it('没有列名时退化为「列N」', () => {
    const records = parseDirtyRecords(LOG, [])
    expect(records[0].fields).toContain('列0=5')
  })

  it('日志为空或无脏数据时返回空数组', () => {
    expect(parseDirtyRecords('', COLUMNS)).toEqual([])
    expect(parseDirtyRecords('一切正常', COLUMNS)).toEqual([])
  })

  it('JSON 被截断时仍能兜底提取 exception', () => {
    const broken = '脏数据: {"exception":"Duplicate entry \'1\' for key"'
    const records = parseDirtyRecords(broken, COLUMNS)
    expect(records).toHaveLength(1)
    expect(records[0].exception).toContain('Duplicate entry')
  })
})

describe('parseLogSummary', () => {
  it('读出/失败条数与耗时', () => {
    const summary = parseLogSummary(LOG)
    expect(summary.readTotal).toBe(8)
    expect(summary.failedTotal).toBe(2)
    expect(summary.duration).toBe('14s')
  })

  it('日志缺失时返回空对象', () => {
    expect(parseLogSummary('')).toEqual({})
  })
})
