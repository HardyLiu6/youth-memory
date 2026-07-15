import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const pageSource = readFileSync(resolve(__dirname, 'public.vue'), 'utf8')
const pagesJson = readFileSync(resolve(__dirname, '../../pages.json'), 'utf8')

describe('public profile page implementation', () => {
  it('registers a guarded public profile route and loads the real route user', () => {
    expect(pagesJson).toContain('"path": "pages/profile/public"')
    expect(pageSource).toContain('useActivePageAccess')
    expect(pageSource).toContain('publicProfile.load(userId)')
    expect(pageSource).toContain('decodeURIComponent')
  })

  it('supports loading, retryable error, and null-safe content without fallback profile', () => {
    expect(pageSource).toContain('v-if="loading"')
    expect(pageSource).toContain('v-else-if="error"')
    expect(pageSource).toContain('@tap="retryProfile"')
    expect(pageSource).toContain('v-else-if="profile"')
    expect(pageSource).not.toMatch(/fallback-1|林同学|林小满/)
  })

  it('uses private avatar resolution and audited reveal state', () => {
    expect(pageSource).toContain(':src="avatarUrl"')
    expect(pageSource).toContain('publicProfile.reveal(contactType)')
    expect(pageSource).toContain('publicProfile.revealedValue(contact.type)')
    expect(pageSource).toContain('publicProfile.revealRemaining(contact.type)')
    expect(pageSource).toContain('publicProfile.revealError(contact.type)')
    expect(pageSource).toContain('publicProfile.revealLoading(contact.type)')
    expect(pageSource).not.toMatch(/maskedValue\s*\.\s*replace|已授权联系方式/)
  })

  it('renders only DirectoryUser fields and no invented map or archive statistics', () => {
    expect(pageSource).toContain('value.nickname')
    expect(pageSource).toContain('profile.realName')
    expect(pageSource).toContain('profile.className')
    expect(pageSource).toContain('value.major')
    expect(pageSource).toContain('profile.graduationYear')
    expect(pageSource).toContain('profile.currentCityCode')
    expect(pageSource).toContain('cityName')
    expect(pageSource).toContain('@tap="publicProfile.retryCities"')
    expect(pageSource).toContain('profile.value?.currentStatus')
    expect(pageSource).toContain('profile.bio')
    expect(pageSource).toContain('profile.contacts')
    expect(pageSource).not.toMatch(/archiveNo|viewCount|foodMap|完整度|档案编号|被查看/)
  })
})
