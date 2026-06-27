<template>
  <view class="pending-page">
    <YmNavbar />
    <view class="pending-hero ym-animate-rise">
      <view class="pending-icon">
        <wd-icon name="time" size="48px" />
      </view>
      <view class="pending-title">{{ statusTitle }}</view>
      <view class="pending-desc">{{ statusDesc }}</view>
    </view>

    <view v-if="rejectionReason" class="pending-reason ym-card">
      <view class="pending-reason-label">审核未通过原因</view>
      <view class="pending-reason-text">{{ rejectionReason }}</view>
      <wd-button type="primary" block plain custom-class="pending-btn" @click="goLogin">
        修改资料并重新提交
      </wd-button>
    </view>

    <view class="pending-actions">
      <wd-button block plain custom-class="pending-btn" @click="goLogin">
        返回登录
      </wd-button>
    </view>

    <view class="pending-footer">
      管理员审核通过后即可使用全部功能
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import YmNavbar from '@/components/ym-navbar/ym-navbar.vue'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()

onMounted(async () => {
  if (authStore.isLoggedIn && !authStore.account) {
    await authStore.fetchAccount()
  }
  const status = authStore.account?.accountStatus
  if (status === 'ACTIVE') {
    uni.switchTab({ url: '/pages/food-map/index' })
  }
})

const statusTitle = computed(() => {
  const status = authStore.account?.accountStatus
  if (status === 'REJECTED') return '审核未通过'
  return '等待审核中'
})

const statusDesc = computed(() => {
  const status = authStore.account?.accountStatus
  if (status === 'REJECTED') {
    return '你可以修改资料后重新提交审核。'
  }
  return '你的注册已提交，管理员审核通过后即可使用全部功能。请耐心等待。'
})

const rejectionReason = computed(() => {
  return authStore.account?.rejectionReason || ''
})

function goLogin() {
  authStore.logout()
  uni.redirectTo({ url: '/pages/auth/login' })
}
</script>

<style lang="scss" scoped>
.pending-page {
  min-height: 100vh;
  padding: 0 32rpx 48rpx;
}

.pending-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 80rpx 32rpx 48rpx;
  text-align: center;
}

.pending-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 128rpx;
  height: 128rpx;
  margin-bottom: 32rpx;
  color: var(--ym-primary);
  background: var(--ym-primary-light);
  border-radius: 50%;
}

.pending-title {
  font-size: 40rpx;
  font-weight: 700;
  color: var(--ym-text-main);
}

.pending-desc {
  margin-top: 16rpx;
  font-size: 28rpx;
  line-height: 1.6;
  color: var(--ym-text-sub);
}

.pending-reason {
  padding: 28rpx;
  margin-top: 16rpx;
}

.pending-reason-label {
  font-size: 26rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.pending-reason-text {
  margin-top: 12rpx;
  font-size: 26rpx;
  line-height: 1.6;
  color: var(--ym-text-sub);
}

:deep(.pending-btn) {
  height: 80rpx;
  border-radius: 999rpx;
  margin-top: 20rpx;
}

.pending-actions {
  margin-top: 24rpx;
}

.pending-footer {
  margin-top: 40rpx;
  text-align: center;
  font-size: 22rpx;
  color: var(--ym-text-light);
}
</style>
