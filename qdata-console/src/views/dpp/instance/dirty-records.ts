/**
 * 解析 DataX 日志中的「脏数据」（记录级失败）。
 *
 * 日志形如：
 *   2026-10-30 21:44:53.251 [0-0-0-writer] ERROR StdoutPluginCollector - 脏数据:
 *   {"exception":"Column 'id_card' cannot be null","record":[{"byteSize":1,"index":0,"rawData":5},{"index":1,"rawData":"CUST005"}, ...]}
 *
 * 这类错误**不会让任务失败**（DataX 有 errorLimit 容忍），所以任务状态可能是成功，
 * 但「读写失败总数」会大于 0，需要单独展示出来。
 */
export interface DirtyRecord {
  /** 数据库报的异常，如 Column 'id_card' cannot be null */
  exception: string
  /** 把 record 的 index 还原成 列名=值 的摘要 */
  fields: string
}

export function parseDirtyRecords(log: string, sourceColumns: string[] = []): DirtyRecord[] {
  const result: DirtyRecord[] = []
  if (!log) return result

  const lines = log.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const at = line.indexOf('脏数据:')
    if (at < 0) continue

    // `脏数据:` 后面可能是同一行的 JSON，也可能（实际日志里）JSON 在下一行
    let raw = line.slice(at + '脏数据:'.length).trim()
    if (!raw) {
      for (let j = i + 1; j < lines.length; j++) {
        const next = lines[j].trim()
        if (next) {
          raw = next
          break
        }
      }
    }
    if (!raw) continue

    try {
      const parsed = JSON.parse(raw) as {
        exception?: string
        record?: Array<{ index?: number; rawData?: unknown }>
      }
      const fields = (parsed.record || [])
        .map((item) => {
          const index = Number(item.index ?? -1)
          const name = sourceColumns[index] || `列${item.index}`
          const value =
            item.rawData === undefined || item.rawData === null || item.rawData === ''
              ? 'NULL'
              : String(item.rawData)
          return `${name}=${value}`
        })
        .join(', ')
      result.push({ exception: parsed.exception || '写入失败', fields })
    } catch {
      const exception = /"exception"\s*:\s*"([^"]+)"/.exec(raw)?.[1] || raw.slice(0, 120)
      result.push({ exception, fields: '' })
    }
  }
  return result
}

/** 从日志里抽执行摘要（读出/失败条数），用于概览展示 */
export function parseLogSummary(log: string): {
  readTotal?: number
  failedTotal?: number
  duration?: string
} {
  const result: { readTotal?: number; failedTotal?: number; duration?: string } = {}
  for (const line of (log || '').split('\n')) {
    const read = /读出记录总数\s*:\s*(\d+)/.exec(line)
    if (read) result.readTotal = Number(read[1])
    const failed = /读写失败总数\s*:\s*(\d+)/.exec(line)
    if (failed) result.failedTotal = Number(failed[1])
    const duration = /任务总计耗时\s*:\s*(\d+)s/.exec(line)
    if (duration) result.duration = `${duration[1]}s`
  }
  return result
}
