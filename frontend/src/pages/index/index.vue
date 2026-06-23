<template>
  <view class="page">
    <view class="hero">
      <image class="logo" src="/static/logo.png" />
      <view class="title">青春档案馆</view>
      <view class="subtitle">把大学存档，把未来连起来。</view>
    </view>

    <view class="desc">
      看看哪座城市有愿意联系的同学，下一顿饭也许就从这里开始。
    </view>

    <view class="actions">
      <button class="btn primary" @tap="goLogin">登录</button>
      <button class="btn" @tap="goRegister">注册</button>
    </view>

    <view class="footer">
      成员可信 · 城市级展示 · 隐私默认保护
    </view>
  </view>
</template>

<script setup lang="ts">
function goLogin() {
  // 登录页将在 auth 模块实现
  uni.showToast({ title: '登录功能开发中', icon: 'none' });
}

function goRegister() {
  uni.showToast({ title: '注册功能开发中', icon: 'none' });
}
</script>

<style lang="scss" scoped>
.page {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-height: 100vh;
  padding: 0 48rpx;
  background: linear-gradient(180deg, #f5f7fb 0%, #ffffff 100%);
}

.hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-top: 200rpx;
}

.logo {
  width: 180rpx;
  height: 180rpx;
  margin-bottom: 40rpx;
}

.title {
  font-size: 48rpx;
  font-weight: 600;
  color: $uni-text-color;
}

.subtitle {
  margin-top: 16rpx;
  font-size: 28rpx;
  color: $uni-text-color-grey;
}

.desc {
  margin-top: 96rpx;
  font-size: 28rpx;
  line-height: 1.7;
  color: $uni-text-color;
  text-align: center;
}

.actions {
  display: flex;
  flex-direction: column;
  width: 100%;
  margin-top: 80rpx;
}

.btn {
  width: 100%;
  height: 88rpx;
  line-height: 88rpx;
  font-size: 30rpx;
  border-radius: $uni-border-radius-lg;
  background-color: #ffffff;
  color: $uni-text-color;
  border: 1rpx solid $uni-border-color;
  margin-bottom: 24rpx;
}

.btn.primary {
  background-color: $uni-color-primary;
  color: #ffffff;
  border: none;
}

.footer {
  position: absolute;
  bottom: 80rpx;
  font-size: 24rpx;
  color: $uni-text-color-grey;
}
</style>
