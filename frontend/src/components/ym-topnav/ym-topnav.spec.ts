import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ApiError } from '@/api'
import type { AccountStatus, MyProfile } from '@/types'
import { getTopnavStatusLabel, loadTopnavProfile } from './runtime'

const componentSource = readFileSync(resolve(__dirname, 'ym-topnav.vue'), 'utf8')

function createOptions(error: unknown) {
  return {
    isLoggedIn: true,
    isActive: true,
    logout: vi.fn(),
    loadProfile: vi.fn<() => Promise<MyProfile>>().mockRejectedValue(error),
    setProfile: vi.fn(),
    reLaunch: vi.fn(),
  }
}

describe('loadTopnavProfile', () => {
  it('invalidates a cached ACTIVE session and enters disabled state on 40301', async () => {
    const options = createOptions(new ApiError(40301, 'account disabled', 403))

    const result = await loadTopnavProfile(options)

    expect(result).toBe('invalidated')
    expect(options.loadProfile).toHaveBeenCalledOnce()
    expect(options.logout).toHaveBeenCalledOnce()
    expect(options.reLaunch).toHaveBeenCalledWith({
      url: '/pages/auth/index?view=disabled',
    })
  })

  it('clears an unauthenticated session and enters login on 40100', async () => {
    const options = createOptions(new ApiError(40100, 'expired token', 401))

    const result = await loadTopnavProfile(options)

    expect(result).toBe('invalidated')
    expect(options.logout).toHaveBeenCalledOnce()
    expect(options.reLaunch).toHaveBeenCalledWith({
      url: '/pages/auth/index?view=login',
    })
  })

  it('keeps the session for recoverable network errors', async () => {
    const options = createOptions(new ApiError('NETWORK_ERROR', 'offline', 0))

    const result = await loadTopnavProfile(options)

    expect(result).toBe('retryable')
    expect(options.logout).not.toHaveBeenCalled()
    expect(options.reLaunch).not.toHaveBeenCalled()
  })
})

describe('getTopnavStatusLabel', () => {
  it.each([
    ['ACTIVE', '已验证'],
    ['PENDING', '待审核'],
    ['REJECTED', '审核未通过'],
    ['DISABLED', '账号不可用'],
    ['DELETED', '账号不可用'],
  ] as const)('maps %s to stable Chinese copy', (status, expected) => {
    expect(getTopnavStatusLabel(status as AccountStatus)).toBe(expected)
  })

  it('does not render a status when the account is unavailable', () => {
    expect(getTopnavStatusLabel(undefined)).toBe('')
  })
})

describe('profile request scope', () => {
  it('documents that profile reuse is limited to the current component instance', () => {
    expect(componentSource).toContain('// 当前组件实例内避免重复请求')
    expect(componentSource).not.toContain('页面切换期间复用')
  })

  it('accepts a dashboard-loaded profile without changing navigation customization', () => {
    expect(componentSource).toContain('loadedProfile?: MyProfile | null')
    expect(componentSource).toContain('props.loadedProfile !== undefined')
    expect(componentSource).toContain('placeholder="搜索功能、页面..."')
    expect(componentSource).toContain('class="nav-pill"')
    expect(componentSource).not.toContain('nav-badge')
    expect(componentSource).not.toContain('active-underline')
  })

  it('keeps search scoped to known functions and pages instead of member or city APIs', () => {
    expect(componentSource).toContain('const featureSearchItems = [')
    expect(componentSource).toContain("keywords: ['同学录', '同学列表', '通讯录', '名册']")
    expect(componentSource).not.toContain('userApi.list')
    expect(componentSource).not.toContain('foodMapApi.')
  })

  it('keeps notification, avatar menu, administrator entry, and keyboard focus affordances', () => {
    expect(componentSource).toContain('aria-label="查看通知"')
    expect(componentSource).toContain(':aria-expanded="dropdownOpen"')
    expect(componentSource).toContain('v-if="authStore.isAdmin"')
    expect(componentSource).toContain('管理后台')
    expect(componentSource).toContain('.nav-link:focus-visible')
    expect(componentSource).toContain('.avatar:focus-visible')
    expect(componentSource).toContain('.dd-item:focus-visible')
    expect(componentSource).toContain("import { activateButtonOnKeyboard } from '@/utils/keyboard-activation'")
    const menuItems = [...componentSource.matchAll(/<button\b[^>]*role="menuitem"[^>]*>/g)]
    expect(menuItems).toHaveLength(5)
    for (const [tag] of menuItems) {
      expect(tag).toMatch(/@keydown\.enter(?:\.prevent)?=/)
      expect(tag).toMatch(/@keydown\.space(?:\.prevent)?=/)
    }
  })
})
