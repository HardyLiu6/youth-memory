<template>
  <view class="ym-card ym-memory-card ym-paper-surface">
    <view v-if="imageUrl" class="ym-memory-image ym-photo-mask">
      <image :src="imageUrl" mode="aspectFill" class="ym-memory-photo" />
    </view>
    <view v-else class="ym-memory-image ym-memory-placeholder">
      <text>YM</text>
    </view>

    <view class="ym-memory-body">
      <view class="ym-row-between">
        <view class="ym-memory-title">{{ title }}</view>
        <wd-tag v-if="highlight" type="primary" plain>{{ highlight }}</wd-tag>
      </view>
      <view v-if="meta" class="ym-memory-meta">{{ meta }}</view>
      <view class="ym-memory-desc">{{ description }}</view>
      <view v-if="tags.length" class="ym-memory-tags">
        <wd-tag v-for="tag in tags" :key="tag" custom-class="ym-memory-tag" plain>
          {{ tag }}
        </wd-tag>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string
    description: string
    imageUrl?: string
    meta?: string
    highlight?: string
    tags?: string[]
  }>(),
  {
    imageUrl: '',
    meta: '',
    highlight: '',
    tags: () => [],
  },
)
</script>

<style lang="scss" scoped>
.ym-memory-card {
  overflow: hidden;
}

.ym-memory-image {
  width: 100%;
  height: 300rpx;
  border-radius: 22rpx;
}

.ym-memory-photo {
  width: 100%;
  height: 100%;
}

.ym-memory-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(139, 94, 60, 0.62);
  background:
    linear-gradient(135deg, rgba(244, 232, 216, 0.9), rgba(255, 253, 248, 0.92)),
    repeating-linear-gradient(45deg, transparent 0 18rpx, rgba(139, 94, 60, 0.06) 18rpx 20rpx);
}

.ym-memory-body {
  padding-top: 24rpx;
}

.ym-memory-title {
  font-size: 34rpx;
  font-weight: 600;
  line-height: 1.35;
  color: var(--ym-text-main);
}

.ym-memory-meta {
  margin-top: 10rpx;
  font-size: 24rpx;
  color: var(--ym-text-light);
}

.ym-memory-desc {
  margin-top: 18rpx;
  font-size: 28rpx;
  line-height: 1.65;
  color: var(--ym-text-sub);
}

.ym-memory-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 22rpx;
}

:deep(.ym-memory-tag) {
  color: var(--ym-campus-blue);
  border-color: rgba(79, 111, 143, 0.28);
}
</style>
