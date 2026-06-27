ou<template>
  <view class="me-page">
    <YmNavbar />

    <!-- Hero -->
    <view class="me-hero ym-animate-rise">
      <view
        class="me-avatar"
        :style="{ background: getAvatarColor(profile?.nickname || profile?.realName || '同') }"
      >
        {{ getAvatarText() }}
      </view>
      <view class="me-hero-info">
        <view class="me-hero-name">{{ profile?.nickname || profile?.realName || '同学' }}</view>
        <view class="me-hero-status">
          {{ accountStatusText }}
        </view>
      </view>
    </view>

    <template v-if="loading && !profile">
      <view class="me-loading">加载中…</view>
    </template>
    <template v-else-if="profile">
      <!-- 我的资料 -->
      <view class="ym-section">
        <YmSectionTitle
          title="我的资料"
          action-text="编辑"
          @action="goEditProfile"
        />
      </view>
      <view class="me-card">
        <view class="me-row">
          <view class="me-row-label">
            <view class="me-row-title">昵称</view>
            <view class="me-row-desc">{{ profile.nickname || '未设置' }}</view>
          </view>
          <text class="me-row-action" @tap="goEditProfile">编辑</text>
        </view>
        <view class="me-row">
          <view class="me-row-label">
            <view class="me-row-title">真实姓名</view>
            <view class="me-row-desc">仅审核可见，默认不展示</view>
          </view>
          <wd-switch
            :model-value="profile.showRealName"
            @change="(e: any) => toggleSetting('showRealName', e.value)"
          />
        </view>
        <view class="me-row">
          <view class="me-row-label">
            <view class="me-row-title">头像</view>
            <view class="me-row-desc">开启后仅已验证用户可见</view>
          </view>
          <wd-switch
            :model-value="profile.showAvatar"
            @change="(e: any) => toggleSetting('showAvatar', e.value)"
          />
        </view>
        <view class="me-row">
          <view class="me-row-label">
            <view class="me-row-title">当前城市</view>
            <view class="me-row-desc">与地图城市可不同</view>
          </view>
          <text class="me-row-value">{{ profile.currentCityCode || '未设置' }}</text>
        </view>
        <view v-if="profile.graduationYear" class="me-row">
          <view class="me-row-label">
            <view class="me-row-title">毕业年份</view>
          </view>
          <text class="me-row-value">{{ profile.graduationYear }}</text>
        </view>
      </view>

      <!-- 联系方式 -->
      <view class="ym-section">
        <YmSectionTitle title="联系方式" action-text="添加" @action="goEditProfile" />
      </view>
      <view class="me-card">
        <view
          v-for="contact in profile.contacts"
          :key="contact.id"
          class="me-row"
        >
          <view class="me-row-label">
            <view class="me-row-title">{{ getContactTypeLabel(contact.contactType) }}</view>
            <view class="me-row-desc">{{ contact.maskedValue || '未填写' }}</view>
          </view>
          <wd-switch
            :model-value="contact.visibleToActiveUsers"
            @change="(e: any) => toggleContact(contact.id, e.value)"
          />
        </view>
        <view v-if="!profile.contacts.length" class="me-row">
          <view class="me-row-label">
            <view class="me-row-title">暂无联系方式</view>
            <view class="me-row-desc">与登录邮箱分离，点击添加</view>
          </view>
          <text class="me-row-action" @tap="goEditProfile">添加</text>
        </view>
      </view>

      <!-- 展示设置 -->
      <view class="ym-section">
        <YmSectionTitle title="展示设置" />
      </view>
      <view class="me-card">
        <view class="me-row">
          <view class="me-row-label">
            <view class="me-row-title">出现在同学录</view>
            <view class="me-row-desc">directory_visible</view>
          </view>
          <wd-switch
            :model-value="profile.directoryVisible"
            @change="(e: any) => toggleSetting('directoryVisible', e.value)"
          />
        </view>
        <view class="me-row">
          <view class="me-row-label">
            <view class="me-row-title">出现在蹭饭地图</view>
            <view class="me-row-desc">food_map.visible</view>
          </view>
          <text class="me-row-action" @tap="goFoodMapProfile">蹭饭资料</text>
        </view>
      </view>

      <!-- 管理后台入口 -->
      <view v-if="authStore.isAdmin" class="me-admin-entry" @tap="goAdmin">
        <view class="me-admin-left">
          <view class="me-admin-icon">
            <wd-icon name="setting" size="16px" />
          </view>
          <view>
            <view class="me-admin-title">管理后台</view>
            <view class="me-admin-desc">审核 · 邀请码 · 地图治理 · 审计日志</view>
          </view>
        </view>
        <text class="me-admin-arrow">›</text>
      </view>

      <!-- 退出登录 -->
      <view class="me-actions">
        <wd-button block plain custom-class="me-logout-btn" @click="onLogout">
          退出登录
        </wd-button>
      </view>
      <view class="me-footer">
        令牌有效期 ≤ 2 小时 · 禁用立即生效
      </view>
    </template>

    <YmTabBar :active="2" />
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import YmNavbar from '@/components/ym-navbar/ym-navbar.vue'
import YmTabBar from '@/components/ym-tab-bar/ym-tab-bar.vue'
import YmSectionTitle from '@/components/ym-section-title/ym-section-title.vue'
import { useProfile } from '@/modules/profile/use-profile'
import { useAuthStore } from '@/stores/auth'
import type { ContactType } from '@/types'

