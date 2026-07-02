<script setup lang="ts">
import { onLaunch, onShow, onHide } from "@dcloudio/uni-app";
import { onMounted, onUnmounted } from 'vue'

onLaunch(() => {
  // 不输出敏感信息到控制台（安全准则 §3）
});
onShow(() => {});
onHide(() => {});

// #ifdef H5
const DESKTOP_BREAKPOINT = 900

function updateTabBarVisibility() {
  const isDesktop = window.innerWidth >= DESKTOP_BREAKPOINT
  const tabOp = isDesktop ? 'hideTabBar' : 'showTabBar'
  try {
    uni[tabOp]({
      animation: false,
      fail: () => {
        // 非 TabBar 页面或 H5 直接访问时可能失败，忽略
      },
    })
  } catch {
    // 某些版本 uni.hideTabBar 为同步抛错，兜底
  }
}

onMounted(() => {
  // 等 tabBar 渲染完成后再判断，避免隐藏不生效
  setTimeout(updateTabBarVisibility, 0)
  window.addEventListener('resize', updateTabBarVisibility)
})

onUnmounted(() => {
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
  .uni-tabbar,
  .uni-tabbar-bottom,
  .uni-custom-tabbar,
  .custom-tab-bar,
  .ym-tabbar {
    display: none !important;
  }
}
</style>
