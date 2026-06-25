<template>
  <view :class="['ym-page', 'ym-page-shell', safeBottom ? 'ym-safe-bottom' : '', contentClass]">
    <slot />
  </view>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    safeBottom?: boolean
    contentClass?: string
  }>(),
  {
    safeBottom: true,
    contentClass: '',
  },
)
</script>

<style lang="scss" scoped>
.ym-page-shell {
  position: relative;
  overflow: hidden;
  color: var(--ym-text-main);
}

.ym-page-shell::before {
  position: absolute;
  top: -120rpx;
  right: -120rpx;
  width: 320rpx;
  height: 320rpx;
  pointer-events: none;
  content: '';
  background: rgba(196, 111, 63, 0.1);
  border-radius: 50%;
  filter: blur(12rpx);
}
</style>
