import { request } from '@/api/client'
import type { AjaxResult, PageQuery } from '@/api/types'

/**
 * 资产标签（基础配置 → 资产标签）
 *
 * 标签是唯一"多值"的维度：核心资产 / 敏感数据 / 对外共享 / 原始数据……
 * 标签本身按标签类目（att_tag_cat）分组，类目入口在页面里用抽屉维护。
 * 资产与标签是多对多（att_tag_asset_rel）。
 */
export interface TagItem {
  id: number
  name?: string
  description?: string
  /** 所属标签类目编码 */
  catCode?: string
  catName?: string
  /** 已关联的资产数 */
  aeestCount?: number
  status?: string
  validFlag?: boolean
  createTime?: string
}

export interface TagQuery extends PageQuery {
  name?: string
  catCode?: string
}

/** GET /att/tag/list —— 分页形态是 CommonResult 嵌套：{ code, msg, data: { rows, total } } */
export function listTag(query?: TagQuery) {
  return request.get<AjaxResult<{ rows?: TagItem[]; total?: number }>>('/att/tag/list', query)
}

/** POST /att/tag */
export function addTag(data: Partial<TagItem>) {
  return request.post<AjaxResult<number>>('/att/tag', data)
}

/** PUT /att/tag */
export function updateTag(data: Partial<TagItem>) {
  return request.put<AjaxResult<number>>('/att/tag', data)
}

/** DELETE /att/tag/{ids} */
export function deleteTag(ids: number | number[]) {
  const value = Array.isArray(ids) ? ids.join(',') : ids
  return request.delete<AjaxResult<number>>(`/att/tag/${value}`)
}

/**
 * 给资产设置标签：POST /att/tagAssetRel
 *
 * 后端是**整表替换**语义（先删资产全部关系，再按 tagIds 重建），
 * 所以调用方必须传「最终想要的完整标签列表」，传空数组即清空。
 * 后端会顺带重算被影响标签的 aeestCount。
 */
export function setAssetTags(assetId: number, tagIds: number[]) {
  return request.post<AjaxResult<number>>('/att/tagAssetRel', {
    assetId: String(assetId),
    tagIds: tagIds.map((id) => String(id)),
  })
}
