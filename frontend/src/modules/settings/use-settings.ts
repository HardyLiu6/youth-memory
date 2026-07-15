import type { AccountStatus, MyProfile, UpdateMyProfilePayload } from '@/types'

export const SETTINGS_STORAGE_KEY = 'ym_settings_draft_v2'
export const LEGACY_SETTINGS_STORAGE_KEY = 'ym_settings_draft_v1'

export const SETTINGS_SECTION_KEYS = ['overview', 'visibility', 'appearance', 'danger'] as const
export type SettingsSectionKey = (typeof SETTINGS_SECTION_KEYS)[number]

export interface SettingsSection {
  key: SettingsSectionKey
  group: 'account' | 'privacy' | 'preference'
  label: string
  subtitle: string
  color: 'brown' | 'blue' | 'gray' | 'danger'
  icon: string
}

export interface SettingsDraft {
  theme: 'light' | 'dark' | 'system'
  reducedMotion: boolean
}

export interface SettingsThemePresentation {
  dataTheme: SettingsDraft['theme']
  classes: string[]
}

const icon = (path: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${path}</svg>`
export const SETTINGS_HEADER_ICONS = {
  user: icon('<circle cx="12" cy="8" r="3.6"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>'),
  eye: icon('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8z"/><circle cx="12" cy="12" r="3"/>'),
  moon: icon('<path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/>'),
  alert: icon('<path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><path d="M12 9v4M12 17h.01"/>'),
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  { key: 'overview', group: 'account', label: '账号概览', subtitle: '账号状态 · 个人资料', color: 'brown', icon: SETTINGS_HEADER_ICONS.user },
  { key: 'visibility', group: 'privacy', label: '同学录展示', subtitle: '控制资料是否出现在同学录', color: 'blue', icon: SETTINGS_HEADER_ICONS.eye },
  { key: 'appearance', group: 'preference', label: '外观偏好', subtitle: '主题 · 减少动效', color: 'gray', icon: SETTINGS_HEADER_ICONS.moon },
  { key: 'danger', group: 'account', label: '账号操作', subtitle: '退出 · 申请删除', color: 'danger', icon: SETTINGS_HEADER_ICONS.alert },
]

export const DEFAULT_SETTINGS_DRAFT: SettingsDraft = { theme: 'light', reducedMotion: false }

export interface SettingsAccountStatusCopy {
  label: string
  detail: string
}

export function getSettingsAccountStatus(status?: AccountStatus): SettingsAccountStatusCopy {
  switch (status) {
    case 'ACTIVE': return { label: '已验证账号', detail: '账号状态：已验证' }
    case 'PENDING': return { label: '审核中账号', detail: '账号状态：审核中' }
    case 'REJECTED': return { label: '审核未通过', detail: '账号状态：审核未通过' }
    case 'DISABLED':
    case 'DELETED': return { label: '账号不可用', detail: '账号状态：不可用' }
    default: return { label: '账号状态待确认', detail: '账号状态待确认' }
  }
}

export function resolveSettingsSection(value?: unknown): SettingsSectionKey {
  return typeof value === 'string' && SETTINGS_SECTION_KEYS.includes(value as SettingsSectionKey)
    ? value as SettingsSectionKey
    : 'overview'
}

export function createSettingsDraft(overrides: Record<string, unknown> = {}): SettingsDraft {
  return {
    theme: overrides.theme === 'dark' || overrides.theme === 'system' ? overrides.theme : 'light',
    reducedMotion: typeof overrides.reducedMotion === 'boolean' ? overrides.reducedMotion : false,
  }
}

export function getSettingsThemePresentation(theme: SettingsDraft['theme']): SettingsThemePresentation {
  return {
    dataTheme: theme,
    classes: theme === 'light' ? [] : [`theme-${theme}`],
  }
}

export function loadSettingsDraft(): SettingsDraft {
  try {
    const stored = uni.getStorageSync(SETTINGS_STORAGE_KEY)
    if (stored && typeof stored === 'object') return createSettingsDraft(stored as Record<string, unknown>)

    const legacy = uni.getStorageSync(LEGACY_SETTINGS_STORAGE_KEY)
    if (legacy && typeof legacy === 'object') {
      const migrated = createSettingsDraft(legacy as Record<string, unknown>)
      saveSettingsDraft(migrated)
      uni.removeStorageSync(LEGACY_SETTINGS_STORAGE_KEY)
      return migrated
    }
    return createSettingsDraft()
  } catch { return createSettingsDraft() }
}

export function saveSettingsDraft(draft: SettingsDraft): void {
  uni.setStorageSync(SETTINGS_STORAGE_KEY, { theme: draft.theme, reducedMotion: draft.reducedMotion })
}

export function toUpdateMyProfilePayload(profile: MyProfile, directoryVisible: boolean): UpdateMyProfilePayload {
  return {
    nickname: profile.nickname,
    realName: profile.realName,
    className: profile.className,
    major: profile.major,
    graduationYear: profile.graduationYear,
    currentCityCode: profile.currentCityCode,
    currentStatus: profile.currentStatus,
    bio: profile.bio,
    directoryVisible,
    showRealName: profile.showRealName,
    showAvatar: profile.showAvatar,
  }
}