const authStore = useAuthStore()
const { profile, loading, loadProfile, updateProfile, logout } = useProfile()

onMounted(async () => {
  if (!authStore.account) {
    await authStore.fetchAccount()
  }
  await loadProfile()
})

const accountStatusText = computed(() => {
  const status = authStore.account?.accountStatus
  const role = authStore.account?.role
  if (status === 'ACTIVE' && role === 'ADMIN') return '已验证 · 管理员'
  if (status === 'ACTIVE') return '已验证 · ACTIVE'
  if (status === 'PENDING') return '审核中'
  if (status === 'REJECTED') return '审核未通过'
  return status || ''
})

function getContactTypeLabel(type: ContactType): string {
  return type === 'WECHAT' ? '微信' : '联系邮箱'
}

async function toggleSetting(field: 'showRealName' | 'showAvatar' | 'directoryVisible', value: boolean) {
  if (!profile.value) return
  await updateProfile({ [field]: value })
}

async function toggleContact(_contactId: string, value: boolean) {
  // 联系方式开关需要编辑页面单独处理
  // 这里先 toast 提示
  if (value) {
    uni.showToast({ title: '请在编辑页设置联系方式', icon: 'none' })
  }
}

const AVATAR_COLORS = [
  'var(--ym-film)',
  'var(--ym-campus-blue)',
  'var(--ym-campus-green)',
  'var(--ym-primary)',
]

function getAvatarColor(name: string): string {
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash)
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

function getAvatarText(): string {
  const name = profile.value?.nickname || profile.value?.realName || '同'
  return name.charAt(0) || '同'
}

function goEditProfile() {
  uni.navigateTo({ url: '/pages/profile/edit' })
}

function goFoodMapProfile() {
  uni.navigateTo({ url: '/pages/food-map/profile' })
}

function goAdmin() {
  uni.navigateTo({ url: '/pages/admin/index' })
}

function onLogout() {
  uni.showModal({
    title: '退出登录',
    content: '确认退出登录？',
    success: (res) => {
      if (res.confirm) {
        logout()
      }
    },
  })
}
</script>

<style lang="scss" scoped>
.me-page {
  min-height: 100vh;
  padding: 0 36rpx 220rpx;
}

/* Hero */
.me-hero {
  display: flex;
  align-items: center;
  gap: 28rpx;
  padding: 16rpx 0 36rpx;
}

.me-avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 124rpx;
  height: 124rpx;
  font-size: 48rpx;
  font-weight: 700;
  color: #fff;
  border-radius: 50%;
  flex-shrink: 0;
}

.me-hero-info {
  flex: 1;
}

.me-hero-name {
  font-family: var(--display);
  font-size: 40rpx;
  font-weight: 700;
  color: var(--ym-text-main);
}

.me-hero-status {
  display: inline-block;
  margin-top: 12rpx;
  padding: 6rpx 20rpx;
  font-size: 22rpx;
  font-weight: 600;
  color: var(--ym-primary);
  background: var(--ym-primary-light);
  border-radius: 999rpx;
}

.me-loading {
  padding: 120rpx 0;
  text-align: center;
  font-size: 28rpx;
  color: var(--ym-text-sub);
}

/* 资料卡片 */
.me-card {
  padding: 0 30rpx;
  background: var(--ym-paper);
  border: 1rpx solid var(--ym-border-light);
  border-radius: 24rpx;
}

.me-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24rpx;
  padding: 30rpx 0;
  border-bottom: 1rpx solid var(--ym-border-light);
}

.me-row:last-child {
  border-bottom: 0;
}

.me-row-label {
  flex: 1;
  min-width: 0;
}

.me-row-title {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.me-row-desc {
  margin-top: 6rpx;
  font-size: 24rpx;
  color: var(--ym-text-sub);
}

.me-row-action {
  font-size: 24rpx;
  color: var(--ym-text-light);
  flex-shrink: 0;
}

.me-row-value {
  font-size: 26rpx;
  color: var(--ym-text-main);
  flex-shrink: 0;
}

/* 管理后台入口 */
.me-admin-entry {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 28rpx;
  padding: 28rpx;
  background: linear-gradient(135deg, rgba(196, 111, 63, 0.12), rgba(139, 94, 60, 0.06));
  border: 1rpx solid rgba(196, 111, 63, 0.25);
  border-radius: 24rpx;
}

.me-admin-left {
  display: flex;
  align-items: center;
  gap: 20rpx;
}

.me-admin-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 60rpx;
  height: 60rpx;
  color: var(--ym-film);
  background: rgba(196, 111, 63, 0.18);
  border-radius: 16rpx;
}

.me-admin-title {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--ym-film);
}

.me-admin-desc {
  margin-top: 4rpx;
  font-size: 22rpx;
  color: var(--ym-text-sub);
}

.me-admin-arrow {
  color: var(--ym-film);
  font-size: 32rpx;
}

/* 退出登录 */
.me-actions {
  margin-top: 36rpx;
}

:deep(.me-logout-btn) {
  height: 88rpx;
  border-radius: 999rpx;
  color: var(--ym-text-sub);
  border-color: var(--ym-border-light);
}

.me-footer {
  margin-top: 32rpx;
  text-align: center;
  font-size: 22rpx;
  color: var(--ym-text-light);
}
</style>
