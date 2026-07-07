export const SETTINGS_STORAGE_KEY = 'ym_settings_draft_v1'

export const SETTINGS_SECTION_KEYS = [
  'overview',
  'auth',
  'visibility',
  'memory',
  'notify',
  'appearance',
  'data',
  'danger',
] as const

export type SettingsSectionKey = (typeof SETTINGS_SECTION_KEYS)[number]

export interface SettingsSection {
  key: SettingsSectionKey
  group: 'account' | 'privacy' | 'preference' | 'data'
  label: string
  subtitle: string
  color: 'brown' | 'blue' | 'film' | 'green' | 'gray' | 'warn' | 'danger'
  tag?: string
  icon: string
}

export interface SettingsDraft {
  directoryVisible: boolean
  searchable: boolean
  totp: boolean
  memoryPost: boolean
  memoryScope: 'all' | 'self'
  notifyVisit: boolean
  notifyMatch: boolean
  dnd: 'off' | 'night' | 'custom'
  theme: 'light' | 'dark' | 'system'
  reducedMotion: boolean
  memoryAnonymize: boolean
}

export interface SettingsDevice {
  type: 'mobile' | 'desktop' | 'tablet'
  name: string
  location: string
  time: string
  current: boolean
}

export interface SettingsAuditLog {
  action: string
  target: string
  time: string
  location: string
}

const ICONS = {
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="3.6"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg>',
  userCheck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M16 11l2 2 4-4"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 118 0v4"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
  image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
  file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8a6 6 0 00-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 01-3.4 0"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg>',
  alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><path d="M12 9v4M12 17h.01"/></svg>',
  history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>',
  monitor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
  smartphone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/></svg>',
  tablet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M11 18h2"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/></svg>',
}

export const SETTINGS_HEADER_ICONS = {
  user: ICONS.user,
  userCheck: ICONS.userCheck,
  lock: ICONS.lock,
  eye: ICONS.eye,
  image: ICONS.image,
  file: ICONS.file,
  bell: ICONS.bell,
  moon: ICONS.moon,
  download: ICONS.download,
  alert: ICONS.alert,
  history: ICONS.history,
  monitor: ICONS.monitor,
  shield: ICONS.shield,
  trash: ICONS.trash,
}

export const SETTINGS_DEVICE_ICONS: Record<SettingsDevice['type'], string> = {
  mobile: ICONS.smartphone,
  desktop: ICONS.monitor,
  tablet: ICONS.tablet,
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  { key: 'overview', group: 'account', label: '账号总览', subtitle: '当前状态 · 完成度', color: 'brown', icon: ICONS.userCheck },
  { key: 'auth', group: 'account', label: '登录与安全', subtitle: '密码 · 邮箱 · 设备', color: 'brown', icon: ICONS.lock },
  { key: 'visibility', group: 'privacy', label: '可见性总览', subtitle: '同学录 · 地图 · 联系方式', color: 'blue', icon: ICONS.eye },
  { key: 'memory', group: 'privacy', label: '回忆墙展示', subtitle: '默认隐藏 · 后续开放', color: 'film', tag: '后续', icon: ICONS.image },
  { key: 'notify', group: 'preference', label: '通知与提醒', subtitle: '站内 · 邮件', color: 'gray', icon: ICONS.bell },
  { key: 'appearance', group: 'preference', label: '外观与语言', subtitle: '主题 · 时区', color: 'gray', icon: ICONS.moon },
  { key: 'data', group: 'data', label: '我的数据', subtitle: '导出 · 删除请求', color: 'warn', icon: ICONS.download },
  { key: 'danger', group: 'account', label: '危险操作', subtitle: '退出 · 申请删除', color: 'danger', tag: '谨慎', icon: ICONS.alert },
]

export const DEFAULT_SETTINGS_DRAFT: SettingsDraft = {
  directoryVisible: true,
  searchable: true,
  totp: false,
  memoryPost: true,
  memoryScope: 'all',
  notifyVisit: true,
  notifyMatch: false,
  dnd: 'off',
  theme: 'light',
  reducedMotion: false,
  memoryAnonymize: true,
}

