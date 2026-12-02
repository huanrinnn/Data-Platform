/**
 * 渲染回归：页面能否把接口返回的行真正渲染到 DOM。
 * 数据来自真实后端抓取的夹具（scripts/capture-fixtures.mjs）。
 *
 * 注意：页面里普遍用 `useMessage()`，必须被 Naive UI 的 provider 包裹，
 * 与真实 App.vue 的结构保持一致，否则会抛「No outer n-message-provider」。
 */
import { describe, expect, it, vi, beforeAll } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import { defineComponent, h } from 'vue'
import { NConfigProvider, NDialogProvider, NMessageProvider, NNotificationProvider, zhCN, dateZhCN } from 'naive-ui'
import { permissionDirective } from '@/directives/permission'

vi.mock('@/api/system/role', async () => ({
  listRole: vi.fn(async () => (await import('./fixtures/role-list.json')).default),
  roleOptions: vi.fn(async () => (await import('./fixtures/role-options.json')).default),
  roleDeptTree: vi.fn(async () => ({ code: 200, msg: 'ok', depts: [], checkedKeys: [] })),
  getRole: vi.fn(async () => ({ code: 200, msg: 'ok', data: {} })),
  addRole: vi.fn(),
  updateRole: vi.fn(),
  deleteRole: vi.fn(),
  changeRoleStatus: vi.fn(),
  updateDataScope: vi.fn(),
  allocatedUserList: vi.fn(async () => ({ code: 200, msg: 'ok', rows: [], total: 0 })),
  unallocatedUserList: vi.fn(async () => ({ code: 200, msg: 'ok', rows: [], total: 0 })),
  cancelAuthUser: vi.fn(),
  selectAllAuthUser: vi.fn(),
  cancelAllAuthUser: vi.fn(),
}))

vi.mock('@/api/system/menu', async () => ({
  roleMenuTreeselect: vi.fn(async () => ({
    code: 200,
    msg: 'ok',
    checkedKeys: [],
    menus: (await import('./fixtures/menu-list.json')).default.data,
  })),
  listMenu: vi.fn(async () => (await import('./fixtures/menu-list.json')).default),
  menuTreeselect: vi.fn(async () => ({ code: 200, msg: 'ok', data: [] })),
  getMenu: vi.fn(),
  addMenu: vi.fn(),
  updateMenu: vi.fn(),
  deleteMenu: vi.fn(),
}))

vi.mock('@/api/system/dict', async () => ({
  getDictByType: vi.fn(async () => (await import('./fixtures/dict-sys-normal-disable.json')).default),
  listDictType: vi.fn(),
  listDictData: vi.fn(),
  dictTypeOptions: vi.fn(),
  getDictType: vi.fn(),
  addDictType: vi.fn(),
  updateDictType: vi.fn(),
  deleteDictType: vi.fn(),
  refreshDictCache: vi.fn(),
}))

/** 与 App.vue 同构的 provider 外壳 */
function makeHost(Page: unknown) {
  return defineComponent({
    setup() {
      return () =>
        h(NConfigProvider, { locale: zhCN, dateLocale: dateZhCN }, () =>
          h(NDialogProvider, null, () =>
            h(NNotificationProvider, { max: 3 }, () =>
              h(NMessageProvider, { max: 4 }, () => h(Page as never)),
            ),
          ),
        )
    },
  })
}

async function mountPage(loader: () => Promise<{ default: unknown }>) {
  const pinia = createPinia()
  setActivePinia(pinia)

  const { useAuthStore } = await import('@/stores/auth')
  const auth = useAuthStore()
  auth.roles = ['admin']
  auth.permissions = ['*:*:*']

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div/>' } }],
  })

  const Page = (await loader()).default
  const wrapper = mount(makeHost(Page), {
    global: {
      plugins: [pinia, router],
      directives: { permi: permissionDirective },
    },
  })
  await flushPromises()
  await flushPromises()
  await new Promise((r) => setTimeout(r, 50))
  await flushPromises()
  return wrapper
}

describe('角色管理页渲染', () => {
  let roleFixture: { rows: Array<Record<string, unknown>>; total: number }

  beforeAll(async () => {
    roleFixture = (await import('./fixtures/role-list.json')).default as typeof roleFixture
  })

  it('夹具是真实后端数据（9 条角色）', () => {
    expect(roleFixture.rows).toHaveLength(9)
    expect(roleFixture.total).toBe(9)
  })

  it('9 条角色的名称全部出现在 DOM 里', async () => {
    const wrapper = await mountPage(() => import('@/views/system/role/RoleListView.vue'))
    const text = wrapper.text()

    const names = roleFixture.rows.map((r) => String(r.roleName))
    const missing = names.filter((name) => !text.includes(name))

    expect(missing, `未渲染的角色：${missing.join('、')}`).toEqual([])

    wrapper.unmount()
  })
})
