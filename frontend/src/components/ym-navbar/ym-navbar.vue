<template>
  <view class="ym-navbar" :style="{ paddingTop: statusBarHeight + 'px' }">
    <view class="ym-navbar-inner">
      <view v-if="showBack" class="ym-navbar-back" @tap="onBack">
        <wd-icon name="arrow-left" size="20px" />
      </view>
      <view v-else class="ym-navbar-back-placeholder" />
      <view class="ym-navbar-title">{{ title }}</view>
      <view class="ym-navbar-right">
        <slot name="right" />
      </view>
    </view>
  </view>
  <view :style="{ height: (statusBarHeight + 44) + 'px' }" />
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { getStatusBarHeight } from '@/utils'

withDefaults(
  defineProps<{
    title?: string
    showBack?: boolean
  }>(),
  {
    title: '',
    showBack: false,
  },
)

const statusBarHeight = ref(getStatusBarHeight())

function onBack() {
  uni.navigateBack({ delta: 1 })
}
</script>

<style lang="scss" scoped>
.ym-navbar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 100;
  background: linear-gradient(180deg, rgba(255, 253, 248, 0.85), rgba(255, 253, 248, 0.95));
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border-bottom: 1rpx solid var(--ym-border-light);
}

.ym-navbar-inner {
  display: flex;
  align-items: center;
  height: 88rpx;
  padding: 0 24rpx;
}

.ym-navbar-back,
.ym-navbar-back-placeholder {
  width: 68rpx;
  height: 68rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.ym-navbar-back {
  color: var(--ym-text-main);
}

.ym-navbar-title {
  flex: 1;
  text-align: center;
  font-size: 34rpx;
  font-weight: 600;
  color: var(--ym-text-main);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ym-navbar-right {
  min-width: 68rpx;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-shrink: 0;
}
</style>
