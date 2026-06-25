<template>
  <view class="ym-photo-grid">
    <view v-for="photo in photos" :key="photo.id" class="ym-photo-item ym-photo-mask">
      <image :src="photo.url" :alt="photo.alt || ''" mode="aspectFill" class="ym-photo" />
    </view>
    <view v-if="!photos.length" class="ym-photo-placeholder">
      <text>照片稍后补上</text>
    </view>
  </view>
</template>

<script setup lang="ts">
export interface YmPhotoItem {
  id: string
  url: string
  alt?: string
}

defineProps<{
  photos: YmPhotoItem[]
}>()
</script>

<style lang="scss" scoped>
.ym-photo-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12rpx;
}

.ym-photo-item,
.ym-photo-placeholder {
  overflow: hidden;
  aspect-ratio: 1;
  border-radius: 20rpx;
  background: var(--ym-primary-light);
}

.ym-photo {
  width: 100%;
  height: 100%;
}

.ym-photo-placeholder {
  display: flex;
  grid-column: 1 / -1;
  align-items: center;
  justify-content: center;
  min-height: 180rpx;
  font-size: 26rpx;
  color: var(--ym-text-sub);
  border: 1rpx dashed rgba(139, 94, 60, 0.25);
}
</style>
