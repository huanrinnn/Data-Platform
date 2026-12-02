/**
 * 元数据变更记录的展示层解析。
 *
 * 后端 `mc_table_log.update_msg` / `mc_column_log.update_msg` 是采集任务写下的
 * 英文短句（例如 `Table comment changed; previous comment: , new comment: 客户表;`），
 * 直接铺在表格里既难读也不适合中文界面。这里把已知句式翻成中文，未知句式原样保留，
 * 保证"后端多写一种变更"时页面不会丢信息。
 *
 * 注意两套 `update_type` 含义不同：
 *   表变更：1 表属性 / 2 字段结构 / 3 索引 / 4 存储大小
 *   字段变更：1 注释 / 2 类型 / 3 长度 / 4 精度 / 5 小数位 / 6 默认值 / 7 主键 / 8 外键 / 9 可空
 */

export type ChangeDomain = 'table' | 'column'

export interface ChangeLine {
  /** 原始变更码，未知为 'other' */
  code: string
  /** 中文类型标签 */
  label: string
  /** 中文变更描述 */
  text: string
}

const TABLE_TYPE_LABELS: Record<string, string> = {
  '1': '表属性',
  '2': '字段结构',
  '3': '索引',
  '4': '存储大小',
}

const COLUMN_TYPE_LABELS: Record<string, string> = {
  '1': '注释',
  '2': '类型',
  '3': '长度',
  '4': '精度',
  '5': '小数位',
  '6': '默认值',
  '7': '主键',
  '8': '外键',
  '9': '可空',
}

/** 只有存储大小变化（采集例行记录，通常不需要关注） */
export function isStorageOnly(updateType?: string | null): boolean {
  const types = splitTypes(updateType)
  return types.length === 1 && types[0] === '4'
}

export function tableChangeTypeLabels(updateType?: string | null): string[] {
  return splitTypes(updateType).map((code) => TABLE_TYPE_LABELS[code] || `类型 ${code}`)
}

export function columnChangeTypeLabels(updateType?: string | null): string[] {
  return splitTypes(updateType).map((code) => COLUMN_TYPE_LABELS[code] || `类型 ${code}`)
}

