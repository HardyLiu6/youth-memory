import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ApiError } from '@/api'
import type { AccountStatus, CurrentAccount } from '@/types'
import {
  getDashboardDisplayName,
  initializeDashboardAccess,
} from './runtime'

const pageSource = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')

function account(accountStatus: AccountStatus): CurrentAccount {
  return {
    userId: 'u1',
    role: 'USER',
    accountStatus,
    rejectionReason: null,
    capabilities: accountStatus === 'ACTIVE' ? ['profile'] : [],
  }
}

function createSession(status?: AccountStatus) {
  const session = {
    token: 'persisted-token' as string | null,
    isLoggedIn: true,
    account: status ? account(status) : null as CurrentAccount | null,
    fetchAccount: vi.fn(async () => {
      session.account = account('ACTIVE')
    }),
    logout: vi.fn(() => {
      session.token = null
      session.isLoggedIn = false
      session.account = null
    }),
  }
  return session
}

describe('dashboard access runtime', () => {
  it('fetches a missing account once and allows only ACTIVE into protected content', async () => {
    const session = createSession()
    const reLaunch = vi.fn()

    const state = await initializeDashboardAccess(session, { reLaunch })

    expect(state).toBe('active')
    expect(session.fetchAccount).toHaveBeenCalledOnce()
    expect(reLaunch).not.toHaveBeenCalled()
  })

  it.each([
    ['PENDING', '/pages/auth/index?view=pending'],
    ['REJECTED', '/pages/auth/index?view=rejected'],
  ] as const)('redirects %s before protected content becomes active', async (status, url) => {
    const session = createSession(status)
    const reLaunch = vi.fn()

    const state = await initializeDashboardAccess(session, { reLaunch })

    expect(state).toBe('checking')
    expect(session.fetchAccount).not.toHaveBeenCalled()
    expect(reLaunch).toHaveBeenCalledWith({ url })
  })

  it('clears and returns a stable unavailable state on 40301', async () => {
    const session = createSession()
    session.fetchAccount.mockRejectedValue(new ApiError(40301, 'disabled', 403))

    const state = await initializeDashboardAccess(session, { reLaunch: vi.fn() })

    expect(state).toBe('unavailable')
    expect(session.logout).toHaveBeenCalledOnce()
    expect(session.token).toBeNull()
  })

  it('keeps the session and exposes a retry state on network failure', async () => {
    const session = createSession()
    session.fetchAccount.mockRejectedValue(new ApiError('NETWORK_ERROR', 'offline', 0))

    const state = await initializeDashboardAccess(session, { reLaunch: vi.fn() })

    expect(state).toBe('error')
    expect(session.logout).not.toHaveBeenCalled()
    expect(session.token).toBe('persisted-token')
  })

  it('clears a missing session and enters login without fetching account data', async () => {
    const session = createSession()
    session.token = null
    session.isLoggedIn = false
    const reLaunch = vi.fn()

    const state = await initializeDashboardAccess(session, { reLaunch })

    expect(state).toBe('unauthenticated')
    expect(session.fetchAccount).not.toHaveBeenCalled()
    expect(session.logout).toHaveBeenCalledOnce()
    expect(reLaunch).toHaveBeenCalledWith({ url: '/pages/auth/index?view=login' })
  })

  it('uses a neutral greeting until a real display name API is available', () => {
    expect(getDashboardDisplayName()).toBe('同学')
  })
})

describe('dashboard page integration', () => {
  it('routes privacy entry points to the system settings visibility section', () => {
    expect(pageSource).toContain("import { navigateToProfile, navigateToSettings } from '@/utils/navigation'")
    expect(pageSource).toContain("goSettings('visibility')")
    expect(pageSource).toContain('navigateToSettings(section)')
    expect(pageSource).not.toContain("goProfile('privacy')")
  })

  it('only mounts protected navigation and content after the runtime guard returns active', () => {
    expect(pageSource).toContain('<YmTopnav v-if="accessState === \'active\'"')
    expect(pageSource).toContain("v-else-if=\"accessState === 'active'\"")
    expect(pageSource).toContain('initializeDashboardAccess(authStore')
  })

  it('does not initialize protected user, map, or media APIs in the dashboard guard', () => {
    expect(pageSource).not.toContain('userApi.')
    expect(pageSource).not.toContain('foodMapApi.')
    expect(pageSource).not.toContain('mediaApi.')
  })

  it('does not present fixed business snapshots or integration notes as production dashboard state', () => {
    expect(pageSource).toContain('看看哪座城市有愿意联系的同学，下一顿饭也许就从这里开始。')
    expect(pageSource).toContain("@tap=\"go('/pages/food-map/index')\"")
    expect(pageSource).toContain("@tap=\"go('/pages/classmates/index')\"")
    expect(pageSource).toContain("@tap=\"goProfile('info')\"")
    expect(pageSource).toContain("@tap=\"goSettings('visibility')\"")
    expect(pageSource).not.toContain('示意数据（待接入后端）')
    expect(pageSource).not.toContain("city: '上海'")
    expect(pageSource).not.toContain('const nearby = ref([')
    expect(pageSource).not.toContain('const nearbyCount = ref(')
    expect(pageSource).not.toContain('const privacyItems = ref([')
    expect(pageSource).not.toContain('const recent = ref([')
    expect(pageSource).not.toContain('cityCode=310100&cityName=上海')
  })
})
