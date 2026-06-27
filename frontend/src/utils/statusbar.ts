/**
 * 状态栏高度工具：H5 自定义导航时计算顶部安全区
 */

export function getStatusBarHeight(): number {
  // #ifdef H5
  try {
    return uni.getSystemInfoSync().statusBarHeight || 0
  } catch {
    return 0
  }
  // #endif
  // #ifndef H5
  return uni.getSystemInfoSync().statusBarHeight || 0
  // #endif
}

/** 导航栏高度（含状态栏） */
export function getNavBarHeight(): number {
  return getStatusBarHeight() + 44
}
