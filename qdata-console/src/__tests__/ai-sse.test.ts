/**
 * 智能问数：SSE 分帧与回复解析单测。
 *
 * 这两段是"流式问答"里最容易悄悄坏掉的部分——分帧错了会丢半句话，
 * 解析错了会把图表渲染成一段 JSON 文本，所以单独抽纯函数覆盖。
 */
import { describe, expect, it } from 'vitest'
import { consumeSse, parseStreamFrame } from '@/api/ai/sse'

const FRAME_A = 'data:{"code":200,"data":{"receive":{"id":null,"content":"{\\n"}}}\n\n'
const FRAME_B = 'data:{"code":200,"data":{"receive":{"id":9,"content":"{\\"success\\":true}"}}}\n\n'

describe('consumeSse', () => {
  it('一次拿到两个完整帧', () => {
    const { events, carry } = consumeSse(FRAME_A + FRAME_B)
    expect(events).toHaveLength(2)
    expect(events[0]).toContain('"content":"{\\n"')
    expect(carry).toBe('')
  })

  it('半帧留在 carry，下一块拼上后能解析', () => {
    const first = consumeSse(FRAME_A + FRAME_B.slice(0, 30))
    expect(first.events).toHaveLength(1)
    expect(first.carry.length).toBeGreaterThan(0)

    const second = consumeSse(FRAME_B.slice(30), first.carry)
    expect(second.events).toHaveLength(1)
    expect(second.events[0]).toContain('"id":9')
  })

  it('忽略空帧与心跳注释', () => {
    const { events } = consumeSse(':heartbeat\n\n' + FRAME_A)
    expect(events).toHaveLength(1)
  })
})

describe('parseStreamFrame', () => {
  it('解析过程帧（receive.id 为空）', () => {
    const frame = parseStreamFrame('{"code":200,"data":{"receive":{"id":null,"content":"{\\n"}}}')
    expect(frame?.code).toBe(200)
    expect(frame?.data?.receive?.id).toBeNull()
  })

  it('解析结束帧（receive.id 有值）', () => {
    const frame = parseStreamFrame('{"code":200,"data":{"send":null,"receive":{"id":9,"content":"{}"}}}')
    expect(frame?.data?.receive?.id).toBe(9)
  })

  it('解析错误帧', () => {
    const frame = parseStreamFrame('{"code":500,"data":null,"msg":"Required fields cannot be empty"}')
    expect(frame?.code).toBe(500)
    expect(frame?.msg).toContain('Required fields')
  })

  it('非法 JSON 返回 null 而不是抛错', () => {
    expect(parseStreamFrame('data: not-json')).toBeNull()
    expect(parseStreamFrame('')).toBeNull()
  })
})
