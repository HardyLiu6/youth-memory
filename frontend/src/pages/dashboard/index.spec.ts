import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const pageSource = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')
const topnavSource = readFileSync(
  resolve(__dirname, '../../components/ym-topnav/ym-topnav.vue'),
  'utf8',
)

describe('dashboard settings navigation', () => {
  it('routes privacy entry points to the system settings visibility section', () => {
    expect(pageSource).toContain("import { navigateToProfile, navigateToSettings } from '@/utils/navigation'")
    expect(pageSource).toContain("goSettings('visibility')")
    expect(pageSource).toContain('navigateToSettings(section)')
    expect(pageSource).not.toContain("goProfile('privacy')")
  })

  it('loads the current account before mounting protected dashboard content', () => {
    expect(pageSource).toContain("const accessState = ref<DashboardAccessState>('checking')")
    expect(pageSource).toContain("v-if=\"accessState === 'active'\"")
    expect(pageSource).toContain('if (!authStore.account)')
    expect(pageSource).toContain('if (!authStore.isLoggedIn)')
    expect(pageSource).toContain('await authStore.fetchAccount()')
    expect(pageSource).toContain("authStore.account?.accountStatus === 'ACTIVE'")
  })

  it('routes pending and rejected accounts before protected business components mount', () => {
    expect(pageSource).toContain("case 'PENDING':")
    expect(pageSource).toContain("url: '/pages/auth/index?view=pending'")
    expect(pageSource).toContain("case 'REJECTED':")
    expect(pageSource).toContain("url: '/pages/auth/index?view=rejected'")
    expect(pageSource).toContain('<YmTopnav v-if="accessState === \'active\'"')
  })

  it('shows a stable unavailable state after backend account invalidation', () => {
    expect(pageSource).toContain('error instanceof ApiError && error.code === 40301')
    expect(pageSource).toContain("accessState.value = 'unavailable'")
    expect(pageSource).toContain('账号当前不可用，请联系管理员')
  })

  it('does not initialize protected user, map, or media APIs in the dashboard guard', () => {
    expect(pageSource).not.toContain('userApi.')
    expect(pageSource).not.toContain('foodMapApi.')
    expect(pageSource).not.toContain('mediaApi.')
    expect(topnavSource).toContain('!authStore.isActive')
    expect(topnavSource).not.toContain('!authStore.isLoggedIn) return')
  })
})
