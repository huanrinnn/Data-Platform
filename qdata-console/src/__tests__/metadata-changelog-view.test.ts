import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import MetadataChangeLogView from '@/views/dg/metadata/MetadataChangeLogView.vue'

vi.mock('@/stores/project', () => ({
  useProjectStore: () => ({ currentId: 1, currentCode: '141883958809440' }),
}))

/**
 * 渲染冒烟：变更说明是后端英文句式，页面必须渲染成中文；
 * 这里同时锁住"表变更"页签与表名。
 */
vi.mock('@/api/mc/metadata', () => ({
  listMcTable: vi.fn(async () => ({
    data: { rows: [{ id: 597, tableName: 'ods_app_customers', dbName: 'qdata_platform_ods' }], total: 1 },
  })),
}))

vi.mock('@/api/mc/metadataLog', () => ({
  listMcTableLogs: vi.fn(async () => ({
    data: {
      rows: [
        {
          id: 1,
          tableId: 597,
          tableName: 'ods_app_customers',
          dbName: 'qdata_platform_ods',
          version: 'V2026.11.051229',
          updateType: '1',
          updateMsg: 'Table comment changed; previous comment: , new comment: 客户主表;',
          createBy: 'admin',
          createTime: '2026-11-05 12:29:06',
        },
      ],
      total: 1,
    },
  })),
  listMcColumnLogs: vi.fn(async () => ({ data: { rows: [], total: 0 } })),
}))

describe('MetadataChangeLogView', () => {
  it('渲染表变更列表与中文变更说明', async () => {
    const wrapper = mount(MetadataChangeLogView, { global: { stubs: { teleport: true } } })
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain('元数据变更记录')
    expect(text).toContain('表变更（1）')
    expect(text).toContain('ods_app_customers')
    expect(text).toContain('表属性')
    expect(text).toContain('（空） → 「客户主表」')
  })
})
