import { request } from '@/api/client'
import type { AjaxResult, CaptchaImage, LoginPayload, LoginResult, UserInfoResult, BackendRoute } from '@/api/types'

/** POST /login — body { username, password, code, uuid } */
export function login(data: LoginPayload) {
  return request.post<AjaxResult<never> & LoginResult>('/login', data, {
    headers: { isToken: false },
  })
}

/** POST /logout */
export function logout() {
  return request.post<AjaxResult>('/logout')
}

/** GET /getInfo — user + roles + permission codes */
export function getInfo() {
  return request.get<AjaxResult<UserInfoResult>>('/getInfo')
}

/** GET /getRouters — menu tree whose `component` field is a view path string */
export function getRouters() {
  return request.get<AjaxResult<BackendRoute[]>>('/getRouters')
}

/**
 * GET /captchaImage
 * Verified live: the payload is FLATTENED onto the envelope
 * (`{ msg, code, img, uuid, captchaEnabled }`) because Java's AjaxResult extends
 * HashMap — there is no `data` wrapper. Always read it with `flatPayload()`.
 */
export function getCaptchaImage() {
  return request.get<AjaxResult & CaptchaImage>(
    '/captchaImage',
    undefined,
    { headers: { isToken: false }, timeout: 20_000 },
  )
}
