import { request } from '@/api/client'
import type { AjaxResult, PageQuery, TableDataInfo } from '@/api/types'

export interface SysPost {
  postId?: number
  postCode?: string
  postName?: string
  postSort?: number
  status?: string
  remark?: string
  createTime?: string
}

/** GET /system/post/list */
export function listPost(query: PageQuery & { postCode?: string; postName?: string; status?: string }) {
  return request.get<TableDataInfo<SysPost>>('/system/post/list', query)
}

/** GET /system/post/optionselect — used by the user form's 岗位 selector */
export function postOptions() {
  return request.get<AjaxResult<SysPost[]>>('/system/post/optionselect')
}

/** GET /system/post/{postId} */
export function getPost(postId: number) {
  return request.get<AjaxResult<SysPost>>(`/system/post/${postId}`)
}

/** POST /system/post */
export function addPost(data: SysPost) {
  return request.post<AjaxResult>('/system/post', data)
}

/** PUT /system/post */
export function updatePost(data: SysPost) {
  return request.put<AjaxResult>('/system/post', data)
}

/** DELETE /system/post/{postIds} */
export function deletePost(postIds: number | number[]) {
  const ids = Array.isArray(postIds) ? postIds.join(',') : postIds
  return request.delete<AjaxResult>(`/system/post/${ids}`)
}
