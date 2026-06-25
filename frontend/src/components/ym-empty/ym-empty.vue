<template>
  <view class="ym-empty ym-card">
    <view class="ym-empty-mark">空</view>
    <view class="ym-empty-title">{{ title }}</view>
    <view v-if="description" class="ym-empty-desc">{{ description }}</view>
    <wd-button v-if="actionText" size="small" type="primary" plain @click="emit('action')">
      {{ actionText }}
    </wd-button>
  </view>
</template>

<script setup lang="ts">
defineProps<{
  title: string
  description?: string
  actionText?: string
}>()

const emit = defineEmits<{
  action: []
}>()
</script>

<style lang="scss" scoped>
.ym-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 18rpx;
  padding: 48rpx 32rpx;
  text-align: center;
  border: 1rpx solid rgba(139, 94, 60, 0.08);
}

.ym-empty-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 96rpx;
  height: 96rpx;
  font-size: 28rpx;
  color: var(--ym-primary);
  background: var(--ym-primary-light);
  border-radius: 50%;
}

.ym-empty-title {
  font-size: 30rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.ym-empty-desc {
  max-width: 520rpx;
  font-size: 26rpx;
  line-height: 1.6;
  color: var(--ym-text-sub);
}
</style>
