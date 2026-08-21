<template>
  <view v-if="accessState === 'active'" class="page" :data-accent="cardAccent">
    <view class="topbar">
      <button type="button" class="crumb-back" @click="goBack">← 返回同学录</button>
      <text class="brand">青春档案馆</text>
    </view>

    <main class="profile-stage">
      <view v-if="profileLoading" class="state-card hero-state" aria-live="polite">
        <text class="state-kicker">MEMBER PROFILE</text>
        <text class="state-title">正在加载个人资料</text>
      </view>
      <view v-else-if="profileError" class="state-card hero-state" role="alert">
        <text class="state-kicker">MEMBER PROFILE</text>
        <text class="state-title">个人资料暂时无法加载</text>
        <text class="state-copy">{{ profileError }}</text>
        <button type="button" class="state-action profile-retry" @click="retryProfile">重新加载资料</button>
      </view>
      <section
        v-else-if="profile"
        class="public-hero"
        :class="cardBackgroundClass"
        :data-background="cardBackground"
        :data-accent="cardAccent"
        :style="heroBackgroundStyle"
      >
        <view class="hero-texture" />
        <view class="hero-deco-line" />
        <view class="hero-inner">
          <view v-if="profile.cardStyle.showAvatar" class="avatar-zone" :class="avatarShapeClass">
            <view class="avatar-ring">
              <image v-if="avatarUrl" class="avatar avatar-img" :src="avatarUrl" mode="aspectFill" />
              <view v-else class="avatar">{{ avatarText }}</view>
            </view>
          </view>
          <view class="hero-info">
            <view class="name-row">
              <text class="name">{{ displayName }}</text>
              <text v-if="profile.cardStyle.showRealNameBadge && profile.realName" class="real-name-badge">
                {{ profile.realName }}
              </text>
            </view>
            <text v-if="profile.cardStyle.showBio && profile.bio" class="bio">{{ profile.bio }}</text>
            <view v-if="heroChips.length" class="chips-row">
              <text v-for="chip in heroChips" :key="chip.key" class="chip" :class="chip.kind">
                {{ chip.value }}
              </text>
            </view>
            <button
              v-if="cityError && profile.cardStyle.showCity && profile.currentCityCode"
              type="button"
              class="city-retry"
              @click="publicProfile.retryCities"
            >
              {{ cityError }} · 重新加载城市
            </button>
          </view>
        </view>
        <view class="hero-foot-bar">
          <text class="hero-caption">由对方主动公开</text>
          <text class="hero-caption accent-caption">青春档案馆 · 成员名片</text>
        </view>
      </section>

      <view v-if="backgroundLoading && profile" class="resource-note" aria-live="polite">
        正在加载名片背景
      </view>
      <view v-else-if="backgroundError && profile" class="resource-note background-error" role="status">
        <text>{{ backgroundError }}，已保留名片内容。</text>
        <button type="button" class="inline-retry background-retry" @click="publicProfile.retryBackground">
          重试背景
        </button>
      </view>

      <view class="public-tabs" aria-label="成员公开资料">
        <button
          v-for="tab in tabs"
          :id="`public-tab-${tab.key}`"
          :key="tab.key"
          type="button"
          class="public-tab"
          :class="{ on: activeTab === tab.key }"
          :data-tab="tab.key"
          :aria-pressed="activeTab === tab.key"
          @click="activeTab = tab.key"
        >
          {{ tab.label }}
        </button>
      </view>

      <section
        v-if="activeTab === 'info'"
        id="public-panel-info"
        class="card detail-card"
      >
        <view class="section-head">
          <view>
            <text class="section-title">基本资料</text>
            <text class="section-subtitle">对方主动公开的信息</text>
          </view>
          <text v-if="profile" class="stamp stamp-blue">已公开</text>
        </view>
        <view v-if="profileLoading" class="section-state" aria-live="polite">正在加载基本资料</view>
        <view v-else-if="profileError" class="section-state error" role="alert">
          <text>{{ profileError }}</text>
          <button type="button" class="state-action profile-retry" @click="retryProfile">重新加载资料</button>
        </view>
        <view v-else-if="infoRows.length" class="info-grid">
          <view v-for="item in infoRows" :key="item.key" class="kv" :class="{ wide: item.wide }">
            <text class="k">{{ item.key }}</text>
            <text class="v">{{ item.value }}</text>
          </view>
        </view>
        <view v-else class="section-state empty">对方暂未公开更多基本资料</view>
      </section>

      <section
        v-else-if="activeTab === 'food'"
        id="public-panel-food"
        class="card detail-card"
      >
        <view class="section-head">
          <view>
            <text class="section-title">蹭饭资料</text>
            <text class="section-subtitle">只展示对方选择公开的位置精度</text>
          </view>
          <text v-if="foodMap" class="stamp stamp-food">{{ foodStatusLabel }}</text>
        </view>
        <view v-if="foodMapLoading" class="section-state" aria-live="polite">正在加载蹭饭资料</view>
        <view v-else-if="foodMapError" class="section-state error" role="alert">
          <text>{{ foodMapError }}</text>
          <button type="button" class="state-action food-map-retry" @click="retryFoodMap">
            重新加载蹭饭资料
          </button>
        </view>
        <view v-else-if="foodMapEmpty" class="section-state empty">
          对方暂未公开蹭饭资料
        </view>
        <view v-else-if="foodMap" class="food-body">
          <view class="food-location">
            <text class="food-location-label">约饭地点</text>
            <text class="food-location-name">{{ foodLocationLabel }}</text>
            <text class="food-location-note">{{ foodPrecisionLabel }}</text>
            <button
              v-if="foodMap.locationPrecision === 'CITY' && cityError"
              type="button"
              class="city-retry food-city-retry"
              @click="retryCities"
            >
              {{ cityError }} · 重新加载城市
            </button>
          </view>
          <view class="food-status">
            <text class="food-label">当前状态</text>
            <text class="food-status-value">{{ foodStatusLabel }}</text>
          </view>
          <view v-if="foodTagLabels.length" class="food-tags">
            <text class="food-label">想吃什么</text>
            <view class="tag-list">
              <text v-for="tag in foodTagLabels" :key="tag" class="food-tag">{{ tag }}</text>
            </view>
          </view>
          <text v-if="foodMap.message" class="food-message">{{ foodMap.message }}</text>
        </view>
        <view v-else class="section-state empty">对方暂未公开蹭饭资料</view>
      </section>

      <section
        v-else
        id="public-panel-contact"
        class="card detail-card"
      >
        <view class="section-head">
          <view>
            <text class="section-title">联系方式</text>
            <text class="section-subtitle">默认脱敏 · 明文按服务端时长清除</text>
          </view>
          <text v-if="publicContacts.length" class="stamp stamp-green">已授权</text>
        </view>
        <view v-if="profileLoading" class="section-state" aria-live="polite">正在加载联系方式</view>
        <view v-else-if="profileError" class="section-state error" role="alert">
          <text>{{ profileError }}</text>
          <button type="button" class="state-action profile-retry" @click="retryProfile">重新加载资料</button>
        </view>
        <view v-else-if="publicContacts.length" class="contact-list">
          <view v-for="contact in publicContacts" :key="profile!.userId + '-' + contact.type" class="contact-row">
            <view class="contact-info">
              <text class="contact-type">{{ contactLabel(contact.type) }}</text>
              <text class="contact-value">{{ publicProfile.revealedValue(contact.type) || contact.maskedValue }}</text>
              <text v-if="publicProfile.revealError(contact.type)" class="contact-error" role="status">
                {{ publicProfile.revealError(contact.type) }}
              </text>
            </view>
            <button
              type="button"
              class="reveal-btn"
              :class="{ counting: publicProfile.revealRemaining(contact.type) > 0 || publicProfile.revealLoading(contact.type) }"
              :disabled="publicProfile.revealRemaining(contact.type) > 0 || publicProfile.revealLoading(contact.type)"
              @click="revealContact(contact.type)"
            >
              {{ revealButtonLabel(contact.type) }}
            </button>
          </view>
          <text class="contact-hint">
            联系方式由对方主动公开。联系前请说明来意，并尊重对方的时间边界。
          </text>
        </view>
        <view v-else class="section-state empty">对方暂未公开联系方式</view>
      </section>
    </main>
  </view>
  <YmPageAccessState v-else :state="accessState" @retry="retryPageAccess" />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import YmPageAccessState from '@/components/ym-page-access-state/ym-page-access-state.vue'
