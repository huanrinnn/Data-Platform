/**
 * Unified backend contracts, mirrors Java classes:
 *  - AjaxResult   (tech.qiantong.qdata.common.core.domain.AjaxResult)   -> { code, msg, data }
 *  - TableDataInfo(tech.qiantong.qdata.common.core.page.TableDataInfo)  -> { code, msg, rows, total }
 *  - PageDomain   (tech.qiantong.qdata.common.core.page.PageDomain)     -> pageNum / pageSize / orderByColumn / isAsc
 */

/** AjaxResult envelope. `data` is optional because AjaxResult extends HashMap. */
export interface AjaxResult<T = unknown> {
  code: number
  msg: string
  data?: T
}

/** Paginated payload returned by `startPage()` based endpoints. */
export interface TableDataInfo<T = unknown> {
  code: number
  msg: string
  rows: T[]
  total: number
}

/** Pagination + sorting query accepted by every list endpoint. */
export interface PageQuery {
  pageNum?: number
  pageSize?: number
  /** camelCase column name; backend converts to snake_case */
  orderByColumn?: string
  isAsc?: 'asc' | 'desc'
}

/** Discriminates the two success shapes so callers can narrow safely. */
export function isTableData<T>(payload: TableDataInfo<T> | AjaxResult<T>): payload is TableDataInfo<T> {
  return Array.isArray((payload as TableDataInfo<T>).rows)
}

/**
 * Read a payload that may be either wrapped in `data` or flattened onto the
 * envelope. Java's AjaxResult extends HashMap, so several endpoints do
 * `AjaxResult.success().put("user", user)` which yields
 * `{ code, msg, user, roles }` with NO `data` key. Verified against the running
 * backend for: /getInfo, /system/user/{id}, /system/user/authRole/{id},
 * /system/role/deptTree/{id}, /system/menu/roleMenuTreeselect/{id}.
 */
export function flatPayload<T>(res: unknown): T {
  const body = res as Record<string, unknown> | null | undefined
  if (body && typeof body === 'object' && 'data' in body && body.data !== undefined && body.data !== null) {
    return body.data as T
  }
  return body as unknown as T
}

/**
 * 归一化三种分页响应形态（实测于运行中的后端）：
 *  1) TableDataInfo：顶层 { total, rows }
 *  2) AjaxResult + 数组：{ data: [...] }
 *  3) CommonResult + 嵌套分页：{ data: { total, rows } }
 * 返回统一 { rows, total }，页面无需关心是哪一种。
 */
export function pageOf<T>(res: unknown): { rows: T[]; total: number } {
  const body = res as Record<string, unknown> | null | undefined
  const inner = body?.data as Record<string, unknown> | T[] | undefined

  const topRows = body?.rows
  if (Array.isArray(topRows)) {
    return { rows: topRows as T[], total: Number(body?.total ?? topRows.length) }
  }
  if (Array.isArray(inner)) {
    return { rows: inner as T[], total: inner.length }
  }
  const nestedRows = (inner as Record<string, unknown> | undefined)?.rows
  if (Array.isArray(nestedRows)) {
    return {
      rows: nestedRows as T[],
      total: Number((inner as Record<string, unknown>).total ?? nestedRows.length),
    }
  }
  return { rows: [], total: 0 }
}

/** Menu/dept tree node returned by treeselect-style endpoints ({id,label,children}). */
export interface DeptTreeNode {
  id: number
  label: string
  children?: DeptTreeNode[]
}

export interface CaptchaImage {
  /** base64 image body, without the `data:image/gif;base64,` prefix when `captchaEnabled` */
  img: string
  uuid: string
  captchaEnabled: boolean
}

export interface LoginPayload {
  username: string
  password: string
  code?: string
  uuid?: string
}

export interface LoginResult {
  token: string
}

/** Shape of `GET /getInfo` */
export interface UserInfoResult {
  user: SysUserProfile
  roles: string[]
  permissions: string[]
  isDefaultModifyPwd?: boolean
  isPasswordExpired?: boolean
}

export interface SysUserProfile {
  userId: number
  userName: string
  nickName: string
  deptId?: number
  email?: string
  phonenumber?: string
  sex?: string
  avatar?: string
  status?: string
  createTime?: string
  remark?: string
}

/** Router node returned by `GET /getRouters` (Java: RouterVo) */
export interface BackendRoute {
  name?: string
  path: string
  hidden?: boolean
  redirect?: string
  component?: string
  alwaysShow?: boolean
  query?: string
  meta?: {
    title?: string
    icon?: string
    noCache?: boolean
    link?: string
  }
  children?: BackendRoute[]
}
