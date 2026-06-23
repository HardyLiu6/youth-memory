<template>
  <view class="page">
    <view class="placeholder">我的 · 待实现</view>
    <view class="hint">个人资料、联系方式、展示设置与管理入口在此实现</view>
  </view>
</template>

<script setup lang="ts"></script>

<style lang="scss" scoped>
.page {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 48rpx;
}

.placeholder {
  margin-top: 200rpx;
  font-size: 32rpx;
  color: $uni-text-color;
}

.hint {
  margin-top: 24rpx;
  font-size: 26rpx;
  color: $uni-text-color-grey;
  text-align: center;
}
</style>
