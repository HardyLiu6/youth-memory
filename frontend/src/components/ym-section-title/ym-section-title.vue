<template>
  <view class="ym-section ym-row-between">
    <view>
      <view class="ym-section-title ym-title">{{ title }}</view>
      <view v-if="subtitle" class="ym-section-subtitle ym-subtitle">{{ subtitle }}</view>
    </view>
    <view v-if="actionText" class="ym-section-action" @tap="emit('action')">
      {{ actionText }}
    </view>
  </view>
</template>

<script setup lang="ts">
defineProps<{
  title: string
  subtitle?: string
  actionText?: string
}>()

const emit = defineEmits<{
  action: []
}>()
</script>

<style lang="scss" scoped>
.ym-section-title {
  letter-spacing: 0;
}

.ym-section-subtitle {
  margin-top: 8rpx;
  line-height: 1.5;
}

.ym-section-action {
  flex-shrink: 0;
  padding: 10rpx 18rpx;
  font-size: 24rpx;
  color: var(--ym-primary);
  background: rgba(139, 94, 60, 0.08);
  border-radius: 999rpx;
}
</style>
