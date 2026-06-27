<template>
  <view class="auth-page">
    <YmNavbar title="登录" show-back />
    <view class="auth-hero ym-animate-rise">
      <view class="auth-eyebrow">青春纪念册 · 2026</view>
      <view class="auth-title">欢迎回来</view>
      <view class="auth-subtitle">把大学存档，把未来连起来。</view>
    </view>

    <view class="auth-form ym-card">
      <wd-input
        v-model="email"
        label="邮箱"
        placeholder="登录邮箱"
        type="text"
        clearable
        :error="!!errors.email"
        :error-message="errors.email"
        custom-class="auth-input"
      />
      <wd-input
        v-model="password"
        label="密码"
        placeholder="请输入密码"
        :show-password="!showPassword"
        clearable
        :error="!!errors.password"
        :error-message="errors.password"
        custom-class="auth-input"
      >
        <template #suffix>
          <view class="pwd-toggle" @tap="showPassword = !showPassword">
            <wd-icon :name="showPassword ? 'eye' : 'eye-close'" size="18px" />
          </view>
        </template>
      </wd-input>

      <view v-if="errorMsg" class="auth-error">
        <wd-icon name="warning" size="14px" />
        <text>{{ errorMsg }}</text>
      </view>

      <wd-button
        type="primary"
        block
        :loading="loading"
        custom-class="auth-submit"
        @click="onSubmit"
      >
        登录
      </wd-button>

      <view class="auth-switch">
        还没有账号？
        <text class="auth-link" @tap="goRegister">注册（需邀请码）</text>
      </view>
    </view>

    <view class="auth-footer">
      令牌有效期 ≤ 2 小时 · 禁用立即生效
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, reactive } from 'vue'
import YmNavbar from '@/components/ym-navbar/ym-navbar.vue'
import { useAuth } from '@/modules/auth/use-auth'

const { loading, errorMsg, login } = useAuth()

const email = ref('')
const password = ref('')
const showPassword = ref(false)
const errors = reactive<{ email: string; password: string }>({
  email: '',
  password: '',
})

function validate(): boolean {
  errors.email = ''
  errors.password = ''
  let valid = true
  if (!email.value.trim()) {
    errors.email = '请输入邮箱'
    valid = false
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) {
    errors.email = '邮箱格式不正确'
    valid = false
  }
  if (!password.value) {
    errors.password = '请输入密码'
    valid = false
  }
  return valid
}

async function onSubmit() {
  if (!validate()) return
  await login(email.value, password.value)
}

function goRegister() {
  uni.redirectTo({ url: '/pages/auth/register' })
}
</script>

<style lang="scss" scoped>
.auth-page {
  min-height: 100vh;
  padding: 0 32rpx 48rpx;
}

.auth-hero {
  padding: 32rpx 8rpx 24rpx;
}

.auth-eyebrow {
  display: inline-block;
  padding: 8rpx 20rpx;
  font-size: 22rpx;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--ym-primary);
  background: var(--ym-primary-light);
  border-radius: 999rpx;
}

.auth-title {
  margin-top: 20rpx;
  font-family: var(--display);
  font-size: 52rpx;
  font-weight: 700;
  line-height: 1.12;
  color: var(--ym-text-main);
}

.auth-subtitle {
  margin-top: 12rpx;
  font-family: var(--display);
  font-size: 28rpx;
  font-weight: 600;
  color: var(--ym-primary);
}

.auth-form {
  padding: 36rpx 28rpx;
  margin-top: 20rpx;
}

:deep(.auth-input) {
  margin-bottom: 24rpx;
}

.pwd-toggle {
  padding: 8rpx;
  color: var(--ym-text-sub);
}

.auth-error {
  display: flex;
  align-items: center;
  gap: 8rpx;
  margin-bottom: 24rpx;
  padding: 16rpx 20rpx;
  font-size: 24rpx;
  color: #dd524d;
  background: rgba(221, 82, 77, 0.08);
  border-radius: 12rpx;
}

:deep(.auth-submit) {
  height: 88rpx;
  border-radius: 999rpx;
  margin-top: 8rpx;
}

.auth-switch {
  margin-top: 28rpx;
  text-align: center;
  font-size: 26rpx;
  color: var(--ym-text-sub);
}

.auth-link {
  color: var(--ym-primary);
  font-weight: 600;
}

.auth-footer {
  margin-top: 40rpx;
  text-align: center;
  font-size: 22rpx;
  color: var(--ym-text-light);
  letter-spacing: 0.04em;
}
</style>
