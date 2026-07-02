<template>
  <view class="custom-tab-bar" :class="{ hidden: !visible }">
    <ym-tab-bar :active="activeIndex" />
  </view>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import YmTabBar from '@/components/ym-tab-bar/ym-tab-bar.vue'

const props = defineProps<{
  selected?: number
}>()

// 自定义 tabBar 当前选中索引由框架注入，随 tab 切换变化
const activeIndex = computed(() => props.selected ?? 0)
const visible = ref(true)

const DESKTOP_BREAKPOINT = 900

function updateVisible() {
  // #ifdef H5
  visible.value = window.innerWidth < DESKTOP_BREAKPOINT
  // #endif
}

onMounted(() => {
  // #ifdef H5
  updateVisible()
  window.addEventListener('resize', updateVisible)
  // #endif
})

onUnmounted(() => {
  // #ifdef H5
  window.removeEventListener('resize', updateVisible)
  // #endif
})
</script>

<style scoped>
.custom-tab-bar {
  display: contents;
}

/* 桌面端（≥900px）隐藏底部 TabBar：宽屏使用顶部导航/左侧导航 */
@media (min-width: 900px) {
  .custom-tab-bar.hidden,
  .custom-tab-bar {
    display: none !important;
  }
}
</style>
