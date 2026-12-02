export type TagApplyMode = 'append' | 'replace'

/**
 * 批量打标的标签合并规则。
 *
 * 后端是整表替换语义（传最终列表），所以批量操作必须先在本地算好：
 *  - append：保留资产已有标签，再并上本次选择（去重）
 *  - replace：完全用本次选择替换
 */
export function mergeTagIds(
  current: Array<number | string> | undefined,
  selected: number[],
  mode: TagApplyMode,
): number[] {
  const picked = selected.filter((id) => Number.isFinite(id) && id > 0)
  if (mode === 'replace') return Array.from(new Set(picked))
  const merged = (current || [])
    .map((id) => Number(id))
    .filter((id) => Number.isFinite(id) && id > 0)
  for (const id of picked) {
    if (!merged.includes(id)) merged.push(id)
  }
  return merged
}