import { useActivePageAccess } from '@/modules/auth/page-access'
import { getStatusLabel } from '@/modules/classmates/config'
import { AVAILABILITY_STATUS_CONFIG, FOOD_TAG_CONFIG } from '@/modules/food-map/config'
import { getContactTypeLabel } from '@/modules/profile/contact-type'
import { usePublicProfile } from '@/modules/profile/use-public-profile'
import { ymToast } from '@/modules/feedback/use-feedback'
import { useAuthStore } from '@/stores/auth'
import { navigateBackOrFallback } from '@/utils/navigation'
import type { ContactType } from '@/types'

type TabKey = 'info' | 'food' | 'contact'

const tabs: Array<{ key: TabKey; label: string }> = [
  { key: 'info', label: '基本资料' },
  { key: 'food', label: '蹭饭资料' },
  { key: 'contact', label: '联系方式' },
]

const activeTab = ref<TabKey>('info')
const publicProfile = usePublicProfile()
const {
  profile,
  profileLoading,
  profileError,
  foodMap,
  foodMapLoading,
  foodMapError,
  foodMapEmpty,
  backgroundUrl,
  backgroundLoading,
  backgroundError,
  avatarUrl,
  cityName,
  cityError,
} = publicProfile
const authStore = useAuthStore()
const { accessState, initialize: initializePageAccess, retry: retryPageAccess } = useActivePageAccess(authStore, {
  reLaunch: uni.reLaunch,
  showToast: ymToast,
})

