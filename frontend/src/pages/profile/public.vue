<template>
  <view v-if="accessState === 'active'" class="page">
    <view class="topbar">
      <view class="crumb-back" @tap="goBack">← 返回同学录</view>
      <text class="brand">青春档案馆</text>
    </view>

    <main class="profile-stage">
      <view v-if="loading" class="state-card">
        <text class="state-title">正在加载个人资料</text>
      </view>
      <view v-else-if="error" class="state-card">
        <text class="state-title">个人资料暂时无法加载</text>
        <text class="state-copy">{{ error }}</text>
        <view class="state-action" @tap="retryProfile">重新加载</view>
      </view>
      <template v-else-if="profile">
        <section class="public-hero card">
          <view class="hero-inner">
            <view class="avatar-ring">
              <image v-if="avatarUrl" class="avatar avatar-img" :src="avatarUrl" mode="aspectFill" />
              <view v-else class="avatar">{{ avatarText }}</view>
            </view>
            <view class="hero-info">
              <view class="name-row">
                <text class="name">{{ displayName }}</text>
                <text v-if="profile.realName" class="real-name-badge">{{ profile.realName }}</text>
              </view>
              <text v-if="profile.bio" class="bio">{{ profile.bio }}</text>
              <view class="chips-row">
                <text v-if="profile.currentCityCode" class="chip">{{ cityName || '城市信息暂不可用' }}</text>
                <text v-if="profile.graduationYear" class="chip">{{ profile.graduationYear }} 届</text>
                <text v-if="profile.className" class="chip">{{ profile.className }}</text>
                <text v-if="statusLabel" class="chip">{{ statusLabel }}</text>
              </view>
              <text v-if="cityError" class="city-retry" @tap="publicProfile.retryCities">{{ cityError }} · 重新加载城市</text>
            </view>
          </view>
        </section>

        <view class="public-tabs">
          <view class="public-tab" :class="{ on: activeTab === 'info' }" @tap="activeTab = 'info'">基本资料</view>
          <view class="public-tab" :class="{ on: activeTab === 'contact' }" @tap="activeTab = 'contact'">联系方式</view>
        </view>

        <view v-if="activeTab === 'info'" class="card detail-card">
          <text class="section-title">对方主动公开的信息</text>
          <view class="info-grid">
            <view v-for="item in infoRows" :key="item.key" class="kv">
              <text class="k">{{ item.key }}</text>
              <text class="v">{{ item.value }}</text>
            </view>
          </view>
        </view>

        <view v-else class="card detail-card">
          <text class="section-title">联系方式</text>
          <view v-if="profile.contacts.length" class="contact-list">
            <view v-for="contact in profile.contacts" :key="profile.userId + '-' + contact.type" class="contact-row">
              <view class="contact-info">
                <text class="contact-type">{{ contactLabel(contact.type) }}</text>
                <text class="contact-value">{{ publicProfile.revealedValue(contact.type) || contact.maskedValue }}</text>
                <text v-if="publicProfile.revealError(contact.type)" class="contact-error">{{ publicProfile.revealError(contact.type) }}</text>
              </view>
              <view class="reveal-btn" :class="{ counting: publicProfile.revealRemaining(contact.type) > 0 || publicProfile.revealLoading(contact.type) }" @tap="revealContact(contact.type)">
                {{ publicProfile.revealLoading(contact.type) ? '读取中' : publicProfile.revealRemaining(contact.type) > 0 ? `${publicProfile.revealRemaining(contact.type)}s` : '查看明文' }}
              </view>
            </view>
          </view>
          <view v-else class="contact-empty">对方暂未公开联系方式</view>
          <text class="contact-hint">联系方式由对方主动公开，明文会按服务端指定时长自动清除，最长展示 60 秒。</text>
        </view>
      </template>
    </main>
  </view>
  <YmPageAccessState v-else :state="accessState" @retry="retryPageAccess" />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import YmPageAccessState from '@/components/ym-page-access-state/ym-page-access-state.vue'
import { useActivePageAccess } from '@/modules/auth/page-access'
import { getStatusLabel } from '@/modules/classmates/config'
import { getContactTypeLabel } from '@/modules/profile/contact-type'
import { usePublicProfile } from '@/modules/profile/use-public-profile'
import { ymToast } from '@/modules/feedback/use-feedback'
import { useAuthStore } from '@/stores/auth'
import { navigateBackOrFallback } from '@/utils/navigation'
import type { ContactType } from '@/types'

type TabKey = 'info' | 'contact'

const activeTab = ref<TabKey>('info')
const publicProfile = usePublicProfile()
const { profile, loading, error, avatarUrl, cityName, cityError } = publicProfile
const authStore = useAuthStore()
const { accessState, initialize: initializePageAccess, retry: retryPageAccess } = useActivePageAccess(authStore, {
  reLaunch: uni.reLaunch,
  showToast: ymToast,
})

