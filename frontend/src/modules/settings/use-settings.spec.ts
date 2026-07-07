import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SETTINGS_DRAFT,
  SETTINGS_AUDIT_LOGS,
  SETTINGS_DEVICES,
  SETTINGS_SECTIONS,
  SETTINGS_SECTION_KEYS,
  SETTINGS_STORAGE_KEY,
  countSettingsDirty,
  createSettingsDraft,
  loadSettingsDraft,
  resolveSettingsSection,
  saveSettingsDraft,
} from './use-settings'

describe('settings local draft state', () => {
  it('defines the supported system settings sections in route order', () => {
    expect(SETTINGS_SECTION_KEYS).toEqual([
      'overview',
      'auth',
      'visibility',
      'memory',
      'notify',
      'appearance',
      'data',
      'danger',
    ])
  })

  it('keeps user-facing navigation free of policy-version and recommendation tags', () => {
    expect(SETTINGS_SECTIONS.map((item) => item.key)).not.toContain('consent')
    expect(SETTINGS_SECTIONS.map((item) => item.label)).not.toContain('隐私文案版本')
    expect(SETTINGS_SECTIONS.find((item) => item.key === 'auth')?.tag).toBeUndefined()
  })

  it('keeps settings navigation copy product-facing rather than release-plan-facing', () => {
    const navigationCopy = JSON.stringify(SETTINGS_SECTIONS)

    expect(navigationCopy).not.toMatch(/\bP[0-9]\b|ACTIVE|directory_visible/)
    expect(SETTINGS_SECTIONS.find((item) => item.key === 'memory')?.tag).toBe('后续')
  })

  it('keeps device-session display data privacy-safe and realistically detectable', () => {
    const deviceCopy = JSON.stringify({
      devices: SETTINGS_DEVICES,
      logs: SETTINGS_AUDIT_LOGS,
    })

    expect(deviceCopy).not.toMatch(/iPhone 15|MacBook Pro|iPad Air|浦东|徐汇/)
    expect(SETTINGS_DEVICES.map((item) => item.name)).toEqual([
      '手机设备 · Safari',
      '桌面设备 · Chrome',
      '平板设备 · Safari',
    ])
    expect(new Set(SETTINGS_DEVICES.map((item) => item.location))).toEqual(new Set(['上海']))
  })

  it('falls back to overview for unsupported section query values', () => {
    expect(resolveSettingsSection('visibility')).toBe('visibility')
    expect(resolveSettingsSection('consent')).toBe('overview')
    expect(resolveSettingsSection('')).toBe('overview')
    expect(resolveSettingsSection('unknown')).toBe('overview')
  })

  it('creates independent default drafts and counts dirty fields', () => {
    const baseline = createSettingsDraft()
    const current = createSettingsDraft()

    current.directoryVisible = !current.directoryVisible
    current.theme = 'dark'

    expect(baseline).toEqual(DEFAULT_SETTINGS_DRAFT)
    expect(countSettingsDirty(current, baseline)).toBe(2)
  })

  it('persists only non-sensitive UI settings draft fields locally', () => {
    const draft = createSettingsDraft({
      notifyMatch: true,
      dnd: 'night',
      theme: 'dark',
    })

    saveSettingsDraft(draft)

    const stored = uni.getStorageSync(SETTINGS_STORAGE_KEY) as Record<string, unknown>
    expect(stored).not.toHaveProperty('email')
    expect(stored).not.toHaveProperty('token')
    expect(stored).not.toHaveProperty('contactValue')

    expect(loadSettingsDraft()).toMatchObject({
      notifyMatch: true,
      dnd: 'night',
      theme: 'dark',
    })
  })
})
