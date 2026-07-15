import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

vi.mock('@/api', () => ({
  ApiError: class ApiError extends Error {},
  userApi: { requestDeletion: vi.fn() },
}))
vi.mock('@/utils', () => ({
  getToken: vi.fn(() => null), setToken: vi.fn(), clearToken: vi.fn(), isTokenExpired: vi.fn(() => false),
}))

import { userApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { useAccountLifecycle } from './account-lifecycle'

describe('account deletion lifecycle', () => {
  beforeEach(() => { setActivePinia(createPinia()); vi.clearAllMocks() })

  it.each([[false, true], [true, false]])('does nothing when either confirmation is cancelled', async (first, second) => {
    const confirm = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second)
    const logout = vi.spyOn(useAuthStore(), 'logout')
    const reLaunch = vi.fn()
    const state = useAccountLifecycle({ confirm, reLaunch })

    expect(await state.requestDeletion()).toBe(false)
    expect(userApi.requestDeletion).not.toHaveBeenCalled()
    expect(logout).not.toHaveBeenCalled()
    expect(reLaunch).not.toHaveBeenCalled()
  })

  it('keeps the session on API failure and permits retry', async () => {
    const confirm = vi.fn().mockResolvedValue(true)
    vi.mocked(userApi.requestDeletion).mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(null)
    const logout = vi.spyOn(useAuthStore(), 'logout')
    const reLaunch = vi.fn()
    const state = useAccountLifecycle({ confirm, reLaunch })

    expect(await state.requestDeletion()).toBe(false)
    expect(state.error.value).toBe('删除申请提交失败，请稍后重试')
    expect(logout).not.toHaveBeenCalled()
    expect(await state.requestDeletion()).toBe(true)
    expect(logout).toHaveBeenCalledOnce()
    expect(reLaunch).toHaveBeenCalledWith({ url: '/pages/index/index' })
  })

  it('blocks concurrent deletion requests', async () => {
    let finish!: () => void
    vi.mocked(userApi.requestDeletion).mockImplementation(() => new Promise<null>((resolve) => { finish = () => resolve(null) }))
    const state = useAccountLifecycle({ confirm: vi.fn().mockResolvedValue(true), reLaunch: vi.fn() })
    const first = state.requestDeletion()
    await Promise.resolve(); await Promise.resolve()
    expect(await state.requestDeletion()).toBe(false)
    expect(userApi.requestDeletion).toHaveBeenCalledOnce()
    finish(); await first
  })

  it('blocks a second request while the first confirmation is still open', async () => {
    let answer!: (confirmed: boolean) => void
    const confirm = vi.fn(() => new Promise<boolean>((resolve) => { answer = resolve }))
    const state = useAccountLifecycle({ confirm, reLaunch: vi.fn() })

    const first = state.requestDeletion()
    expect(state.deleting.value).toBe(true)
    expect(await state.requestDeletion()).toBe(false)
    expect(confirm).toHaveBeenCalledOnce()
    answer(false)
    await first
    expect(state.deleting.value).toBe(false)
  })
})
