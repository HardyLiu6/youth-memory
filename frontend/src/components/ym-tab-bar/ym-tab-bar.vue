<template>
  <view class="ym-tabbar">
    <view
      v-for="(tab, idx) in tabs"
      :key="tab.path"
      :class="['ym-tabbar-item', { active: activeIndex === idx }]"
      @tap="switchTab(tab.path, idx)"
    >
      <view class="ym-tabbar-icon">
        <!-- 蹭饭地图 -->
        <svg v-if="idx === 0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
        <!-- 同学录 -->
        <svg v-else-if="idx === 1" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <circle cx="9" cy="8" r="3.2" />
          <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
          <circle cx="17" cy="9" r="2.6" />
          <path d="M15 20c0-2.5 1.5-4.6 3.6-5.5" />
        </svg>
        <!-- 我的 -->
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <circle cx="12" cy="8" r="3.6" />
          <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" />
        </svg>
      </view>
      <text class="ym-tabbar-text">{{ tab.text }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { navigateToProfile } from '@/utils/navigation'

const props = defineProps<{
  active: number
}>()

const tabs = [
  { path: '/pages/food-map/index', text: '蹭饭地图' },
  { path: '/pages/classmates/index', text: '同学录' },
  { path: '/pages/profile/index', text: '我的' },
]

const activeIndex = ref(props.active)

watch(
  () => props.active,
  (v) => {
    activeIndex.value = v
  },
)

function switchTab(path: string, idx: number) {
  if (idx === activeIndex.value) return
  activeIndex.value = idx
  if (path === '/pages/profile/index') {
    navigateToProfile()
    return
  }
  uni.switchTab({ url: path })
}
</script>

<style lang="scss" scoped>
.ym-tabbar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 999;
  display: flex;
  align-items: flex-start;
  justify-content: space-around;
  height: 164rpx;
  padding-top: 20rpx;
  padding-bottom: env(safe-area-inset-bottom);
  background: linear-gradient(180deg, rgba(255, 253, 248, 0.6), rgba(255, 253, 248, 0.96));
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border-top: 1rpx solid var(--ym-border-light);
}

.ym-tabbar-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10rpx;
  flex: 1;
  color: var(--ym-text-light);
}

.ym-tabbar-item.active {
  color: var(--ym-primary);
}

.ym-tabbar-icon {
  width: 48rpx;
  height: 48rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}

.ym-tabbar-icon svg {
  width: 100%;
  height: 100%;
}

.ym-tabbar-text {
  font-size: 20rpx;
  font-weight: 600;
}

/* 桌面端隐藏：宽屏使用顶部/左侧导航，底部 TabBar 仅用于移动端 */
@media (min-width: 900px) {
  .ym-tabbar {
    display: none;
  }
}
</style>
