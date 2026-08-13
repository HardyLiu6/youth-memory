import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { foodMapApi, mediaApi, userApi } from '@/api'
import ClassmatesPage from './index.vue'

vi.mock('@/api', () => ({
  ApiError: class ApiError extends Error {},
  userApi: { listDirectory: vi.fn() },
  foodMapApi: { listCities: vi.fn() },
  mediaApi: { getAccessUrl: vi.fn() },
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ account: { accountStatus: 'ACTIVE' } }),
}))

vi.mock('@/modules/auth/page-access', async () => {
  const { ref } = await import('vue')
  return {
    useActivePageAccess: () => ({
      accessState: ref('active'),
      initialize: async (loader: () => void | Promise<void>) => {
        await loader()
        return true
      },
      retry: vi.fn(),
    }),
  }
})

function directoryResult() {
  return { items: [], total: 0, page: 1, pageSize: 20 }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

function mountPage() {
  return mount(ClassmatesPage, {
    global: {
      stubs: {
        YmTopnav: true,
        YmPageAccessState: true,
      },
    },
  })
}

beforeEach(() => {
  vi.mocked(userApi.listDirectory).mockResolvedValue(directoryResult())
  vi.mocked(foodMapApi.listCities).mockResolvedValue([])
  vi.mocked(mediaApi.getAccessUrl).mockResolvedValue({
    url: 'https://media.example/avatar',
    expiresInSeconds: 300,
  })
  Object.assign(globalThis, {
    getCurrentPages: () => [{ options: {} }],
  })
  Object.assign(uni, {
    reLaunch: vi.fn(),
    navigateTo: vi.fn(),
    showToast: vi.fn(),
  })
})

afterEach(() => vi.clearAllMocks())

describe('classmates page mounted advanced filters', () => {
  it('submits the raw drafts exactly once from the apply button and renders applied summary', async () => {
    const wrapper = mountPage()
    await flushPromises()
    vi.mocked(userApi.listDirectory).mockClear()

    await wrapper.get('#class-filter-input').setValue('  软件 2 班  ')
    await wrapper.get('#graduation-year-filter-input').setValue(' 2024 ')
    await wrapper.get('.advanced-filter-apply').trigger('click')
    await flushPromises()

    expect(userApi.listDirectory).toHaveBeenCalledOnce()
    expect(userApi.listDirectory).toHaveBeenCalledWith(expect.objectContaining({
      className: '软件 2 班',
      graduationYear: 2024,
    }))
    expect(wrapper.text()).toContain('班级：软件 2 班')
    expect(wrapper.text()).toContain('毕业年份：2024')
    wrapper.unmount()
  })

  it('submits once from Enter and disables both inputs and button while loading', async () => {
    const wrapper = mountPage()
    await flushPromises()
    const pending = deferred<ReturnType<typeof directoryResult>>()
    vi.mocked(userApi.listDirectory).mockClear()
    vi.mocked(userApi.listDirectory).mockReturnValueOnce(pending.promise)

    await wrapper.get('#class-filter-input').setValue('软件 1 班')
    await wrapper.get('#graduation-year-filter-input').setValue('2025')
    await wrapper.get('#graduation-year-filter-input').trigger('confirm')
    await flushPromises()

    expect(userApi.listDirectory).toHaveBeenCalledOnce()
    expect(wrapper.get('.advanced-filter-apply').attributes('disabled')).toBeDefined()
    expect(wrapper.get('.advanced-filter-apply').attributes('aria-busy')).toBe('true')
    expect(wrapper.get('#class-filter-input').attributes('disabled')).toBeDefined()
    expect(wrapper.get('.advanced-filter-clear').attributes('disabled')).toBeDefined()
    await wrapper.get('.advanced-filter-apply').trigger('click')
    expect(userApi.listDirectory).toHaveBeenCalledOnce()

    pending.resolve(directoryResult())
    await flushPromises()
    wrapper.unmount()
  })

  it('keeps an invalid year draft, shows an associated alert, and leaves the list request idle', async () => {
    const wrapper = mountPage()
    await flushPromises()
    vi.mocked(userApi.listDirectory).mockClear()

    expect(wrapper.get('#graduation-year-filter-input').attributes('aria-describedby')).toBeUndefined()

    await wrapper.get('#graduation-year-filter-input').setValue('2024.0')
    await wrapper.get('.advanced-filter-apply').trigger('click')
    await flushPromises()

    expect(userApi.listDirectory).not.toHaveBeenCalled()
    expect((wrapper.get('#graduation-year-filter-input').element as HTMLInputElement).value).toBe('2024.0')
    expect(wrapper.get('#graduation-year-error').attributes('role')).toBe('alert')
    expect(wrapper.get('#graduation-year-filter-input').attributes('aria-describedby')).toBe('graduation-year-error')
    expect(wrapper.get('#graduation-year-filter-input').attributes('aria-invalid')).toBe('true')

    await wrapper.get('.advanced-filter-clear').trigger('click')
    await flushPromises()
    expect(userApi.listDirectory).toHaveBeenCalledOnce()
    expect((wrapper.get('#graduation-year-filter-input').element as HTMLInputElement).value).toBe('')
    expect(wrapper.find('#graduation-year-error').exists()).toBe(false)
    expect(wrapper.get('#graduation-year-filter-input').attributes('aria-describedby')).toBeUndefined()
    wrapper.unmount()
  })

  it('clears both drafts, the error, and applied filters with the explicit clear button', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await wrapper.get('#class-filter-input').setValue('软件 2 班')
    await wrapper.get('#graduation-year-filter-input').setValue('2024')
    await wrapper.get('.advanced-filter-apply').trigger('click')
    await flushPromises()
    vi.mocked(userApi.listDirectory).mockClear()

    await wrapper.get('.advanced-filter-clear').trigger('click')
    await flushPromises()

    expect(userApi.listDirectory).toHaveBeenCalledOnce()
    expect(userApi.listDirectory).toHaveBeenCalledWith(expect.objectContaining({
      className: undefined,
      graduationYear: undefined,
    }))
    expect((wrapper.get('#class-filter-input').element as HTMLInputElement).value).toBe('')
    expect((wrapper.get('#graduation-year-filter-input').element as HTMLInputElement).value).toBe('')
    expect(wrapper.find('#graduation-year-error').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('班级：软件 2 班')
    expect(wrapper.text()).not.toContain('毕业年份：2024')
    wrapper.unmount()
  })
})
