/** happy-dom 缺失的浏览器能力补齐，供 Naive UI 在测试环境挂载。 */
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const g = globalThis as unknown as Record<string, unknown>

if (!g.ResizeObserver) {
  g.ResizeObserver = ResizeObserverStub
}

if (!g.matchMedia) {
  g.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
}

if (!g.requestAnimationFrame) {
  g.requestAnimationFrame = (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 0)
  g.cancelAnimationFrame = (id: number) => clearTimeout(id)
}
