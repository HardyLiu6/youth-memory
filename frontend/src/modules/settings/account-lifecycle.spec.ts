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

function createSyncFailingNavigation() {
  return vi.fn((_options: { url: string }): void => { throw new Error('navigation') })
}

function createAsyncFailingNavigation() {
  return vi.fn((_options: { url: string }): Promise<void> => Promise.reject(new Error('navigation')))
}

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
    expect(state.submitted.value).toBe(false)
    expect(logout).not.toHaveBeenCalled()
    expect(await state.requestDeletion()).toBe(true)
    expect(logout).toHaveBeenCalledOnce()
    expect(reLaunch).toHaveBeenCalledWith({ url: '/pages/index/index' })
  })

  it.each([
    ['sync throw', createSyncFailingNavigation],
    ['async fail', createAsyncFailingNavigation],
  ] as const)('keeps a terminal submitted state when navigation has a %s', async (_name, createNavigation) => {
    vi.mocked(userApi.requestDeletion).mockResolvedValueOnce(null)
    const logout = vi.spyOn(useAuthStore(), 'logout')
    const reLaunch = createNavigation()
    const state = useAccountLifecycle({ confirm: vi.fn().mockResolvedValue(true), reLaunch })

    expect(await state.requestDeletion()).toBe(true)
    expect(state.submitted.value).toBe(true)
    expect(state.error.value).toBe('')
    expect(state.navigationError.value).toBe('删除申请已提交，请手动返回首页')
    expect(logout).toHaveBeenCalledOnce()
    expect(await state.requestDeletion()).toBe(false)
    expect(userApi.requestDeletion).toHaveBeenCalledOnce()
  })

  it('can retry only home navigation after deletion was submitted', async () => {
    vi.mocked(userApi.requestDeletion).mockResolvedValueOnce(null)
    const reLaunch = vi.fn().mockRejectedValueOnce(new Error('navigation')).mockResolvedValueOnce(undefined)
    const state = useAccountLifecycle({ confirm: vi.fn().mockResolvedValue(true), reLaunch })
    await state.requestDeletion()

    expect(await state.returnHome()).toBe(true)
    expect(state.navigationError.value).toBe('')
    expect(userApi.requestDeletion).toHaveBeenCalledOnce()
    expect(reLaunch).toHaveBeenCalledTimes(2)
  })

  it('blocks concurrent deletion requests', async () => {
    let finish!: () => void
    vi.mocked(userApi.requestDeletion).mockImplementation(() => new Promise<null>((resolve) => { finish = () => resolve(null) }))
    const state = useAccountLifecycle({ confirm: vi.fn().mockResolvedValue(true), reLaunch: vi.fn() })
    const first = state.requestDeletion()
    await vi.waitFor(() => expect(userApi.requestDeletion).toHaveBeenCalledOnce())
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
