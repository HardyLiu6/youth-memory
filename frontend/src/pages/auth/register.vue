<template>
  <view class="auth-page">
    <YmNavbar title="注册" show-back />
    <view class="auth-hero ym-animate-rise">
      <view class="auth-eyebrow">青春纪念册 · 2026</view>
      <view class="auth-title">加入档案馆</view>
      <view class="auth-subtitle">邀请码 + 邮箱 + 密码，注册后等待审核</view>
    </view>

    <view class="auth-form ym-card">
      <wd-input
        v-model="form.realName"
        label="真实姓名"
        placeholder="仅用于审核，默认不展示"
        :error="!!errors.realName"
        :error-message="errors.realName"
        clearable
        custom-class="auth-input"
      />
      <wd-input
        v-model="form.nickname"
        label="昵称"
        placeholder="展示名称（选填）"
        clearable
        custom-class="auth-input"
      />
      <wd-input
        v-model="form.email"
        label="邮箱"
        placeholder="作为登录账号"
        type="text"
        :error="!!errors.email"
        :error-message="errors.email"
        clearable
        custom-class="auth-input"
      />
      <wd-input
        v-model="form.password"
        label="密码"
        placeholder="至少 12 个字符"
        :show-password="!showPassword"
        :error="!!errors.password"
        :error-message="errors.password"
        clearable
        custom-class="auth-input"
      >
        <template #suffix>
          <view class="pwd-toggle" @tap="showPassword = !showPassword">
            <wd-icon :name="showPassword ? 'eye' : 'eye-close'" size="18px" />
          </view>
        </template>
      </wd-input>
      <wd-input
        v-model="form.inviteCode"
        label="邀请码"
        placeholder="请输入邀请码"
        :error="!!errors.inviteCode"
        :error-message="errors.inviteCode"
        clearable
        custom-class="auth-input"
      />
      <wd-input
        v-model="form.className"
        label="班级"
        placeholder="审核辅助信息（选填）"
        clearable
        custom-class="auth-input"
      />
      <wd-input
        v-model="form.major"
        label="专业"
        placeholder="审核辅助信息（选填）"
        clearable
        custom-class="auth-input"
      />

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
        注册
      </wd-button>

      <view class="auth-switch">
        已有账号？
        <text class="auth-link" @tap="goLogin">去登录</text>
      </view>
    </view>

    <view class="auth-footer">
      成员可信 · 城市级展示 · 隐私默认保护
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, reactive } from 'vue'
import YmNavbar from '@/components/ym-navbar/ym-navbar.vue'
import { useAuth } from '@/modules/auth/use-auth'

const { loading, errorMsg, register } = useAuth()

const form = reactive({
  realName: '',
  nickname: '',
  email: '',
  password: '',
  inviteCode: '',
  className: '',
  major: '',
})
const errors = reactive<Record<string, string>>({})
const showPassword = ref(false)

function validate(): boolean {
  Object.keys(errors).forEach((k) => (errors[k] = ''))
  let valid = true

  if (!form.realName.trim()) {
    errors.realName = '请输入真实姓名'
    valid = false
  } else if (form.realName.trim().length > 64) {
    errors.realName = '姓名不超过 64 个字符'
    valid = false
  }

  if (form.nickname && form.nickname.length > 64) {
    errors.nickname = '昵称不超过 64 个字符'
    valid = false
  }

  if (!form.email.trim()) {
    errors.email = '请输入邮箱'
    valid = false
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
    errors.email = '邮箱格式不正确'
    valid = false
  }

  if (!form.password) {
    errors.password = '请输入密码'
    valid = false
  } else if (form.password.length < 12) {
    errors.password = '密码至少 12 个字符'
    valid = false
  }

  if (!form.inviteCode.trim()) {
    errors.inviteCode = '请输入邀请码'
    valid = false
  }

  return valid
}

async function onSubmit() {
  if (!validate()) return
  await register({
    realName: form.realName.trim(),
    nickname: form.nickname.trim() || undefined,
    email: form.email.trim(),
    password: form.password,
    inviteCode: form.inviteCode.trim(),
    className: form.className.trim() || undefined,
    major: form.major.trim() || undefined,
  })
}

function goLogin() {
  uni.redirectTo({ url: '/pages/auth/login' })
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
  margin-bottom: 20rpx;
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
