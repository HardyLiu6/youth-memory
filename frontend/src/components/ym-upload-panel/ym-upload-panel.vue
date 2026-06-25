<template>
  <view class="ym-upload-panel ym-card">
    <view class="ym-upload-copy">
      <view class="ym-upload-title">{{ title }}</view>
      <view class="ym-upload-desc">{{ description }}</view>
    </view>
    <wd-button type="primary" size="small" :disabled="disabled" @click="emit('select')">
      选择文件
    </wd-button>
  </view>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    title?: string
    description?: string
    disabled?: boolean
  }>(),
  {
    title: '上传青春瞬间',
    description: '支持照片或纪念图片，上传前由后端完成授权与存储。',
    disabled: false,
  },
)

const emit = defineEmits<{
  select: []
}>()
</script>

<style lang="scss" scoped>
.ym-upload-panel {
  display: flex;
  gap: 24rpx;
  align-items: center;
  justify-content: space-between;
  border: 1rpx dashed rgba(139, 94, 60, 0.24);
}

.ym-upload-copy {
  flex: 1;
  min-width: 0;
}

.ym-upload-title {
  font-size: 30rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.ym-upload-desc {
  margin-top: 8rpx;
  font-size: 24rpx;
  line-height: 1.5;
  color: var(--ym-text-sub);
}
</style>
