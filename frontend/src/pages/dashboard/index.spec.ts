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
    expect(pageSource).toMatch(/<YmTopnav\s+v-if="accessState === 'active'"/)
    expect(pageSource).toContain("v-else-if=\"accessState === 'active'\"")
    expect(pageSource).toContain('initializeDashboardAccess(authStore')
  })

  it('does not initialize protected user, map, or media APIs in the dashboard guard', () => {
    expect(pageSource).not.toContain('userApi.')
    expect(pageSource).not.toContain('foodMapApi.')
    expect(pageSource).not.toContain('mediaApi.')
  })

  it('renders the v2 dashboard from the real orchestration without production fallback snapshots', () => {
    expect(pageSource).toContain('useDashboard()')
    expect(pageSource).toContain('{{ dashboard.displayName.value }}，欢迎回来')
    expect(pageSource).toContain("dashboard.profileCityName.value || '未设置城市'")
    expect(pageSource).toContain("dashboard.mapCityName.value || '城市待同步'")
    expect(pageSource).not.toContain('activeCityCode')
    expect(pageSource).toContain('同城可约饭同学')
    expect(pageSource).toContain('最近动态')
    expect(pageSource).toContain("@click=\"go('/pages/food-map/index')\"")
    expect(pageSource).toContain("@click=\"go('/pages/classmates/index')\"")
    expect(pageSource).toContain("@click=\"goProfile('info')\"")
    expect(pageSource).toContain("@click=\"goSettings('visibility')\"")
    expect(pageSource).not.toContain('示意数据（待接入后端）')
    expect(pageSource).not.toContain("city: '上海'")
    expect(pageSource).not.toContain('const nearby = ref([')
    expect(pageSource).not.toContain('const nearbyCount = ref(')
    expect(pageSource).not.toContain('const privacyItems = ref([')
    expect(pageSource).not.toContain('const recent = ref([')
    expect(pageSource).not.toContain('cityCode=310100&cityName=上海')
  })

  it('does not disguise city or privacy dependency failures as an unset or disabled state', () => {
    expect(pageSource).toContain('dashboard.citiesLoading.value')
    expect(pageSource).toContain('dashboard.citiesError.value')
    expect(pageSource).toContain('dashboard.retryCities')
    expect(pageSource).toContain('dashboard.optionsLoading.value')
    expect(pageSource).toContain('dashboard.optionsError.value')
    expect(pageSource).toContain('dashboard.retryOptions')
    expect(pageSource).toContain('dashboard.mapLoading.value')
    expect(pageSource).toContain('dashboard.mapError.value')
    expect(pageSource).toContain('地图展示状态暂时不可用')
    expect(pageSource).toContain('retryMapVisibilityDependency')
    expect(pageSource).toContain("dashboard.mapVisibilityState.value === 'error'")
  })

  it('exposes all six map states and protects visibility mutations with confirmations', () => {
    for (const label of ['加载中', '展示中', '已关闭', '无法展示', '已被隐藏', '加载失败']) {
      expect(pageSource).toContain(label)
    }
    expect(pageSource).toContain('role="switch"')
    expect(pageSource).toContain(':aria-checked=')
    expect(pageSource).toContain(':aria-disabled="mapSwitchDisabled"')
    expect(pageSource).toContain(':tabindex="mapSwitchDisabled ? -1 : 0"')
    expect(pageSource).toContain(':aria-label="mapSwitchAriaLabel"')
    expect(pageSource).toContain(':aria-checked="mapSwitchChecked"')
    expect(pageSource).toContain("state === 'error' || state === 'admin-hidden'")
    expect(pageSource).toContain("state === 'loading'")
    expect(pageSource).toContain('dashboard.optionsLoading.value')
    expect(pageSource).toContain('!dashboard.mapLoading.value')
    expect(pageSource).toContain('if (mapSwitchChecked.value && !dashboard.mapLoading.value) confirmCloseMap()')
    expect(pageSource).toContain("title: '开启地图展示'")
    expect(pageSource).toContain("title: '关闭地图展示'")
    expect(pageSource).toContain("title: '暂时无法展示'")
    expect(pageSource).toContain("goProfile('foodmap')")
    expect(pageSource).toContain("state === 'admin-hidden'")
    expect(pageSource).toContain('dashboard.visibilitySaving.value')
    expect(pageSource).toMatch(/function onToggleMap\(\) \{\s*if \(shouldIgnoreMapToggle\(mapSwitchDisabled\.value\)\) return/)
  })

  it('keeps keyboard focus visible and all dashboard button targets at least 44px', () => {
    expect(pageSource).toContain('.switch:focus-visible')
    expect(pageSource).toContain('.btn-q:focus-visible')
    expect(pageSource).toContain('.qk-item:focus-visible')
    expect(pageSource).toContain('.nb-card:focus-visible')
    expect(pageSource).toContain('.text-action:focus-visible')
    expect(pageSource).toMatch(/\.switch\s*\{[^}]*min-height:\s*44px/s)
    expect(pageSource).toMatch(/\.btn-q\s*\{[^}]*min-height:\s*44px/s)
    expect(pageSource).toMatch(/\.text-action\s*\{[^}]*min-height:\s*44px/s)
  })

  it('keeps the map switch track pill-shaped and lets primary cards size to content', () => {
    expect(pageSource).toContain('<view class="switch-track" aria-hidden="true" />')
    expect(pageSource).not.toMatch(/\.switch::after\s*\{/)
    expect(pageSource).toMatch(/\.switch-track\s*\{[^}]*width:\s*46px;[^}]*height:\s*24px;[^}]*border-radius:\s*999px;/s)
    expect(pageSource).toMatch(/\.switch-track::after\s*\{[^}]*width:\s*20px;[^}]*height:\s*20px;[^}]*border-radius:\s*50%;/s)
    expect(pageSource).toMatch(/\.switch\.on\s+\.switch-track::after\s*\{[^}]*translateX\(22px\)/s)
    expect(pageSource).toMatch(/\.primary-grid\s*\{[^}]*align-items:\s*start;/s)
    expect(pageSource).toMatch(/\.section-state\.empty\s*\{[^}]*min-height:\s*160px;/s)
  })

  it('uses one same-city member card per row at 375px', () => {
    expect(pageSource).toMatch(/@media \(max-width: 480px\)[\s\S]*?\.nb-list\s*\{\s*grid-template-columns:\s*1fr;/)
  })

  it('gives every dashboard button H5 roles, focus order, and Enter/Space activation', () => {
    const buttonTags = [...pageSource.matchAll(/<button\b[\s\S]*?>/g)].map(match => match[0])
    expect(buttonTags.length).toBeGreaterThan(10)
    for (const tag of buttonTags) {
      expect(tag).toContain('role=')
      expect(tag).toMatch(/(?:tabindex="0"|:tabindex="mapSwitchDisabled \? -1 : 0")/)
      expect(tag).toMatch(/@keydown\.enter(?:\.prevent)?=/)
      expect(tag).toMatch(/@keydown\.space(?:\.prevent)?=/)
    }
  })
})
