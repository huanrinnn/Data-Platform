import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { NMessageProvider } from 'naive-ui'
import SensitiveLevelView from '@/views/da/security/SensitiveLevelView.vue'

/**
 * 渲染冒烟：等级列表 + 脱敏预览必须按规则展示；
 * 页面用到 useMessage，必须包 NMessageProvider（与真实 App 一致）。
 */
vi.mock('@/api/da/security', () => ({
  listSensitiveLevels: vi.fn(async () => ({
    data: {
      rows: [
        {
          id: 11,
          sensitiveLevel: '手机号',
          sensitiveRule: '3',
          startCharLoc: 4,
          endCharLoc: 7,
          maskCharacter: '*',
          onlineFlag: '1',
        },
      ],
      total: 1,
    },
  })),
  listSensitiveColumns: vi.fn(async () => ({ data: { rows: [], total: 0 } })),
  updateColumnSensitiveLevel: vi.fn(),
}))

vi.mock('@/api/da/asset', () => ({
  listAssetPage: vi.fn(async () => ({ data: { rows: [], total: 0 } })),
}))

vi.mock('@/api/system/dict', () => ({
  getDictByType: vi.fn(async () => ({ data: [{ dictLabel: '自定义', dictValue: '3' }] })),
}))

vi.mock('@/api/client', () => ({
  request: { post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}))

describe('SensitiveLevelView', () => {
  it('渲染等级列表与脱敏预览', async () => {
    const host = defineComponent({
      setup: () => () => h(NMessageProvider, null, { default: () => h(SensitiveLevelView) }),
    })
    const wrapper = mount(host)
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain('数据安全')
    expect(text).toContain('敏感等级（1）')
    expect(text).toContain('手机号')
    expect(text).toContain('138****8000')
  })
})
