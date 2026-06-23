import { beforeEach } from 'vitest'

/**
 * Vitest 全局 setup：为依赖 uni.* 运行时 API 的模块提供内存级 mock。
 * 仅用于单元测试，不模拟真实平台行为。
 */
const memoryStore = new Map<string, unknown>()

;(globalThis as Record<string, unknown>).uni = {
  getStorageSync: (key: string) => memoryStore.get(key) ?? '',
  setStorageSync: (key: string, data: unknown) => {
    memoryStore.set(key, data)
  },
  removeStorageSync: (key: string) => {
    memoryStore.delete(key)
  },
}

// 每个用例前清空存储，保证用例隔离
beforeEach(() => {
  memoryStore.clear()
})