const displayName = computed(() => profile.value?.nickname || profile.value?.realName || '同学')
const avatarText = computed(() => displayName.value.charAt(0) || '同')
const statusLabel = computed(() => getStatusLabel(profile.value?.currentStatus ?? undefined))
const cardBackground = computed(() => profile.value?.cardStyle.background.toLowerCase() ?? 'grain')
const cardAccent = computed(() => profile.value?.cardStyle.accent.toLowerCase() ?? 'default')
const cardBackgroundClass = computed(() => `bg-${cardBackground.value}`)
const avatarShapeClass = computed(() => (
  profile.value?.cardStyle.avatarShape === 'SQUIRCLE' ? 'avatar-squircle' : 'avatar-circle'
))
const heroBackgroundStyle = computed(() => (
  backgroundUrl.value ? { backgroundImage: `url("${backgroundUrl.value}")` } : {}
))
const heroChips = computed(() => {
  const value = profile.value
  if (!value) return []
  return [
    value.cardStyle.showCity && value.currentCityCode && cityName.value
      ? { key: 'city', kind: 'city', value: cityName.value }
      : null,
    value.cardStyle.showGraduationYear && value.graduationYear
      ? { key: 'year', kind: 'year', value: `${value.graduationYear} 届` }
      : null,
    value.cardStyle.showClassName && value.className
      ? { key: 'class', kind: 'class', value: value.className }
      : null,
    value.cardStyle.showCurrentStatus && statusLabel.value
      ? { key: 'status', kind: 'status', value: statusLabel.value }
      : null,
  ].filter((item): item is { key: string; kind: string; value: string } => item !== null)
})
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
    value.bio ? { key: '一句话介绍', value: value.bio, wide: true } : null,
  ].filter((item): item is { key: string; value: string; wide?: boolean } => item !== null)
})
const publicContacts = computed(() => profile.value?.contacts.filter(contact => contact.visibleToActiveUsers) ?? [])
const foodStatusLabel = computed(() => (
  foodMap.value ? AVAILABILITY_STATUS_CONFIG[foodMap.value.availabilityStatus].label : ''
))
const foodTagLabels = computed(() => (
  foodMap.value?.foodTags.map(tag => FOOD_TAG_CONFIG[tag].label) ?? []
))
const foodLocationLabel = computed(() => {
  const value = foodMap.value
  if (!value) return ''
  return value.locationText || publicProfile.cityNameFor(value.cityCode) || '城市信息暂不可用'
})
const foodPrecisionLabel = computed(() => {
  const precision = foodMap.value?.locationPrecision
  if (precision === 'PRECISE') return '对方选择公开的地点'
  if (precision === 'DISTRICT') return '对方选择公开的区县'
  return '对方选择公开的城市'
})