const displayName = computed(() => profile.value?.nickname || profile.value?.realName || '同学')
const avatarText = computed(() => displayName.value.charAt(0) || '同')
const statusLabel = computed(() => getStatusLabel(profile.value?.currentStatus ?? undefined))
const infoRows = computed(() => {
  const value = profile.value
  if (!value) return []
  return [
    value.nickname ? { key: '昵称', value: value.nickname } : null,
    value.realName ? { key: '真实姓名', value: value.realName } : null,
    value.graduationYear ? { key: '毕业年份', value: `${value.graduationYear}` } : null,
    value.className ? { key: '班级', value: value.className } : null,
    value.major ? { key: '专业', value: value.major } : null,
    value.currentCityCode && cityName.value ? { key: '当前城市', value: cityName.value } : null,
    statusLabel.value ? { key: '当前状态', value: statusLabel.value } : null,
    value.bio ? { key: '一句话介绍', value: value.bio } : null,
  ].filter((item): item is { key: string; value: string } => item !== null)
})

function goBack() {
  navigateBackOrFallback('/pages/classmates/index')
}

function contactLabel(type: ContactType) {
  return getContactTypeLabel(type)
}

function revealContact(contactType: ContactType) {
  if (publicProfile.revealRemaining(contactType) > 0 || publicProfile.revealLoading(contactType)) return Promise.resolve(false)
  return publicProfile.reveal(contactType)
}

function retryProfile() {
  return publicProfile.retry()
}

function readRouteUserId() {
  const pages = getCurrentPages()
  const current = pages[pages.length - 1] as { options?: { userId?: string } } | undefined
  const encoded = current?.options?.userId
  if (!encoded) return ''
  try {
    return decodeURIComponent(encoded)
  } catch {
    return ''
  }
}

onMounted(() => initializePageAccess(() => {
  const userId = readRouteUserId()
  return publicProfile.load(userId)
}))

onBeforeUnmount(() => publicProfile.cleanup())
</script>

<style lang="scss" scoped>
.page { min-height: 100vh; color: var(--ym-text-main); background: linear-gradient(165deg, #ece3d3, #ddd0bb); }
.topbar { height: 52px; padding: 0 28px; display: flex; align-items: center; justify-content: space-between; background: rgba(248, 245, 239, 0.82); border-bottom: 1px solid var(--ym-border-light); }
.crumb-back { cursor: pointer; color: var(--ym-text-sub); font-size: 13px; }
.brand, .name, .section-title { font-family: var(--display); font-weight: 700; }
.profile-stage { width: min(800px, calc(100% - 32px)); margin: 0 auto; padding: 24px 0 40px; display: flex; flex-direction: column; gap: 16px; }
.card, .state-card { padding: 24px; border-radius: 20px; background: var(--ym-paper); border: 1px solid var(--ym-border-light); box-shadow: 0 12px 32px -16px rgba(55, 42, 28, 0.2); }
.state-card { display: flex; flex-direction: column; align-items: center; gap: 12px; text-align: center; }
.state-title { font-size: 18px; font-weight: 700; }
.state-copy, .bio, .contact-hint { color: var(--ym-text-sub); line-height: 1.7; }
.state-action, .reveal-btn { padding: 8px 16px; border-radius: 999px; background: var(--ym-primary); color: #fff; cursor: pointer; }
.hero-inner { display: flex; align-items: center; gap: 24px; }
.avatar-ring { flex: 0 0 auto; }
.avatar { width: 88px; height: 88px; border-radius: 50%; display: flex; align-items: center; justify-content: center; object-fit: cover; background: var(--ym-primary); color: #fff; font-size: 32px; }
.hero-info { min-width: 0; }
.name-row, .chips-row, .public-tabs, .contact-row { display: flex; align-items: center; }
.name-row { gap: 10px; }
.name { font-size: 26px; }
.real-name-badge, .chip { padding: 4px 10px; border-radius: 999px; color: var(--ym-primary); background: var(--ym-primary-light); }
.bio { display: block; margin-top: 8px; }
.chips-row { flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.chip { font-size: 12px; }
.public-tabs { padding: 5px; gap: 4px; border-radius: 15px; background: var(--ym-paper); }
.public-tab { flex: 1; padding: 10px; text-align: center; border-radius: 11px; cursor: pointer; }
.public-tab.on { color: #fff; background: var(--ym-primary); }
.section-title { display: block; margin-bottom: 16px; font-size: 17px; }
.info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 24px; }
.kv { padding: 12px 0; border-bottom: 1px dashed var(--ym-border-light); }
.k { display: block; color: var(--ym-text-light); font-size: 11px; }
.v { display: block; margin-top: 4px; }
.contact-list { display: flex; flex-direction: column; gap: 12px; }
.contact-row { justify-content: space-between; gap: 16px; padding: 15px; border-radius: 13px; background: var(--ym-bg-soft); }
.contact-info { min-width: 0; }
.contact-type, .contact-value, .contact-error { display: block; }
.contact-type { font-weight: 700; }
.contact-value { margin-top: 4px; word-break: break-all; color: var(--ym-text-sub); }
.contact-error { margin-top: 5px; color: #b5483b; font-size: 11px; }
.city-retry { display: block; margin-top: 9px; color: var(--ym-primary); font-size: 11px; cursor: pointer; }
.reveal-btn.counting { background: var(--ym-campus-green); }
.contact-empty { padding: 18px; text-align: center; color: var(--ym-text-sub); }
.contact-hint { display: block; margin-top: 16px; font-size: 12px; }
@media (max-width: 620px) { .topbar { padding: 0 16px; } .hero-inner { align-items: flex-start; } .info-grid { grid-template-columns: 1fr; } .contact-row { align-items: flex-start; } }
</style>
