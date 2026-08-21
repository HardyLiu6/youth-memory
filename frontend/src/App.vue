<script setup lang="ts">
import { onLaunch, onShow, onHide } from "@dcloudio/uni-app";
import { onMounted, onUnmounted } from 'vue'
import { installAppearanceRuntime } from './modules/settings/appearance-runtime'
import { createAppearanceLifecycle } from './modules/settings/appearance-lifecycle'

onLaunch(() => {
  // 不输出敏感信息到控制台（安全准则 §3）
});
onShow(() => {
  // #ifdef H5
  appearanceLifecycle.onShow()
  // #endif
});
onHide(() => {});

// #ifdef H5
const DESKTOP_BREAKPOINT = 900
const TAB_BAR_HEIGHT = '50px'
const appearanceLifecycle = createAppearanceLifecycle({
  install: installAppearanceRuntime,
  hasDom: () => typeof window !== 'undefined' && typeof document !== 'undefined',
})

function syncTabBarViewport(isDesktop: boolean) {
  const root = document.documentElement
  root.style.setProperty('--tab-bar-height', isDesktop ? '0px' : TAB_BAR_HEIGHT)
  root.style.setProperty(
    '--window-bottom',
    isDesktop ? '0px' : `calc(${TAB_BAR_HEIGHT} + env(safe-area-inset-bottom))`,
  )
}

function updateTabBarVisibility() {
  const isDesktop = window.innerWidth >= DESKTOP_BREAKPOINT
  const tabOp = isDesktop ? 'hideTabBar' : 'showTabBar'
  syncTabBarViewport(isDesktop)
  try {
    uni[tabOp]({
      animation: false,
      complete: () => syncTabBarViewport(isDesktop),
      fail: () => {
        // 非 TabBar 页面或 H5 直接访问时可能失败，忽略
      },
    })
  } catch {
    // 某些版本 uni.hideTabBar 为同步抛错，兜底
  }
  requestAnimationFrame(() => syncTabBarViewport(isDesktop))
}

onMounted(() => {
  // 等 tabBar 渲染完成后再判断，避免隐藏不生效
  setTimeout(updateTabBarVisibility, 0)
  window.addEventListener('resize', updateTabBarVisibility)
})

onUnmounted(() => {
  appearanceLifecycle.onUnmounted()
  window.removeEventListener('resize', updateTabBarVisibility)
})
// #endif
</script>
<style lang="scss">
@use './styles/theme.scss';
@use './styles/global.scss';
@use './styles/animations.scss';

/* H5 桌面端隐藏底部 TabBar：宽屏使用顶部/左侧导航 */
@media (min-width: 900px) {
  :root {
    --tab-bar-height: 0px !important;
    --window-bottom: 0px !important;
  }

  .uni-tabbar,
  .uni-tabbar-bottom,
  .uni-custom-tabbar,
  .custom-tab-bar,
  .ym-tabbar {
    display: none !important;
  }
}
</style>
