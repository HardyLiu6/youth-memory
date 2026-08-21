import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_SETTINGS_DRAFT,
  SETTINGS_SECTIONS,
  SETTINGS_SECTION_KEYS,
  SETTINGS_STORAGE_KEY,
  createSettingsDraft,
  loadSettingsDraft,
  resolveSettingsSection,
  saveSettingsDraft,
  toUpdateMyProfilePayload,
  getSettingsAccountStatus,
  LEGACY_SETTINGS_STORAGE_KEY,
} from './use-settings'
import { APPEARANCE_CHANGE_EVENT } from './appearance-events'
import type { MyProfile } from '@/types'

const profile: MyProfile = {
  nickname: null, realName: '林小满', className: null, major: null, graduationYear: null,
  currentCityCode: null, currentStatus: null, bio: null, avatarAssetId: 'asset-1',
  directoryVisible: true, showRealName: false, showAvatar: true, contacts: [],
  cardStyle: {
    background: 'GRAIN', backgroundAssetId: null, accent: 'DEFAULT', avatarShape: 'CIRCLE',
    showAvatar: true, showRealNameBadge: true, showBio: true, showCity: true,
    showGraduationYear: true, showClassName: true, showCurrentStatus: true,
  },
}

describe('settings local draft state', () => {
  beforeEach(() => {
    uni.removeStorageSync(SETTINGS_STORAGE_KEY)
    uni.removeStorageSync(LEGACY_SETTINGS_STORAGE_KEY)
    vi.restoreAllMocks()
  })
  it('defines the supported system settings sections in route order', () => {
    expect(SETTINGS_SECTION_KEYS).toEqual([
      'overview',
      'visibility',
      'appearance',
      'danger',
    ])
  })

  it('keeps user-facing navigation free of policy-version and recommendation tags', () => {
    expect(SETTINGS_SECTIONS.map((item) => item.key)).not.toContain('consent')
    expect(SETTINGS_SECTIONS.map((item) => item.label)).not.toContain('隐私文案版本')
    expect(SETTINGS_SECTIONS.map((item) => item.key)).toEqual(['overview', 'visibility', 'appearance', 'danger'])
  })

  it('keeps settings navigation copy product-facing rather than release-plan-facing', () => {
    const navigationCopy = JSON.stringify(SETTINGS_SECTIONS)

    expect(navigationCopy).not.toMatch(/\bP[0-9]\b|ACTIVE|directory_visible/)
  })

  it('falls back to overview for unsupported section query values', () => {
    expect(resolveSettingsSection('visibility')).toBe('visibility')
    expect(resolveSettingsSection('consent')).toBe('overview')
    expect(resolveSettingsSection('')).toBe('overview')
    expect(resolveSettingsSection('unknown')).toBe('overview')
  })

  it('creates independent local preference drafts', () => {
    const baseline = createSettingsDraft()
    const current = createSettingsDraft()

    current.theme = 'dark'

    expect(baseline).toEqual(DEFAULT_SETTINGS_DRAFT)
    expect(current).not.toEqual(baseline)
  })

  it('persists only non-sensitive UI settings draft fields locally', () => {
    const draft = createSettingsDraft({
      theme: 'dark',
      directoryVisible: false,
      searchable: false,
      token: 'secret',
    })

    saveSettingsDraft(draft)

    const stored = uni.getStorageSync(SETTINGS_STORAGE_KEY) as Record<string, unknown>
    expect(stored).toEqual({ theme: 'dark', reducedMotion: false })

    expect(loadSettingsDraft()).toMatchObject({
      theme: 'dark',
    })
  })

  it('ignores legacy visibility and sensitive fields while loading', () => {
    uni.setStorageSync(SETTINGS_STORAGE_KEY, {
      theme: 'system', reducedMotion: true, directoryVisible: false,
      searchable: false, contactValue: 'secret', memoryPost: true,
    })
    expect(loadSettingsDraft()).toEqual({ theme: 'system', reducedMotion: true })
  })

  it('migrates only theme and reducedMotion from the v1 draft once', () => {
    uni.setStorageSync(LEGACY_SETTINGS_STORAGE_KEY, {
      theme: 'dark', reducedMotion: true, directoryVisible: false,
      searchable: false, contactValue: 'secret', memoryPost: true,
    })

    expect(loadSettingsDraft()).toEqual({ theme: 'dark', reducedMotion: true })
    expect(uni.getStorageSync(SETTINGS_STORAGE_KEY)).toEqual({ theme: 'dark', reducedMotion: true })
    expect(uni.getStorageSync(LEGACY_SETTINGS_STORAGE_KEY)).toBe('')
  })

  it('notifies the root runtime after saving only non-sensitive appearance preferences', () => {
    const receivedEvents: CustomEvent[] = []
    const receiveAppearanceChange = (event: Event) => receivedEvents.push(event as CustomEvent)
    window.addEventListener(APPEARANCE_CHANGE_EVENT, receiveAppearanceChange)

    saveSettingsDraft({ theme: 'dark', reducedMotion: true })

    window.removeEventListener(APPEARANCE_CHANGE_EVENT, receiveAppearanceChange)
    expect(uni.getStorageSync(SETTINGS_STORAGE_KEY)).toEqual({ theme: 'dark', reducedMotion: true })
    expect(receivedEvents).toHaveLength(1)
    expect(receivedEvents[0]?.detail).toBeNull()
  })

  it('still saves appearance preferences when a browser event target is unavailable', () => {
    vi.stubGlobal('window', undefined)

    expect(() => saveSettingsDraft({ theme: 'system', reducedMotion: false })).not.toThrow()
    expect(uni.getStorageSync(SETTINGS_STORAGE_KEY)).toEqual({ theme: 'system', reducedMotion: false })

    vi.unstubAllGlobals()
  })

  it('constructs the exact complete eleven-field profile PUT payload', () => {
    expect(toUpdateMyProfilePayload(profile, false)).toEqual({
      nickname: null, realName: '林小满', className: null, major: null,
      graduationYear: null, currentCityCode: null, currentStatus: null, bio: null,
      directoryVisible: false, showRealName: false, showAvatar: true,
    })
  })

  it.each([
    ['ACTIVE', { label: '已验证账号', detail: '账号状态：已验证' }],
    ['PENDING', { label: '审核中账号', detail: '账号状态：审核中' }],
    ['REJECTED', { label: '审核未通过', detail: '账号状态：审核未通过' }],
    ['DISABLED', { label: '账号不可用', detail: '账号状态：不可用' }],
    ['DELETED', { label: '账号不可用', detail: '账号状态：不可用' }],
    [undefined, { label: '账号状态待确认', detail: '账号状态待确认' }],
  ] as const)('derives stable account copy from %s', (status, expected) => {
    expect(getSettingsAccountStatus(status)).toEqual(expected)
  })
})