function goBack() {
  navigateBackOrFallback('/pages/classmates/index')
}

function contactLabel(type: ContactType) {
  return getContactTypeLabel(type)
}

function revealButtonLabel(type: ContactType) {
  if (publicProfile.revealLoading(type)) return '读取中'
  const remaining = publicProfile.revealRemaining(type)
  return remaining > 0 ? `${remaining}s` : '查看明文'
}

function revealContact(contactType: ContactType) {
  if (publicProfile.revealRemaining(contactType) > 0 || publicProfile.revealLoading(contactType)) {
    return Promise.resolve(false)
  }
  return publicProfile.reveal(contactType)
}

function retryProfile() {
  return publicProfile.retryProfile()
}

function retryFoodMap() {
  return publicProfile.retryFoodMap()
}

function retryCities() {
  return publicProfile.retryCities()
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

onMounted(() => initializePageAccess(() => publicProfile.load(readRouteUserId())))
onBeforeUnmount(() => publicProfile.cleanup())
</script>

<style lang="scss" scoped>
.page {
  --ym-accent: var(--ym-primary);
  --ym-accent-light: var(--ym-primary-light);
  min-height: 100vh;
  color: var(--ym-text-main);
  background:
    radial-gradient(50% 35% at 12% 0%, #efe6d6 0%, transparent 55%),
    radial-gradient(40% 45% at 100% 100%, #e7dcc9 0%, transparent 50%),
    linear-gradient(165deg, #ece3d3, #ddd0bb);
}
.page[data-accent='film'] { --ym-accent: var(--ym-film); --ym-accent-light: #f6e4d6; }
.page[data-accent='blue'] { --ym-accent: var(--ym-campus-blue); --ym-accent-light: #e2eaf0; }
.page[data-accent='green'] { --ym-accent: var(--ym-campus-green); --ym-accent-light: #e8efe4; }
.topbar { min-height: 52px; padding: 0 28px; display: flex; align-items: center; justify-content: space-between; background: rgba(248, 245, 239, 0.82); backdrop-filter: blur(18px); border-bottom: 1px solid var(--ym-border-light); }
.crumb-back, .state-action, .inline-retry, .public-tab, .reveal-btn, .city-retry { width: auto; margin: 0; font-family: inherit; line-height: normal; box-sizing: border-box; }
.crumb-back::after, .state-action::after, .inline-retry::after, .public-tab::after, .reveal-btn::after, .city-retry::after { border: 0; }
.crumb-back { min-height: 44px; padding: 6px 13px; border: 1px solid rgba(139, 94, 60, 0.12); border-radius: 999px; background: rgba(255, 253, 248, 0.58); color: var(--ym-text-sub); font-size: 12px; }
.brand, .name, .section-title, .food-location-name { font-family: var(--display); font-weight: 700; }
.brand { font-size: 15px; }
.profile-stage { width: min(800px, calc(100% - 32px)); margin: 0 auto; padding: 24px 0 40px; display: flex; flex-direction: column; gap: 14px; }
.card, .state-card { padding: 22px 24px; border-radius: 20px; background: var(--ym-paper); border: 1px solid rgba(139, 94, 60, 0.1); box-shadow: 0 12px 32px -16px rgba(55, 42, 28, 0.2); }
.state-card, .section-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; text-align: center; }
.hero-state { min-height: 170px; }
.state-kicker { color: var(--ym-text-light); font-family: var(--mono); font-size: 9px; letter-spacing: 0.12em; }
.state-title { font-size: 18px; font-weight: 700; }
.state-copy, .section-subtitle, .bio, .contact-hint, .food-location-note { color: var(--ym-text-sub); line-height: 1.65; }
.state-action { min-height: 44px; padding: 9px 16px; border: 0; border-radius: 999px; background: var(--ym-primary); color: #fff; font-size: 12px; font-weight: 600; }
.public-hero { position: relative; overflow: hidden; border-radius: 20px; background: linear-gradient(165deg, rgba(255, 253, 248, 0.98), rgba(248, 242, 232, 0.94)); background-position: center; background-size: cover; border: 1px solid rgba(139, 94, 60, 0.1); box-shadow: 0 20px 60px rgba(75, 58, 39, 0.1); }
.public-hero::before { content: ''; position: absolute; inset: 0; background: linear-gradient(90deg, rgba(255, 253, 248, 0.95), rgba(255, 253, 248, 0.64)); pointer-events: none; }
.hero-texture { position: absolute; inset: 0; opacity: 0.35; background-image: radial-gradient(circle at 2px 2px, rgba(139, 94, 60, 0.045) 1px, transparent 0); background-size: 16px 16px; pointer-events: none; }
.bg-contour .hero-texture { opacity: 0.5; background-image: repeating-linear-gradient(0deg, transparent 0 14px, rgba(139, 94, 60, 0.08) 14px 15px), repeating-linear-gradient(90deg, transparent 0 22px, rgba(139, 94, 60, 0.05) 22px 23px); }
.bg-blueprint { background-color: #e7edf1; background-image: linear-gradient(145deg, #eef2f5, #dde6ec); }
.bg-blueprint .hero-texture { opacity: 0.6; background-image: linear-gradient(rgba(79, 111, 143, 0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(79, 111, 143, 0.1) 1px, transparent 1px); background-size: 18px 18px; }
.bg-campus { background-color: #e7eee3; background-image: linear-gradient(145deg, #f1f4ee, #e4ecdf); }
.bg-warm { background-color: #f7e4d2; background-image: linear-gradient(145deg, #fbeee2, #f3dac4); }
.bg-filmstrip .hero-texture { background-image: repeating-linear-gradient(90deg, rgba(47, 42, 37, 0.12) 0 8px, transparent 8px 18px); background-size: auto 12px; background-repeat: repeat-x; background-position: bottom; }
.hero-deco-line { position: relative; z-index: 2; height: 3px; background: linear-gradient(90deg, transparent, var(--ym-accent), var(--ym-film), var(--ym-accent), transparent); opacity: 0.35; }
.hero-inner { position: relative; z-index: 2; display: flex; align-items: center; gap: 24px; padding: 25px 28px 20px; }
.avatar-zone { flex: 0 0 auto; }
.avatar-ring { position: relative; width: 96px; height: 96px; display: flex; align-items: center; justify-content: center; }
.avatar-ring::before { content: ''; position: absolute; inset: -8px; border: 1.6px dashed color-mix(in srgb, var(--ym-accent) 28%, transparent); border-radius: 50%; animation: rotate-slow 48s linear infinite; }
.avatar { width: 82px; height: 82px; border-radius: 50%; display: flex; align-items: center; justify-content: center; object-fit: cover; background: linear-gradient(145deg, var(--ym-accent), #2f2a25); border: 3.5px solid var(--ym-paper); box-shadow: 0 8px 24px -4px rgba(55, 42, 28, 0.35); color: #fff; font-family: var(--display); font-size: 32px; font-weight: 700; }
.avatar-squircle .avatar { border-radius: 22px; }
.hero-info { flex: 1; min-width: 0; }
.name-row, .chips-row, .section-head, .contact-row, .hero-foot-bar { display: flex; align-items: center; }
.name-row { gap: 10px; flex-wrap: wrap; }
.name { font-size: 25px; line-height: 1.2; }
.real-name-badge { padding: 3px 9px; border-radius: 999px; color: var(--ym-accent); background: var(--ym-accent-light); font-size: 11px; font-weight: 600; }
.bio { display: block; margin-top: 8px; padding-left: 13px; border-left: 2px solid var(--ym-accent-light); font-size: 12.5px; font-style: italic; }
.chips-row { flex-wrap: wrap; gap: 7px; margin-top: 12px; }
.chip { padding: 4px 10px; border: 1px solid rgba(139, 94, 60, 0.1); border-radius: 999px; background: rgba(255, 253, 248, 0.82); color: var(--ym-text-sub); font-size: 10.5px; font-weight: 600; }
.chip.city { color: #9f512d; background: rgba(196, 111, 63, 0.08); }
.chip.class { color: var(--ym-campus-blue); background: rgba(79, 111, 143, 0.08); }
.chip.status { color: #4f7049; background: rgba(111, 139, 104, 0.1); }
.city-retry { min-height: 44px; padding: 8px 0; border: 0; background: transparent; color: var(--ym-primary); font-size: 11px; text-align: left; }
.hero-foot-bar { position: relative; z-index: 2; justify-content: space-between; gap: 12px; margin: 0 20px 15px; }
.hero-caption { padding: 4px 10px; border: 1px solid rgba(139, 94, 60, 0.1); border-radius: 999px; background: rgba(251, 250, 247, 0.75); color: var(--ym-text-light); font-family: var(--mono); font-size: 9px; }
.accent-caption { color: var(--ym-accent); }
.resource-note { display: flex; align-items: center; justify-content: center; gap: 12px; padding: 9px 14px; border: 1px solid rgba(79, 111, 143, 0.16); border-radius: 12px; background: rgba(79, 111, 143, 0.06); color: var(--ym-text-sub); font-size: 11px; }
.background-error { border-color: rgba(196, 111, 63, 0.2); background: rgba(196, 111, 63, 0.06); }
.inline-retry { min-height: 44px; padding: 7px 11px; border: 1px solid var(--ym-primary); border-radius: 9px; background: transparent; color: var(--ym-primary); font-size: 11px; }
.public-tabs { display: flex; gap: 4px; padding: 5px; border: 1px solid rgba(139, 94, 60, 0.1); border-radius: 16px; background: var(--ym-paper); box-shadow: 0 10px 24px -18px rgba(55, 42, 28, 0.28); }
.public-tab { flex: 1; min-height: 44px; padding: 10px 16px; border: 0; border-radius: 12px; background: transparent; color: var(--ym-text-sub); font-size: 13px; font-weight: 600; }
.public-tab.on { background: var(--ym-primary); color: #fff; box-shadow: 0 4px 14px -3px rgba(139, 94, 60, 0.42); }
.section-head { justify-content: space-between; gap: 16px; margin-bottom: 16px; padding-bottom: 14px; border-bottom: 1px solid rgba(139, 94, 60, 0.1); }
.section-title, .section-subtitle { display: block; }
.section-title { font-size: 17px; }
.section-subtitle { margin-top: 3px; font-size: 10px; }
.stamp { flex: 0 0 auto; padding: 5px 10px; border: 1.5px dashed currentColor; border-radius: 8px; background: rgba(255, 253, 248, 0.75); font-family: var(--display); font-size: 10px; font-weight: 700; transform: rotate(-2deg); }
.stamp-blue { color: var(--ym-campus-blue); }
.stamp-food { color: #a9542f; }
.stamp-green { color: #4f7049; }
.section-state { min-height: 180px; color: var(--ym-text-sub); font-size: 12px; }
.section-state.error { color: #a9473b; }
.section-state.empty { color: var(--ym-text-light); }
.info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 28px; }
.kv { display: flex; align-items: flex-start; gap: 12px; padding: 11px 0; border-bottom: 1px dashed rgba(139, 94, 60, 0.1); }
.kv.wide { grid-column: 1 / -1; }
.k { width: 76px; flex: 0 0 auto; color: var(--ym-text-light); font-size: 10px; font-weight: 700; letter-spacing: 0.05em; }
.v { min-width: 0; color: var(--ym-text-main); font-size: 13px; line-height: 1.5; word-break: break-word; }
.food-body { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.food-location { display: flex; flex-direction: column; gap: 4px; padding: 16px; border: 1px solid rgba(139, 94, 60, 0.1); border-radius: 13px; background: linear-gradient(135deg, rgba(244, 232, 216, 0.62), rgba(255, 253, 248, 0.35)); }
.food-location-label, .food-label { color: var(--ym-text-light); font-size: 10px; font-weight: 700; letter-spacing: 0.08em; }
.food-location-name { font-size: 18px; }
.food-location-note { font-size: 10px; }
.food-status { display: flex; flex-direction: column; gap: 10px; padding: 16px; }
.food-status-value { color: #9f512d; font-size: 13px; font-weight: 700; }
.food-tags { grid-column: 1 / -1; }
.tag-list { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 9px; }
.food-tag { padding: 5px 12px; border: 1px solid rgba(196, 111, 63, 0.2); border-radius: 999px; background: rgba(196, 111, 63, 0.1); color: #9f512d; font-size: 11.5px; }
.food-message { grid-column: 1 / -1; padding: 16px 18px; border: 1px solid rgba(139, 94, 60, 0.1); border-radius: 13px; background: var(--ym-bg-soft); color: var(--ym-text-sub); font-size: 12.5px; font-style: italic; line-height: 1.75; }
.contact-list { display: flex; flex-direction: column; gap: 12px; }
.contact-row { justify-content: space-between; gap: 16px; padding: 15px 16px; border: 1px solid rgba(139, 94, 60, 0.1); border-radius: 13px; background: var(--ym-bg-soft); }
.contact-info { min-width: 0; }
.contact-type, .contact-value, .contact-error { display: block; }
.contact-type { font-size: 12px; font-weight: 700; }
.contact-value { margin-top: 4px; color: var(--ym-text-sub); font-family: var(--mono); font-size: 12px; word-break: break-all; }
.contact-error { margin-top: 5px; color: #a9473b; font-size: 11px; }
.reveal-btn { min-height: 44px; padding: 8px 16px; border: 1px solid var(--ym-primary); border-radius: 999px; background: var(--ym-paper); color: var(--ym-primary); font-size: 12px; font-weight: 600; }
.reveal-btn.counting { border-color: var(--ym-campus-green); background: var(--ym-campus-green); color: #fff; }
.contact-hint { display: block; padding: 13px 15px; border: 1px solid rgba(79, 111, 143, 0.14); border-radius: 12px; background: rgba(79, 111, 143, 0.06); font-size: 11.5px; }
.crumb-back:focus-visible, .state-action:focus-visible, .inline-retry:focus-visible, .public-tab:focus-visible, .reveal-btn:focus-visible, .city-retry:focus-visible { outline: 3px solid var(--ym-campus-blue); outline-offset: 2px; }
@keyframes rotate-slow { to { transform: rotate(360deg); } }
@media (max-width: 620px) {
  .topbar { padding: 0 16px; }
  .profile-stage { width: min(100% - 24px, 800px); padding-top: 16px; }
  .hero-inner { align-items: flex-start; gap: 18px; padding: 22px 18px 18px; }
  .avatar-ring { width: 74px; height: 74px; }
  .avatar { width: 66px; height: 66px; font-size: 26px; }
  .name { font-size: 21px; }
  .hero-foot-bar { align-items: flex-start; flex-direction: column; }
  .public-tab { padding-inline: 8px; font-size: 12px; }
  .card, .state-card { padding: 20px 18px; }
  .info-grid, .food-body { grid-template-columns: 1fr; }
  .kv.wide, .food-tags, .food-message { grid-column: auto; }
  .contact-row { align-items: flex-start; }
}
@media (max-width: 410px) {
  .hero-inner { flex-direction: column; }
  .hero-caption:last-child { display: none; }
  .public-tabs { gap: 2px; }
  .public-tab { padding-inline: 4px; font-size: 11px; }
  .contact-row { flex-direction: column; }
  .reveal-btn { align-self: stretch; }
}
@media (prefers-reduced-motion: reduce) {
  .avatar-ring::before { animation: none; }
  *, *::before, *::after { scroll-behavior: auto !important; transition-duration: 0.01ms !important; }
}
</style>
