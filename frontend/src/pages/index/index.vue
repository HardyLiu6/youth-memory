<template>
  <view class="home-page">
    <YmNavbar />
    <view class="home-hero ym-animate-rise">
      <view class="home-filmstrip">
        <view v-for="i in 18" :key="i" class="home-filmstrip-hole" />
      </view>
      <view class="home-eyebrow">青春纪念册 · 2026</view>
      <view class="home-title">青春档案馆</view>
      <view class="home-subtitle">把大学存档，把未来连起来。</view>
      <view class="home-copy">
        保存毕业合影、班级回忆和城市近况，让可信同学在未来仍能温和地找到彼此。
      </view>
    </view>

    <view class="home-photo ym-photo-mask" @tap="goFoodMap">
      <image
        src="/static/logo.png"
        mode="aspectFill"
        class="home-photo-img"
      />
      <view class="home-photo-tag">毕业合影 · 摄于六月操场</view>
    </view>

    <view class="home-actions">
      <wd-button type="primary" block custom-class="home-action-btn" @click="goLogin">
        登录
      </wd-button>
      <wd-button block plain custom-class="home-action-btn" @click="goRegister">
        注册（需邀请码）
      </wd-button>
      <wd-button block custom-class="home-action-btn home-action-soft" @click="goFoodMap">
        先逛逛蹭饭地图
      </wd-button>
    </view>

    <view class="home-footer">
      成员可信 · 城市级展示 · <text class="home-footer-bold">隐私默认保护</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import YmNavbar from '@/components/ym-navbar/ym-navbar.vue'

function goLogin() {
  uni.navigateTo({ url: '/pages/auth/login' })
}

function goRegister() {
  uni.navigateTo({ url: '/pages/auth/register' })
}

function goFoodMap() {
  uni.switchTab({ url: '/pages/food-map/index' })
}
</script>

<style lang="scss" scoped>
.home-page {
  min-height: 100vh;
  padding: 0 36rpx 48rpx;
}

.home-hero {
  padding: 28rpx 4rpx 8rpx;
}

.home-filmstrip {
  display: flex;
  justify-content: space-between;
  align-items: center;
  height: 28rpx;
  padding: 0 8rpx;
  opacity: 0.55;
}

.home-filmstrip-hole {
  width: 18rpx;
  height: 12rpx;
  background: var(--ym-text-sub);
  border-radius: 3rpx;
}

.home-eyebrow {
  display: inline-block;
  margin-top: 12rpx;
  padding: 10rpx 24rpx;
  font-size: 22rpx;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--ym-primary);
  background: var(--ym-primary-light);
  border-radius: 999rpx;
}

.home-title {
  margin-top: 28rpx;
  font-size: 76rpx;
  font-weight: 700;
  line-height: 1.08;
  color: var(--ym-text-main);
}

.home-subtitle {
  margin-top: 20rpx;
  font-size: 34rpx;
  font-weight: 600;
  color: var(--ym-primary);
}

.home-copy {
  max-width: 600rpx;
  margin-top: 28rpx;
  font-size: 28rpx;
  line-height: 1.7;
  color: var(--ym-text-sub);
}

.home-photo {
  position: relative;
  height: 340rpx;
  margin-top: 40rpx;
  border-radius: 22rpx;
  overflow: hidden;
  background: linear-gradient(135deg, #cbb89a, #a98e6e);
}

.home-photo-img {
  width: 100%;
  height: 100%;
}

.home-photo-tag {
  position: absolute;
  left: 20rpx;
  bottom: 20rpx;
  font-size: 22rpx;
  font-weight: 600;
  color: #fff;
  text-shadow: 0 1rpx 8rpx rgba(0, 0, 0, 0.4);
}

.home-actions {
  display: grid;
  gap: 24rpx;
  margin-top: 44rpx;
}

:deep(.home-action-btn) {
  height: 96rpx;
  border-radius: 999rpx;
  font-size: 30rpx;
  font-weight: 600;
}

:deep(.home-action-soft) {
  background: var(--ym-primary-light) !important;
  color: var(--ym-primary) !important;
}

.home-footer {
  margin-top: 52rpx;
  text-align: center;
  font-size: 22rpx;
  color: var(--ym-text-light);
  letter-spacing: 0.04em;
}

.home-footer-bold {
  color: var(--ym-primary);
  font-weight: 600;
}
</style>