export function formatBytes(size?: number | null): string {
  if (size === null || size === undefined || Number.isNaN(Number(size))) return '—'
  const n = Number(size)
  if (!Number.isFinite(n)) return '—'
  if (Math.abs(n) < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = n / 1024
  let index = 0
  while (Math.abs(value) >= 1024 && index < units.length - 1) {
    value /= 1024
    index += 1
  }
  const rounded = Math.abs(value) >= 100 ? Math.round(value) : Math.round(value * 10) / 10
  return `${rounded} ${units[index]}`
}

/** 一行一句中文，未识别的句式兜底为「其他」 */
export function parseTableChange(msg?: string | null): ChangeLine[] {
  const lines: ChangeLine[] = []
  for (const raw of splitLines(msg)) {
    const line = raw.replace(/[;；]\s*$/, '')
    if (!line) continue

    let m = line.match(/^Table comment changed; previous comment: (.*), new comment: (.*)$/)
    if (m) {
      lines.push({ code: '1', label: '表注释', text: `${quote(m[1])} → ${quote(m[2])}` })
      continue
    }

    m = line.match(/^Added: (\d+) columns: (.*)$/)
    if (m) {
      lines.push({ code: '2', label: '新增字段', text: `新增 ${m[1]} 个字段：${joinNames(m[2])}` })
      continue
    }

    m = line.match(/^Deleted: (\d+) columns: (.*)$/)
    if (m) {
      lines.push({ code: '2', label: '删除字段', text: `删除 ${m[1]} 个字段：${joinNames(m[2])}` })
      continue
    }

    m = line.match(/^Updated: (\d+) columns: (.*)$/)
    if (m) {
      lines.push({ code: '2', label: '修改字段', text: `修改 ${m[1]} 个字段：${joinNames(m[2])}` })
      continue
    }

    m = line.match(/^Table index fields changed; previous indexes: (.*), new index fields: (.*)$/)
    if (m) {
      lines.push({ code: '3', label: '索引', text: `${quote(m[1])} → ${quote(m[2])}` })
      continue
    }

    m = line.match(/^Table storage size changed; previous size: (\d+), new size: (\d+)$/)
    if (m) {
      lines.push({
        code: '4',
        label: '存储大小',
        text: `${formatBytes(Number(m[1]))} → ${formatBytes(Number(m[2]))}`,
      })
      continue
    }

    lines.push({ code: 'other', label: '其他', text: line })
  }
  return lines
}

export function parseColumnChange(msg?: string | null): ChangeLine[] {
  const lines: ChangeLine[] = []
  for (const raw of splitLines(msg)) {
    const line = raw.replace(/[;；]\s*$/, '')
    if (!line) continue

    let m = line.match(/^Column comment changed; previous comment: (.*), new comment: (.*)$/)
    if (m) {
      lines.push({ code: '1', label: '注释', text: `${quote(m[1])} → ${quote(m[2])}` })
      continue
    }

    m = line.match(/^Column type changed; previous type: (.*), new type: (.*)$/)
    if (m) {
      lines.push({ code: '2', label: '类型', text: `${quote(m[1])} → ${quote(m[2])}` })
      continue
    }

    m = line.match(/^Column length changed; previous length: (.*), new length: (.*)$/)
    if (m) {
      lines.push({ code: '3', label: '长度', text: `${quote(m[1])} → ${quote(m[2])}` })
      continue
    }

    m = line.match(/^Column precision changed; previous precision: (.*), new precision: (.*)$/)
    if (m) {
      lines.push({ code: '4', label: '精度', text: `${quote(m[1])} → ${quote(m[2])}` })
      continue
    }

    m = line.match(/^Column scale changed; previous scale: (.*), new scale: (.*)$/)
    if (m) {
      lines.push({ code: '5', label: '小数位', text: `${quote(m[1])} → ${quote(m[2])}` })
      continue
    }

    m = line.match(/^Column default changed; previous value: (.*), new value: (.*)$/)
    if (m) {
      lines.push({ code: '6', label: '默认值', text: `${quote(m[1])} → ${quote(m[2])}` })
      continue
    }

    m = line.match(/^Primary-key flag changed; previous flag: (.*), new flag: (.*)$/)
    if (m) {
      lines.push({ code: '7', label: '主键', text: `${flagText(m[1])} → ${flagText(m[2])}` })
      continue
    }

    m = line.match(/^Foreign-key flag changed; previous flag: (.*), new flag: (.*)$/)
    if (m) {
      lines.push({ code: '8', label: '外键', text: `${flagText(m[1])} → ${flagText(m[2])}` })
      continue
    }

    m = line.match(/^Nullable flag changed; previous flag: (.*), new flag: (.*)$/)
    if (m) {
      lines.push({ code: '9', label: '可空', text: `${flagText(m[1])} → ${flagText(m[2])}` })
      continue
    }

    lines.push({ code: 'other', label: '其他', text: line })
  }
  return lines
}

/** 抽屉标题上的一句话摘要：第一条 + 其余条数 */
export function changeSummary(lines: ChangeLine[], fallback: string): string {
  if (!lines.length) return fallback
  return lines.length > 1 ? `${lines[0].text}（共 ${lines.length} 项）` : lines[0].text
}

export const FIRST_TABLE_CHANGE = '首次采集入账（新建表版本）'
export const FIRST_COLUMN_CHANGE = '首次入账（版本 1）'

/** 单独导出便于测试 */
export function splitTypes(updateType?: string | null): string[] {
  return String(updateType || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

function splitLines(msg?: string | null): string[] {
  return String(msg || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

function quote(value: string): string {
  const text = value.trim()
  return text ? `「${text}」` : '（空）'
}

function joinNames(value: string): string {
  return value
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
    .join('、')
}

function flagText(value: string): string {
  const flag = value.trim()
  if (flag === '1') return '是'
  if (flag === '0') return '否'
  return quote(flag)
}
