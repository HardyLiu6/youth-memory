import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api'
import type { AccountStatus, CurrentAccount } from '@/types'
import {
  getAccountDestinationUrl,
  guardActivePageAccess,
  resolveAccountDestination,
  runActivePageInitialization,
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
    fetchAccount: vi.fn(async () => {
      value.account = account('ACTIVE')
    }),
    logout: vi.fn(() => {
      value.token = null
      value.account = null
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