export const SETTINGS_DEVICES: SettingsDevice[] = [
  { type: 'mobile', name: '手机设备 · Safari', location: '上海', time: '当前会话', current: true },
  { type: 'desktop', name: '桌面设备 · Chrome', location: '上海', time: '2 小时前登录', current: false },
  { type: 'tablet', name: '平板设备 · Safari', location: '上海', time: '3 天前登录', current: false },
]

export const SETTINGS_AUDIT_LOGS: SettingsAuditLog[] = [
  { action: '查看联系方式明文', target: '陈同学的微信', time: '今天 14:23', location: '上海' },
  { action: '开启同学录展示', target: '资料展示', time: '昨天 22:10', location: '上海' },
  { action: '修改头像', target: '个人名片', time: '3 天前', location: '上海' },
  { action: '退出其他设备', target: '平板设备', time: '5 天前', location: '上海' },
]

export function resolveSettingsSection(value?: unknown): SettingsSectionKey {
  return typeof value === 'string' && SETTINGS_SECTION_KEYS.includes(value as SettingsSectionKey)
    ? (value as SettingsSectionKey)
    : 'overview'
}

export function createSettingsDraft(overrides: Partial<SettingsDraft> = {}): SettingsDraft {
  return {
    ...DEFAULT_SETTINGS_DRAFT,
    ...pickSettingsDraft(overrides),
  }
}

export function loadSettingsDraft(): SettingsDraft {
  try {
    const stored = uni.getStorageSync(SETTINGS_STORAGE_KEY)
    if (!stored || typeof stored !== 'object') return createSettingsDraft()
    return createSettingsDraft(stored as Partial<SettingsDraft>)
  } catch {
    return createSettingsDraft()
  }
}

export function saveSettingsDraft(draft: SettingsDraft): void {
  uni.setStorageSync(SETTINGS_STORAGE_KEY, pickSettingsDraft(draft))
}

export function countSettingsDirty(current: SettingsDraft, baseline: SettingsDraft): number {
  return (Object.keys(DEFAULT_SETTINGS_DRAFT) as Array<keyof SettingsDraft>).filter((key) =>
    JSON.stringify(current[key]) !== JSON.stringify(baseline[key]),
  ).length
}

function pickSettingsDraft(input: Partial<SettingsDraft>): SettingsDraft {
  return {
    directoryVisible: typeof input.directoryVisible === 'boolean' ? input.directoryVisible : DEFAULT_SETTINGS_DRAFT.directoryVisible,
    searchable: typeof input.searchable === 'boolean' ? input.searchable : DEFAULT_SETTINGS_DRAFT.searchable,
    totp: typeof input.totp === 'boolean' ? input.totp : DEFAULT_SETTINGS_DRAFT.totp,
    memoryPost: typeof input.memoryPost === 'boolean' ? input.memoryPost : DEFAULT_SETTINGS_DRAFT.memoryPost,
    memoryScope: input.memoryScope === 'self' ? 'self' : DEFAULT_SETTINGS_DRAFT.memoryScope,
    notifyVisit: typeof input.notifyVisit === 'boolean' ? input.notifyVisit : DEFAULT_SETTINGS_DRAFT.notifyVisit,
    notifyMatch: typeof input.notifyMatch === 'boolean' ? input.notifyMatch : DEFAULT_SETTINGS_DRAFT.notifyMatch,
    dnd: input.dnd === 'night' || input.dnd === 'custom' ? input.dnd : DEFAULT_SETTINGS_DRAFT.dnd,
    theme: input.theme === 'dark' || input.theme === 'system' ? input.theme : DEFAULT_SETTINGS_DRAFT.theme,
    reducedMotion: typeof input.reducedMotion === 'boolean' ? input.reducedMotion : DEFAULT_SETTINGS_DRAFT.reducedMotion,
    memoryAnonymize: typeof input.memoryAnonymize === 'boolean' ? input.memoryAnonymize : DEFAULT_SETTINGS_DRAFT.memoryAnonymize,
  }
}
