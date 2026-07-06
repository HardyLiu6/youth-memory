const PROFILE_RETURN_KEY = 'ym_profile_return_url'
const PROFILE_PENDING_TAB_KEY = 'ym_profile_pending_tab'

const tabPaths = new Set([
  '/pages/food-map/index',
  '/pages/classmates/index',
  '/pages/profile/index',
])

export function getCurrentPageUrl(): string {
  const pages = getCurrentPages()
  const current = pages[pages.length - 1] as { route?: string; options?: Record<string, string | number | undefined> } | undefined
  if (!current?.route) return ''
  const path = normalizePath(current.route)
  const query = current.options
    ? Object.entries(current.options)
        .filter(([, value]) => value !== undefined && value !== '')
        .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
        .join('&')
    : ''
  return query ? `${path}?${query}` : path
}

export function rememberProfileEntry(tab?: string): void {
  const current = getCurrentPageUrl()
  if (current && !current.startsWith('/pages/profile/index')) {
    uni.setStorageSync(PROFILE_RETURN_KEY, current)
  }
  if (tab) {
    uni.setStorageSync(PROFILE_PENDING_TAB_KEY, tab)
  }
}

export function consumeProfileEntryTab(): string {
  const tab = uni.getStorageSync(PROFILE_PENDING_TAB_KEY)
  uni.removeStorageSync(PROFILE_PENDING_TAB_KEY)
  return typeof tab === 'string' ? tab : ''
}

export function navigateToProfile(tab?: string): void {
  rememberProfileEntry(tab)
  uni.switchTab({
    url: '/pages/profile/index',
    fail: () => uni.reLaunch({ url: '/pages/profile/index' }),
  })
}

export function navigateBackOrReturnToProfileEntry(fallback = '/pages/dashboard/index'): void {
  const pages = getCurrentPages()
  if (pages.length > 1) {
    uni.navigateBack()
    return
  }

  const saved = uni.getStorageSync(PROFILE_RETURN_KEY)
  uni.removeStorageSync(PROFILE_RETURN_KEY)
  navigateToAppUrl(typeof saved === 'string' && saved ? saved : fallback)
}

export function navigateBackOrFallback(fallback: string): void {
  const pages = getCurrentPages()
  if (pages.length > 1) {
    uni.navigateBack()
    return
  }
  navigateToAppUrl(fallback)
}

export function navigateToAppUrl(url: string): void {
  const cleanPath = normalizePath(url.split('?')[0])
  if (tabPaths.has(cleanPath)) {
    uni.switchTab({
      url: cleanPath,
      fail: () => uni.reLaunch({ url: cleanPath }),
    })
    return
  }
  uni.reLaunch({ url })
}

function normalizePath(path: string): string {
  return path.startsWith('/') ? path : `/${path}`
}
