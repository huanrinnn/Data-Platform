import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { usePermissionStore } from '@/stores/permission'
import { useProjectStore } from '@/stores/project'

/**
 * Public routes. Everything else is generated at runtime from `GET /getRouters`
 * and mounted as children of the console layout, so the backend menu table keeps
 * being the single source of truth for navigation and permissions.
 */
export const publicRoutes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/auth/LoginView.vue'),
    meta: { title: '登录', public: true },
  },
  {
    path: '/403',
    name: 'forbidden',
    component: () => import('@/views/error/ForbiddenView.vue'),
    meta: { title: '无访问权限', public: true },
  },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.VITE_ROUTE_BASE || '/'),
  routes: [
    ...publicRoutes,
    {
      path: '/',
      name: 'console',
      component: () => import('@/layouts/ConsoleLayout.vue'),
      children: [
        {
          path: '',
          name: 'welcome',
          component: () => import('@/views/home/WelcomeView.vue'),
          meta: { title: '工作台' },
        },
        {
          // Reached from the topbar user menu; the backend menu has no entry for it.
          // Kept outside /sys/* so it can never collide with a backend-defined path.
          path: '/profile',
          name: 'profile',
          component: () => import('@/views/system/profile/ProfileView.vue'),
          meta: { title: '个人中心' },
        },
        // ---- 数据服务管理（后端菜单里没有，收进「管理服务」入口，普通用户导航不可见）----
        {
          path: '/ds/manage/applies',
          name: 'ds-manage-applies',
          component: () => import('@/views/ds/api/DsApiApplyManageView.vue'),
          meta: { title: '开通审批', requiresManage: true },
        },
        {
          path: '/ds/manage/apis',
          name: 'ds-manage-apis',
          component: () => import('@/views/ds/api/DsApiView.vue'),
          meta: { title: 'API 管理', requiresManage: true },
        },
        {
          path: '/ds/manage/clients',
          name: 'ds-manage-clients',
          component: () => import('@/views/ds/client/DsClientView.vue'),
          meta: { title: '应用与授权', requiresManage: true },
        },
        {
          path: '/ds/manage/logs',
          name: 'ds-manage-logs',
          component: () => import('@/views/ds/apiLog/DsApiLogView.vue'),
          meta: { title: '调用日志', requiresManage: true },
        },
        {
          path: '/ds/manage/categories',
          name: 'ds-manage-categories',
          component: () => import('@/views/ds/apiCat/DsApiCatView.vue'),
          meta: { title: '服务类目', requiresManage: true },
        },
      ],
    },
    {
      // 兜底 404。注意这里**不能**标 `public`：
      // 业务路由是登录后按后端菜单动态 addRoute 的，首次直接访问/刷新业务地址时，
      // 该地址还没注册，会先匹配到这条 404。如果它是 public，守卫会在挂载动态路由之前
      // 直接放行并渲染 404，页面就再也回不到真实路由了。
      // 不标 public 的话，守卫会先加载菜单路由再重新解析同一个地址，从而命中真实页面。
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/views/error/NotFoundView.vue'),
      meta: { title: '页面不存在' },
    },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

let dynamicRoutesMounted = false

router.beforeEach(async (to) => {
  const auth = useAuthStore()

  if (to.meta.public) {
    // Already signed in and asking for /login -> go home
    if (to.name === 'login' && auth.token && auth.infoLoaded) return { path: '/' }
    return true
  }

  if (!auth.token) {
    return { path: '/login', query: { redirect: to.fullPath } }
  }

  if (!auth.infoLoaded) {
    try {
      await auth.fetchInfo()
    } catch {
      auth.reset()
      return { path: '/login', query: { redirect: to.fullPath } }
    }
  }

  // 管理端页面不挂在菜单上，靠按钮进入；直接敲 URL 也要求编辑权限
  if (to.meta.requiresManage && !auth.hasPermi('da:asset:edit')) {
    return { path: '/ds/api' }
  }

  if (!dynamicRoutesMounted) {
    const permission = usePermissionStore()
    const routes = await permission.load()
    for (const route of routes) {
      router.addRoute('console', route)
    }
    // dpp 下的列表接口都要求 projectCode，进入任何页面前先把项目上下文准备好
    await useProjectStore().load()
    dynamicRoutesMounted = true
    // Re-enter: the target route only exists after addRoute, so resolve again.
    // 必须按 path 重新解析：直接返回 { ...to } 会把上一次解析出来的 name（首次进入业务地址时
    // 是兜底 404 的 name）一起带回，导航仍会落在 404 上。
    return { path: to.fullPath, replace: true }
  }

  return true
})

router.afterEach((to) => {
  const title = (to.meta.title as string) || ''
  document.title = title ? `${title} · qData Console` : 'qData Console'
})

export function resetDynamicRoutes() {
  // Simplest reliable teardown: full reload drops every addRoute entry.
  window.location.href = '/login'
}

export default router
