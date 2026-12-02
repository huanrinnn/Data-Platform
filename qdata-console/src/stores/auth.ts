import { defineStore } from 'pinia'
import { getInfo, login as loginApi, logout as logoutApi } from '@/api/system/auth'
import { getToken, removeToken, setToken, PROJECT_KEY } from '@/api/client'
import type { LoginPayload, SysUserProfile, UserInfoResult } from '@/api/types'
import { flatPayload } from '@/api/types'

interface AuthState {
  token: string
  userId: number | null
  userName: string
  nickName: string
  avatar: string
  deptId: number | null
  projectId: string
  roles: string[]
  permissions: string[]
  infoLoaded: boolean
}

export const useAuthStore = defineStore('auth', {
  state: (): AuthState => ({
    token: getToken(),
    userId: null,
    userName: '',
    nickName: '',
    avatar: '',
    deptId: null,
    projectId: localStorage.getItem(PROJECT_KEY) || '',
    roles: [],
    permissions: [],
    infoLoaded: false,
  }),
  getters: {
    /** Super admin bypasses every permission check, matching backend semantics. */
    isAdmin: (state) => state.roles.includes('admin') || state.permissions.includes('*:*:*'),
    displayName: (state) => state.nickName || state.userName || '未登录',
  },
  actions: {
    async login(payload: LoginPayload) {
      const res = await loginApi(payload)
      const token = (res as unknown as { token: string }).token
      if (!token) throw new Error('登录响应中缺少 token')
      setToken(token)
      this.token = token
      return res
    },

    async fetchInfo() {
      const res = await getInfo()
      // Verified against the running backend: /getInfo flattens user/roles/permissions
      // onto the envelope (AjaxResult extends HashMap), there is NO `data` wrapper.
      const data = flatPayload<UserInfoResult>(res)
      if (!data?.user) throw new Error('获取用户信息失败')

      const user: SysUserProfile = data.user
      this.userId = user.userId
      this.userName = user.userName
      this.nickName = user.nickName
      this.deptId = user.deptId ?? null
      this.avatar = user.avatar || ''
      this.roles = data.roles?.length ? data.roles : ['ROLE_DEFAULT']
      this.permissions = data.permissions || []
      this.infoLoaded = true
      return data
    },

    async logout() {
      try {
        await logoutApi()
      } catch {
        // A failed logout must still clear the local session.
      }
      this.reset()
    },

    reset() {
      removeToken()
      localStorage.removeItem(PROJECT_KEY)
      this.$reset()
      this.token = ''
      // $reset restores the initial state which read the (now removed) token.
      this.projectId = ''
    },

    setProject(projectId: string) {
      this.projectId = projectId
      localStorage.setItem(PROJECT_KEY, projectId)
    },

    /** Permission code check; supports the `*:*:*` wildcard. */
    hasPermi(code: string | string[]): boolean {
      if (this.isAdmin) return true
      const codes = Array.isArray(code) ? code : [code]
      return codes.some((item) => this.permissions.includes(item))
    },

    hasRole(role: string | string[]): boolean {
      if (this.roles.includes('admin')) return true
      const target = Array.isArray(role) ? role : [role]
      return target.some((item) => this.roles.includes(item))
    },
  },
})
