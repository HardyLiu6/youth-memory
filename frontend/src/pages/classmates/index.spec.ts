import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const pageSource = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')

describe('classmates page requirements', () => {
  it('renders only API users and distinguishes loading, error, and empty states', () => {
    expect(pageSource).toContain('v-for="u in users"')
    expect(pageSource).toContain('v-else-if="error && users.length === 0"')
    expect(pageSource).toContain('v-if="error && users.length > 0"')
    expect(pageSource).toContain('@tap="onRetry"')
    expect(pageSource).toContain('暂时没有同学加入该筛选范围')
    expect(pageSource).not.toMatch(/FALLBACK_USERS|fallback-1|林同学/)
  })

  it('loads controlled cities and short-lived avatars', () => {
    expect(pageSource).toContain('cls.loadCities()')
    expect(pageSource).toContain('cityOptions')
    expect(pageSource).toContain('cityError')
    expect(pageSource).toContain('@tap="cls.retryCities"')
    expect(pageSource).toContain('cls.cityName(u.currentCityCode)')
    expect(pageSource).toContain(':src="cls.avatarUrl(u.userId)"')
    expect(pageSource).toContain('cls.cleanup()')
    expect(pageSource).not.toContain("{ label: '上海'")
  })

  it('keeps real API filters, pagination, access gate, and profile navigation', () => {
    expect(pageSource).toContain('setCityFilter')
    expect(pageSource).toContain('setStatusFilter')
    expect(pageSource).toContain('cls.loadMore()')
    expect(pageSource).toContain('useActivePageAccess')
    expect(pageSource).toContain("`/pages/profile/public?userId=${encodeURIComponent(u.userId)}`")
  })

  it('exposes accessible explicit class and graduation-year filter controls', () => {
    expect(pageSource).toContain('v-model="classDraft"')
    expect(pageSource).toContain('v-model="graduationYearDraft"')
    expect(pageSource).toContain('@confirm="onApplyAdvancedFilters"')
    expect(pageSource).toContain('<button')
    expect(pageSource).toContain('@click="onApplyAdvancedFilters"')
    expect(pageSource).toContain(':disabled="advancedFiltersDisabled"')
    expect(pageSource).toContain(':aria-busy="advancedFiltersApplying"')
    expect(pageSource).toContain('role="alert"')
    expect(pageSource).toContain(":aria-describedby=\"graduationYearError ? 'graduation-year-error' : undefined\"")
    expect(pageSource).toContain('advancedFilters.advancedFilterLabels.value')
  })

  it('does not expose engineering copy or login email', () => {
    expect(pageSource).not.toMatch(/本地演示|后端接通|mock|fallback/i)
    expect(pageSource).not.toContain('登录邮箱')
  })
})
