import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { effectScope, reactive } from 'vue'
import { ApiError } from '@/api'
import type { AccountStatus, CurrentAccount } from '@/types'
import {
  getAccountDestinationUrl,
  guardActivePageAccess,
  resolveAccountDestination,
  runActivePageInitialization,
  useActivePageAccess,
} from './page-access'

function account(accountStatus: AccountStatus): CurrentAccount {
  return {
    userId: 'u1',
    role: 'USER',
    accountStatus,
    rejectionReason: null,
    capabilities: accountStatus === 'ACTIVE' ? ['profile'] : [],
  }
}

function session(status?: AccountStatus) {
  const value = {
    token: 'token' as string | null,
    account: status ? account(status) : null as CurrentAccount | null,
    sessionFailureCode: null as 40100 | 40301 | null,
    fetchAccount: vi.fn(async () => {
      if (!value.account) value.account = account('ACTIVE')
    }),
    logout: vi.fn(() => {
      value.token = null
      value.account = null
      value.sessionFailureCode = null
    }),
  }
  return value
}

function navigation() {
  return {
    reLaunch: vi.fn(),
    showToast: vi.fn(),
  }
}

describe('resolveAccountDestination', () => {
  it.each([
    ['ACTIVE', 'dashboard', '/pages/dashboard/index'],
    ['PENDING', 'pending', '/pages/auth/index?view=pending'],
    ['REJECTED', 'rejected', '/pages/auth/index?view=rejected'],
    ['DISABLED', 'disabled', '/pages/auth/index?view=disabled'],
    ['DELETED', 'disabled', '/pages/auth/index?view=disabled'],
  ] as const)('resolves %s once to %s', (status, destination, url) => {
    expect(resolveAccountDestination(status)).toBe(destination)
    expect(getAccountDestinationUrl(destination)).toBe(url)
  })

  it('returns null for a missing account status', () => {
    expect(resolveAccountDestination(undefined)).toBeNull()
  })
})

describe('guardActivePageAccess', () => {
  it('sends a missing session to login without fetching account data', async () => {
    const store = session()
    store.token = null
    const nav = navigation()

    const allowed = await guardActivePageAccess(store, nav)

    expect(allowed).toBe(false)
    expect(store.fetchAccount).not.toHaveBeenCalled()
    expect(store.logout).toHaveBeenCalledOnce()
    expect(nav.reLaunch).toHaveBeenCalledWith({ url: '/pages/auth/index?view=login' })
  })

  it('fetches a missing account snapshot and allows ACTIVE', async () => {
    const store = session()
    const nav = navigation()

    const allowed = await guardActivePageAccess(store, nav)

    expect(allowed).toBe(true)
    expect(store.fetchAccount).toHaveBeenCalledOnce()
    expect(nav.reLaunch).not.toHaveBeenCalled()
  })

  it('refreshes a cached ACTIVE account before allowing access', async () => {
    const store = session('ACTIVE')
    const nav = navigation()

    const allowed = await guardActivePageAccess(store, nav)

    expect(allowed).toBe(true)
    expect(store.fetchAccount).toHaveBeenCalledOnce()
  })

  it.each(['PENDING', 'REJECTED'] as const)('redirects %s before allowing business loaders', async (status) => {
    const store = session(status)
    const nav = navigation()

    const allowed = await guardActivePageAccess(store, nav)

    expect(allowed).toBe(false)
    expect(nav.reLaunch).toHaveBeenCalledWith({
      url: getAccountDestinationUrl(resolveAccountDestination(status)!),
    })
  })

  it('clears and enters disabled when account refresh returns 40301', async () => {
    const store = session()
    store.fetchAccount.mockRejectedValue(new ApiError(40301, 'disabled', 403))
    const nav = navigation()

    const allowed = await guardActivePageAccess(store, nav)

    expect(allowed).toBe(false)
    expect(store.logout).toHaveBeenCalledOnce()
    expect(nav.reLaunch).toHaveBeenCalledWith({ url: '/pages/auth/index?view=disabled' })
  })

  it('retains the session and stops safely on network failure', async () => {
    const store = session()
    store.fetchAccount.mockRejectedValue(new ApiError('NETWORK_ERROR', 'internal url', 0))
    const nav = navigation()

    const allowed = await guardActivePageAccess(store, nav)

    expect(allowed).toBe(false)
    expect(store.logout).not.toHaveBeenCalled()
    expect(store.token).toBe('token')
    expect(nav.reLaunch).not.toHaveBeenCalled()
    expect(nav.showToast).toHaveBeenCalledWith({
      title: '暂时无法确认账号状态，请稍后重试',
      icon: 'none',
    })
  })
})

