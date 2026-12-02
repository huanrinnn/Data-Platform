import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { NMessageProvider } from 'naive-ui'
import DsApiCatalogView from '@/views/ds/api/DsApiCatalogView.vue'

/** 普通用户入口：只出现业务说明，不出现 SQL / 密钥 / 编辑按钮 */
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))

vi.mock('@/api/att/cat', () => ({
  apiCatApi: {
    list: vi.fn(async () => ({ data: [{ id: 27, name: '客户域接口', code: 'A01' }] })),
  },
}))

vi.mock('@/api/ds/api', () => ({
  listDsApis: vi.fn(async () => ({
    data: {
      rows: [
        {
          id: 12,
          name: '客户价值排行榜查询',
          apiUrl: '/customer/value-rank',
          reqMethod: '1',
          status: '1',
          catCode: 'A01',
          apiVersion: 'v1.0.0',
          description: '按客户价值等级查询排行',
          configJson: JSON.stringify({ sourceId: '13', apiServiceType: '2', sqlText: 'select 1' }),
          reqParams: JSON.stringify([{ paramName: 'city', paramComment: '城市', nullable: '1' }]),
          resParams: JSON.stringify([{ fieldName: 'customer_id', dataType: 'bigint' }]),
        },
      ],
      total: 1,
    },
  })),
  testDsApi: vi.fn(),
  trialDsApi: vi.fn(),
}))

vi.mock('@/api/ds/apply', () => ({
  listMyDsApiApplies: vi.fn(async () => ({ data: { rows: [], total: 0 } })),
  applyDsApi: vi.fn(),
  cancelDsApiApply: vi.fn(),
}))

vi.mock('@/api/ds/log', () => ({
  listDsApiLogs: vi.fn(async () => ({ data: { rows: [], total: 0 } })),
}))

describe('DsApiCatalogView', () => {
  it('渲染面向业务用户的服务卡片', async () => {
    setActivePinia(createPinia())
    const host = defineComponent({
      setup: () => () => h(NMessageProvider, null, { default: () => h(DsApiCatalogView) }),
    })
    const wrapper = mount(host)
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain('数据服务')
    expect(text).toContain('客户价值排行榜查询')
    expect(text).toContain('按客户价值等级查询排行')
    expect(text).toContain('查看文档')
    expect(text).toContain('客户域接口')
  })
})
