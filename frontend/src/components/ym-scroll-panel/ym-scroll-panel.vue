<template>
  <view class="ym-scroll-panel ym-scroll-y" :class="{ padded }">
    <slot />
  </view>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    padded?: boolean
  }>(),
  {
    padded: false,
  },
)
</script>

<style lang="scss" scoped>
.ym-scroll-panel {
  flex: 1;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  box-sizing: border-box;
  scrollbar-gutter: stable;
  -webkit-overflow-scrolling: touch;
}

.ym-scroll-panel.padded {
  padding: 22px 24px;
}
</style>