describe('useActivePageAccess', () => {
  it('enters error and never runs the loader when account verification has a network failure', async () => {
    const store = reactive(session('ACTIVE'))
    store.fetchAccount.mockRejectedValue(new ApiError('NETWORK_ERROR', 'private', 0))
    const nav = navigation()
    const loader = vi.fn()
    const scope = effectScope()
    const access = scope.run(() => useActivePageAccess(store, nav))!

    const initialized = await access.initialize(loader)

    expect(initialized).toBe(false)
    expect(access.accessState.value).toBe('error')
    expect(loader).not.toHaveBeenCalled()
    expect(nav.reLaunch).not.toHaveBeenCalled()
    scope.stop()
  })

  it('synchronously denies an active page when the current session reports 40301', async () => {
    const store = reactive(session('ACTIVE'))
    const nav = navigation()
    const scope = effectScope()
    const access = scope.run(() => useActivePageAccess(store, nav))!
    await access.initialize(vi.fn())
    expect(access.accessState.value).toBe('active')

    store.sessionFailureCode = 40301
    store.token = null
    store.account = null

    expect(access.accessState.value).toBe('denied')
    expect(nav.reLaunch).toHaveBeenCalledWith({ url: '/pages/auth/index?view=disabled' })
    scope.stop()
  })

  it('stays active when the store ignores an old-token invalidation event', async () => {
    const store = reactive(session('ACTIVE'))
    const nav = navigation()
    const scope = effectScope()
    const access = scope.run(() => useActivePageAccess(store, nav))!
    await access.initialize(vi.fn())

    expect(access.accessState.value).toBe('active')
    expect(store.sessionFailureCode).toBeNull()
    expect(nav.reLaunch).not.toHaveBeenCalled()
    scope.stop()
  })

  it('runs the original loader only after a failed verification is retried successfully', async () => {
    const store = reactive(session('ACTIVE'))
    store.fetchAccount
      .mockRejectedValueOnce(new ApiError('NETWORK_ERROR', 'private', 0))
      .mockResolvedValueOnce(undefined)
    const nav = navigation()
    const loader = vi.fn()
    const scope = effectScope()
    const access = scope.run(() => useActivePageAccess(store, nav))!

    expect(await access.initialize(loader)).toBe(false)
    expect(loader).not.toHaveBeenCalled()
    expect(await access.retry()).toBe(true)
    expect(access.accessState.value).toBe('active')
    expect(loader).toHaveBeenCalledOnce()
    expect(store.fetchAccount).toHaveBeenCalledTimes(2)
    scope.stop()
  })
})

describe('runActivePageInitialization', () => {
  it.each([
    ['classmates', 'PENDING'],
    ['food-map', 'REJECTED'],
  ] as const)('does not call the %s loader for a %s account', async (_page, status) => {
    const store = session(status)
    const nav = navigation()
    const loader = vi.fn()

    const initialized = await runActivePageInitialization(
      () => guardActivePageAccess(store, nav),
      loader,
    )

    expect(initialized).toBe(false)
    expect(loader).not.toHaveBeenCalled()
    expect(nav.reLaunch).toHaveBeenCalledWith({
      url: getAccountDestinationUrl(resolveAccountDestination(status)!),
    })
  })

  it('calls the original loader exactly once after ACTIVE access', async () => {
    const loader = vi.fn().mockResolvedValue(undefined)

    const initialized = await runActivePageInitialization(
      vi.fn().mockResolvedValue(true),
      loader,
    )

    expect(initialized).toBe(true)
    expect(loader).toHaveBeenCalledOnce()
  })
})

describe('protected page templates', () => {
  const protectedPages = [
    '../../pages/classmates/index.vue',
    '../../pages/food-map/index.vue',
    '../../pages/food-map/city.vue',
    '../../pages/food-map/profile.vue',
    '../../pages/profile/index.vue',
    '../../pages/profile/public.vue',
    '../../pages/settings/index.vue',
  ]

  it.each(protectedPages)('%s hides its complete business root until access is active', (relativePath) => {
    const source = readFileSync(resolve(__dirname, relativePath), 'utf8')

    expect(source).toMatch(/<template>\s*<view\s+v-if="accessState === 'active'"/)
    expect(source).toContain('<YmPageAccessState')
    expect(source).toContain(':state="accessState"')
    expect(source).toContain('@retry="retryPageAccess"')
  })
})
