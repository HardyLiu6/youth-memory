<template>
  <view class="page">
    <YmTopnav
      v-if="accessState === 'active'"
      active="dashboard"
      :loaded-profile="dashboard.profile.value"
    />

    <view v-if="accessState === 'checking'" class="access-state">
      <text class="access-title">正在确认账号状态</text>
    </view>
    <view v-else-if="accessState === 'unavailable'" class="access-state">
      <text class="access-title">账号当前不可用，请联系管理员</text>
      <button type="button" class="btn-q" role="button" tabindex="0" @click="go('/pages/auth/index?view=login')" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">返回登录</button>
    </view>
    <view v-else-if="accessState === 'error'" class="access-state">
      <text class="access-title">暂时无法加载账号状态，请稍后重试</text>
      <button type="button" class="btn-q primary" role="button" tabindex="0" @click="initializeDashboard" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">重新加载</button>
    </view>
    <view v-else-if="accessState === 'unauthenticated'" class="access-state">
      <text class="access-title">请登录后进入档案馆</text>
    </view>

    <main v-else-if="accessState === 'active'" class="screen">
      <header class="dash-welcome">
        <h1 class="greet">{{ dashboard.displayName.value }}，欢迎回来</h1>
        <view class="meta">
          <text>{{ todayText }}</text>
          <view class="sep" />
          <view v-if="dashboard.citiesLoading.value || dashboard.profileLoading.value" class="city-dependency" aria-live="polite">
            <text>正在加载当前城市</text>
          </view>
          <view v-else-if="dashboard.citiesError.value" class="city-dependency error" aria-live="polite">
            <text>{{ dashboard.citiesError.value }}</text>
            <button type="button" class="inline-retry" role="button" tabindex="0" @click="dashboard.retryCities" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">重试</button>
          </view>
          <view v-else-if="dashboard.profileError.value" class="city-dependency error" aria-live="polite">
            <text>当前城市暂时不可用</text>
            <button type="button" class="inline-retry" role="button" tabindex="0" @click="dashboard.retryProfile" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">重试</button>
          </view>
          <view v-else class="city-chip" :class="{ muted: !dashboard.profileCityName.value }">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>
            <text>{{ dashboard.profileCityName.value || '未设置城市' }}</text>
          </view>
        </view>
      </header>

      <view class="dash-grid primary-grid">
        <section class="card dash-fm" aria-labelledby="food-map-title">
          <view class="fm-head">
            <h2 id="food-map-title" class="section-title">我的蹭饭状态</h2>
            <view class="fm-toggle">
              <text>{{ mapStateLabel }}</text>
              <button
                type="button"
                class="switch"
                :class="{ on: mapSwitchChecked }"
                role="switch"
                :tabindex="mapSwitchDisabled ? -1 : 0"
                :aria-checked="mapSwitchChecked"
                :aria-disabled="mapSwitchDisabled"
                :aria-label="mapSwitchAriaLabel"
                :disabled="mapSwitchDisabled"
                @click="onToggleMap"
                @keydown.enter.prevent="onToggleMap"
                @keydown.space.prevent="onToggleMap"
              >
                <view class="switch-track" aria-hidden="true" />
              </button>
            </view>
          </view>

          <view v-if="dashboard.optionsLoading.value" class="dependency-state" aria-live="polite">
            <text>正在加载地图隐私说明</text>
          </view>
          <view v-else-if="dashboard.optionsError.value" class="dependency-state error" aria-live="polite">
            <text>{{ dashboard.optionsError.value }}，开启展示暂不可用。</text>
            <button type="button" class="text-action" role="button" tabindex="0" @click="dashboard.retryOptions" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">重新加载隐私说明</button>
          </view>

          <view v-if="dashboard.mapLoading.value" class="section-state compact" aria-live="polite">
            <text>正在加载蹭饭资料</text>
          </view>
          <view v-else-if="dashboard.mapError.value" class="section-state compact error" aria-live="polite">
            <text>{{ dashboard.mapError.value }}</text>
            <button type="button" class="text-action" role="button" tabindex="0" @click="dashboard.retryMapProfile" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">重新加载</button>
          </view>
          <template v-else-if="dashboard.isMapComplete.value && dashboard.mapProfile.value">
            <view class="fm-body">
              <view class="fm-status">
                <view class="badge" :style="{ background: statusDot }">饭</view>
              </view>
              <view class="fm-info">
                <text class="city">{{ dashboard.mapCityName.value || '城市待同步' }}</text>
                <text class="st">{{ statusLabel }}</text>
                <view class="tags">
                  <text v-for="tag in tagLabels" :key="tag" class="tag">{{ tag }}</text>
                  <text v-if="tagLabels.length === 0" class="tag quiet">暂未选择偏好</text>
                </view>
              </view>
            </view>
            <text class="fm-msg">{{ dashboard.mapProfile.value.message || '还没有写蹭饭留言。' }}</text>
            <text v-if="dashboard.visibilityError.value" class="inline-error" aria-live="polite">
              {{ dashboard.visibilityError.value }}
            </text>
            <view class="fm-quick">
              <button type="button" class="btn-q primary" role="button" tabindex="0" @click="goProfile('foodmap')" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">编辑蹭饭资料</button>
              <button type="button" class="btn-q" role="button" tabindex="0" @click="go('/pages/food-map/index')" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">查看地图</button>
            </view>
          </template>
          <view v-else class="section-state empty">
            <view class="empty-ic">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>
            </view>
            <text class="empty-title">无法展示</text>
            <text class="empty-copy">补全城市和约饭状态后，就能选择是否出现在蹭饭地图。</text>
            <button type="button" class="btn-q primary fit" role="button" tabindex="0" @click="explainIncompleteMap" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">补全蹭饭资料</button>
          </view>
        </section>

        <section class="card dash-quick" aria-labelledby="quick-title">
          <h2 id="quick-title" class="section-title">快捷入口</h2>
          <view class="qk-grid">
            <button type="button" class="qk-item" role="button" tabindex="0" @click="goProfile('info')" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">
              <view class="qk-ic" style="background:var(--ym-primary)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="3.6"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg></view>
              <view class="qk-tx"><text class="qk-b">个人资料</text><text class="qk-s">昵称 · 班级 · 简介</text></view>
            </button>
            <button type="button" class="qk-item" role="button" tabindex="0" @click="go('/pages/food-map/index')" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">
              <view class="qk-ic" style="background:var(--ym-film)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg></view>
              <view class="qk-tx"><text class="qk-b">蹭饭地图</text><text class="qk-s">看看谁在哪座城</text></view>
            </button>
            <button type="button" class="qk-item" role="button" tabindex="0" @click="go('/pages/classmates/index')" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">
              <view class="qk-ic" style="background:var(--ym-campus-blue)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg></view>
              <view class="qk-tx"><text class="qk-b">同学录</text><text class="qk-s">按姓名 · 班级查找</text></view>
            </button>
            <button type="button" class="qk-item" role="button" tabindex="0" @click="goSettings('visibility')" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">
              <view class="qk-ic" style="background:var(--ym-campus-green)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/><path d="M9 12l2 2 4-4"/></svg></view>
              <view class="qk-tx"><text class="qk-b">隐私设置</text><text class="qk-s">展示开关一览</text></view>
            </button>
          </view>
        </section>
      </view>

      <section class="card dash-nearby" aria-labelledby="nearby-title">
        <view class="section-head">
          <h2 id="nearby-title" class="section-title">同城可约饭同学</h2>
          <button
            v-if="dashboard.mapCityCode.value && dashboard.memberTotal.value !== 0"
            type="button"
            class="text-action"
            role="button"
            tabindex="0"
            @click="goCityMembers"
            @keydown.enter.prevent="activateButton"
            @keydown.space.prevent="activateButton"
          >
            查看全部 {{ dashboard.memberTotal.value }} 位 ›
          </button>
        </view>
        <view v-if="dashboard.membersLoading.value || dashboard.mapLoading.value || dashboard.profileLoading.value" class="section-state" aria-live="polite">
          <text>正在加载同城同学</text>
        </view>
        <view v-else-if="dashboard.citiesLoading.value" class="section-state" aria-live="polite">
          <text>正在加载城市信息</text>
        </view>
        <view v-else-if="dashboard.citiesError.value" class="section-state error" aria-live="polite">
          <text>{{ dashboard.citiesError.value }}</text>
          <button type="button" class="text-action" role="button" tabindex="0" @click="dashboard.retryCities" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">重新加载城市</button>
        </view>
        <view v-else-if="dashboard.membersError.value" class="section-state error" aria-live="polite">
          <text>{{ dashboard.membersError.value }}</text>
          <button type="button" class="text-action" role="button" tabindex="0" @click="dashboard.retryMembers" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">重新加载</button>
        </view>
        <view v-else-if="!dashboard.mapCityName.value" class="section-state">
          <text>设置城市后，这里会出现同城愿意约饭的同学。</text>
        </view>
        <view v-else-if="dashboard.members.value.length === 0" class="section-state">
          <text>这座城市暂时还没有其他公开蹭饭资料。</text>
        </view>
        <view v-else class="nb-list">
          <button
            v-for="(member, index) in dashboard.members.value"
            :key="member.userId"
            type="button"
            class="nb-card"
            role="button"
            tabindex="0"
            @click="goCityMembers"
            @keydown.enter.prevent="activateButton"
            @keydown.space.prevent="activateButton"
          >
            <view class="member-avatar" :class="`tone-${index % 4}`">{{ memberName(member).charAt(0) }}</view>
            <text class="nm">{{ memberName(member) }}</text>
            <view class="st"><view class="dot-st" /><text>{{ availabilityLabel(member.availabilityStatus) }}</text></view>
          </button>
        </view>
      </section>

      <view class="dash-grid secondary-grid">
        <section class="card dash-privacy" aria-labelledby="privacy-title">
          <view class="section-head">
            <h2 id="privacy-title" class="section-title">隐私状态总览</h2>
            <button type="button" class="text-action" role="button" tabindex="0" @click="goSettings('visibility')" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">管理 ›</button>
          </view>
          <view v-if="dashboard.profileLoading.value" class="section-state compact"><text>正在加载隐私状态</text></view>
          <view v-else-if="dashboard.profileError.value" class="section-state compact error">
            <text>{{ dashboard.profileError.value }}</text>
            <button type="button" class="text-action" role="button" tabindex="0" @click="dashboard.retryProfile" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">重新加载</button>
          </view>
          <view v-else class="privacy-content">
            <view class="pv-list">
              <view v-for="item in privacyItems" :key="item.label" class="pv-chip" :class="item.on ? 'on' : 'off'">
                <view class="d" />
                <text>{{ item.label }}</text>
              </view>
              <view
                v-if="!['loading', 'error'].includes(dashboard.mapVisibilityState.value)"
                class="pv-chip"
                :class="dashboard.mapVisibilityState.value === 'visible' ? 'on' : 'off'"
              >
                <view class="d" />
                <text>蹭饭地图展示</text>
              </view>
            </view>
            <view v-if="dashboard.mapVisibilityState.value === 'loading'" class="privacy-map-state" aria-live="polite">
              <text>正在加载地图展示状态</text>
            </view>
            <view v-else-if="dashboard.mapVisibilityState.value === 'error'" class="privacy-map-state error" aria-live="polite">
              <text>地图展示状态暂时不可用</text>
              <button type="button" class="text-action" role="button" tabindex="0" @click="retryMapVisibilityDependency" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">重新加载</button>
            </view>
          </view>
        </section>

        <section class="card dash-recent" aria-labelledby="recent-title">
          <view class="section-head">
            <h2 id="recent-title" class="section-title">最近动态</h2>
          </view>
          <view v-if="dashboard.activitiesLoading.value" class="section-state compact"><text>正在加载最近动态</text></view>
          <view v-else-if="dashboard.activitiesError.value" class="section-state compact error">
            <text>{{ dashboard.activitiesError.value }}</text>
            <button type="button" class="text-action" role="button" tabindex="0" @click="dashboard.retryActivities" @keydown.enter.prevent="activateButton" @keydown.space.prevent="activateButton">重新加载</button>
          </view>
          <view v-else-if="dashboard.activities.value.length === 0" class="section-state compact">
            <text>还没有可见的成员动态。</text>
          </view>
          <view v-else class="rc-list">
            <view v-for="(activity, index) in dashboard.activities.value" :key="activity.id" class="rc-item">
              <view class="member-avatar small" :class="`tone-${index % 4}`">{{ activity.actorDisplayName.charAt(0) }}</view>
              <view class="tx">
                <text class="b">{{ activity.actorDisplayName }}</text>
                <text class="s"> {{ activityText(activity) }}</text>
              </view>
              <text class="tm">{{ relativeTime(activity.createdAt) }}</text>
            </view>
          </view>
        </section>
      </view>
    </main>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import YmTopnav from '@/components/ym-topnav/ym-topnav.vue'
import { useAuthStore } from '@/stores/auth'
import { navigateToProfile, navigateToSettings } from '@/utils/navigation'
import { ymShowModal, ymToast } from '@/modules/feedback/use-feedback'
import { AVAILABILITY_STATUS_CONFIG, FOOD_TAG_CONFIG } from '@/modules/food-map/config'
import { useDashboard } from '@/modules/dashboard/use-dashboard'
import { shouldIgnoreMapToggle } from '@/modules/dashboard/interaction'
import { activateButtonOnKeyboard as activateButton } from '@/utils/keyboard-activation'
import type { AvailabilityStatus, FoodMapMember, MemberActivity } from '@/types'
import {
  initializeDashboardAccess,
  type DashboardAccessState,
} from './runtime'

const authStore = useAuthStore()
const accessState = ref<DashboardAccessState>('checking')
const dashboard = useDashboard()

const todayText = computed(() => {
  const date = new Date()
  const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()]
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 · ${week}`
})

const statusLabel = computed(() => {
  const status = dashboard.mapProfile.value?.availabilityStatus
  return status ? AVAILABILITY_STATUS_CONFIG[status].label : '状态待补全'
})
const statusDot = computed(() => {
  const status = dashboard.mapProfile.value?.availabilityStatus
  return status ? AVAILABILITY_STATUS_CONFIG[status].dotColor : 'var(--ym-film)'
})
const tagLabels = computed(() =>
  (dashboard.mapProfile.value?.foodTags || []).map(tag => FOOD_TAG_CONFIG[tag].label))
const mapStateLabel = computed(() => ({
  loading: '加载中',
  visible: '展示中',
  'user-off': '已关闭',
  incomplete: '无法展示',
  'admin-hidden': '已被隐藏',
  error: '加载失败',
}[dashboard.mapVisibilityState.value]))
const mapSwitchChecked = computed(() => {
  const state = dashboard.mapVisibilityState.value
  return state === 'visible'
    || (
      Boolean(dashboard.mapProfile.value?.visible)
      && (state === 'loading' || state === 'error' || state === 'admin-hidden')
    )
})
const mapSwitchAriaLabel = computed(() =>
  mapSwitchChecked.value ? '关闭蹭饭地图展示' : '开启蹭饭地图展示')
const mapSwitchDisabled = computed(() =>
  dashboard.visibilitySaving.value
  || (
    dashboard.mapVisibilityState.value === 'loading'
    && !(
      dashboard.optionsLoading.value
      && !dashboard.mapLoading.value
      && dashboard.mapProfile.value?.visible
    )
  )
  || (
    dashboard.mapVisibilityState.value === 'user-off'
    && (
      dashboard.optionsLoading.value
      || Boolean(dashboard.optionsError.value)
      || !dashboard.options.value
    )
  ))
const privacyItems = computed(() => {
  const profile = dashboard.profile.value
  if (!profile) return []
  const publicContacts = profile.contacts.filter(contact => contact.visibleToActiveUsers).length
  return [
    { label: '出现在同学录', on: profile.directoryVisible },
    { label: '真实姓名', on: profile.showRealName },
    { label: '头像', on: profile.showAvatar },
    { label: `公开联系方式 ${publicContacts} 项`, on: publicContacts > 0 },
  ]
})

function go(path: string) {
  uni.reLaunch({ url: path })
}
function goProfile(tab: string) {
  navigateToProfile(tab)
}
function goSettings(section: string) {
  navigateToSettings(section)
}
function goCityMembers() {
  const code = dashboard.mapCityCode.value
  if (!code) return
  const city = dashboard.mapCityName.value
  uni.reLaunch({
    url: `/pages/food-map/city?cityCode=${encodeURIComponent(code)}&cityName=${encodeURIComponent(city)}`,
  })
}
function memberName(member: FoodMapMember) {
  return member.realName || member.nickname || '同学'
}
function availabilityLabel(status: AvailabilityStatus) {
  return AVAILABILITY_STATUS_CONFIG[status].label
}
function activityText(activity: MemberActivity) {
  const city = activity.cityName ? activity.cityName.replace(/市$/, '') : ''
  const status = activity.availabilityStatus as AvailabilityStatus | null
  const controlled = {
    PROFILE_PUBLISHED: '公开了个人资料',
    PROFILE_UPDATED: '更新了个人资料',
    PROFILE_VISIBILITY_UPDATED: '调整了资料展示设置',
    CONTACTS_UPDATED: '更新了公开联系方式',
    AVATAR_UPDATED: '更新了头像',
    FOOD_MAP_JOINED: `加入了${city ? `${city}蹭饭地图` : '蹭饭地图'}`,
    FOOD_MAP_STATUS_CHANGED: `将约饭状态更新为「${status ? availabilityLabel(status) : '已更新'}」`,
    FOOD_MAP_UPDATED: '更新了蹭饭资料',
  } as const
  return controlled[activity.activityType]
}
function relativeTime(value: string) {
  const elapsed = Math.max(0, Date.now() - new Date(value).getTime())
  const minutes = Math.floor(elapsed / 60000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.floor(hours / 24)
  return days < 7 ? `${days} 天前` : new Date(value).toLocaleDateString('zh-CN')
}

function explainIncompleteMap() {
  ymShowModal({
    title: '暂时无法展示',
    content: '请先补全展示城市和约饭状态。资料保存后，你可以再决定是否开启地图展示。',
    confirmText: '去补全',
    success: result => {
      if (result.confirm) goProfile('foodmap')
    },
  })
}

async function retryMapVisibilityDependency() {
  if (dashboard.optionsError.value && !dashboard.mapError.value) {
    await dashboard.retryOptions()
    return
  }
  await dashboard.retryMapProfile()
}

function confirmCloseMap(content = '关闭后，其他同学将无法在蹭饭地图看到你的资料。') {
  ymShowModal({
    title: '关闭地图展示',
    content,
    confirmText: '确认关闭',
    success: result => {
      if (result.confirm) void submitMapVisibility(false)
    },
  })
}

function onToggleMap() {
  if (shouldIgnoreMapToggle(mapSwitchDisabled.value)) return
  const state = dashboard.mapVisibilityState.value
  if (state === 'loading') {
    if (mapSwitchChecked.value && !dashboard.mapLoading.value) confirmCloseMap()
    return
  }
  if (state === 'incomplete') {
    explainIncompleteMap()
    return
  }
  if (state === 'admin-hidden') {
    if (mapSwitchChecked.value) {
      confirmCloseMap('关闭后，即使管理员之后恢复这份资料，它也不会自动重新展示。')
      return
    }
    ymShowModal({
      title: '当前无法展示',
      content: '这份蹭饭资料已被管理员隐藏。如有疑问，请联系管理员。',
      showCancel: false,
    })
    return
  }
  if (state === 'error') {
    if (mapSwitchChecked.value) {
      confirmCloseMap()
      return
    }
    void retryMapVisibilityDependency()
    return
  }
  if (state === 'visible') {
    confirmCloseMap()
    return
  }
  if (!dashboard.options.value) {
    void dashboard.retryOptions()
    ymToast({ title: '正在重新加载隐私说明', icon: 'none' })
    return
  }
  ymShowModal({
    title: '开启地图展示',
    content: dashboard.options.value.privacyPolicyText,
    confirmText: '确认开启',
    success: result => {
      if (result.confirm) void submitMapVisibility(true)
    },
  })
}

async function submitMapVisibility(visible: boolean) {
  const result = await dashboard.setMapVisible(visible)
  if (result === 'incomplete') explainIncompleteMap()
  if (result === 'blocked') {
    ymToast({ title: '当前资料已被管理员隐藏', icon: 'none' })
  }
}

async function initializeDashboard() {
  accessState.value = 'checking'
  accessState.value = await initializeDashboardAccess(authStore, {
    reLaunch: uni.reLaunch,
  })
  if (accessState.value === 'active') {
    await dashboard.load()
  }
}

onMounted(initializeDashboard)
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background:
    radial-gradient(50% 40% at 8% 0%, #efe6d6 0%, transparent 55%),
    radial-gradient(45% 50% at 100% 100%, #e7dcc9 0%, transparent 50%),
    linear-gradient(165deg, #ece3d3, #ddd0bb);
}
.access-state { min-height: calc(100vh - 64px); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; padding: 32px; color: var(--ym-text-sub); text-align: center; }
.access-title { font-family: var(--display); font-size: 20px; font-weight: 600; color: var(--ym-text-main); }
.screen { max-width: 1280px; margin: 0 auto; padding: 34px 40px 64px; position: relative; z-index: 1; animation: screenIn .45s cubic-bezier(.22,.61,.36,1); }
@keyframes screenIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
.dash-welcome { margin-bottom: 28px; }
.greet { margin: 0; font-family: var(--display); font-size: clamp(30px, 3vw, 40px); font-weight: 700; line-height: 1.2; color: var(--ym-text-main); }
.meta { display: flex; gap: 14px; align-items: center; margin-top: 8px; font-size: 13px; color: var(--ym-text-sub); }
.sep { width: 3px; height: 3px; border-radius: 50%; background: var(--ym-text-light); }
.city-chip { display: inline-flex; align-items: center; gap: 5px; padding: 5px 12px; border-radius: 999px; background: var(--ym-primary-light); color: var(--ym-primary); font-size: 12px; font-weight: 600; }
.city-chip.muted { color: var(--ym-text-sub); background: var(--ym-bg-soft); }
.city-dependency { min-height: 44px; display: inline-flex; align-items: center; gap: 8px; color: var(--ym-text-sub); }
.city-dependency.error, .dependency-state.error, .privacy-map-state.error { color: var(--ym-danger); }
.inline-retry { width: auto; min-height: 44px; margin: 0; padding: 8px; border: 0; background: transparent; color: var(--ym-primary); font-size: 12px; line-height: 24px; }
.dash-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-bottom: 18px; }
.primary-grid { grid-template-columns: 1.04fr .96fr; align-items: start; }
.card { background: var(--ym-paper); border: 1px solid var(--ym-border-faint); border-radius: 18px; box-shadow: 0 1px 2px rgba(55,42,28,.04), 0 8px 24px -8px rgba(55,42,28,.1); }
.dash-fm, .dash-quick, .dash-privacy, .dash-recent, .dash-nearby { padding: 24px 26px; }
.fm-head, .section-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
.section-title { margin: 0; font-family: var(--sans); font-size: 13px; font-weight: 650; color: var(--ym-text-sub); letter-spacing: .03em; }
.fm-toggle { display: flex; align-items: center; gap: 8px; color: var(--ym-text-sub); font-size: 12px; }
.dependency-state { min-height: 44px; margin: -8px 0 10px; display: flex; align-items: center; justify-content: space-between; gap: 12px; color: var(--ym-text-sub); font-size: 12px; }
button { font-family: inherit; }
button::after { border: 0; }
.switch { width: 46px; min-width: 46px; height: 44px; min-height: 44px; margin: 0; padding: 0; border: 0; border-radius: 999px; background: transparent; position: relative; cursor: pointer; transition: .22s; }
.switch-track { position: absolute; top: 10px; left: 0; width: 46px; height: 24px; border-radius: 999px; background: var(--ym-border-light); transition: .22s; }
.switch-track::after { content: ''; position: absolute; top: 2px; left: 2px; width: 20px; height: 20px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.22); transition: .22s cubic-bezier(.34,1.56,.64,1); }
.switch.on .switch-track { background: var(--ym-primary); }
.switch.on .switch-track::after { transform: translateX(22px); }
.switch:disabled { cursor: wait; opacity: .58; }
.switch:focus-visible, .btn-q:focus-visible, .qk-item:focus-visible, .nb-card:focus-visible, .text-action:focus-visible { outline: 3px solid rgba(157,100,59,.28); outline-offset: 3px; }
.fm-body { display: flex; align-items: center; gap: 20px; }
.fm-status .badge { width: 54px; height: 54px; border-radius: 15px; display: flex; align-items: center; justify-content: center; color: #fff; font-family: var(--display); font-size: 20px; font-weight: 700; }
.fm-info { flex: 1; min-width: 0; }
.fm-info .city { display: block; color: var(--ym-text-main); font-family: var(--display); font-size: 22px; font-weight: 700; line-height: 1.2; }
.fm-info .st { display: block; margin-top: 5px; color: var(--ym-text-sub); font-size: 13px; }
.tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.tag { padding: 3px 9px; border-radius: 999px; background: var(--ym-primary-light); color: var(--ym-primary); font-size: 11px; font-weight: 500; }
.tag.quiet { color: var(--ym-text-light); background: var(--ym-bg-soft); }
.fm-msg { display: block; margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--ym-border-faint); color: var(--ym-text-sub); font-size: 13px; line-height: 1.7; }
.inline-error { display: block; margin-top: 8px; color: var(--ym-danger); font-size: 12px; }
.fm-quick { display: flex; gap: 10px; margin-top: 16px; }
.btn-q { min-height: 44px; flex: 1; margin: 0; padding: 9px 14px; border: 1px solid var(--ym-border-light); border-radius: 10px; background: var(--ym-paper); color: var(--ym-text-main); font-size: 12px; font-weight: 550; line-height: 24px; text-align: center; cursor: pointer; }
.btn-q.primary { border-color: var(--ym-primary); background: var(--ym-primary); color: #fff; }
.btn-q.fit { width: fit-content; flex: 0 0 auto; }
.qk-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.qk-item { min-height: 72px; margin: 0; padding: 14px; display: flex; align-items: center; gap: 12px; border: 1px solid transparent; border-radius: 12px; background: var(--ym-bg-soft); text-align: left; cursor: pointer; transition: .22s; }
.qk-item:hover, .nb-card:hover { transform: translateY(-2px); border-color: var(--ym-border-faint); background: var(--ym-primary-light); }
.qk-ic { width: 40px; height: 40px; border-radius: 11px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: #fff; }
.qk-tx { min-width: 0; display: flex; flex-direction: column; }
.qk-b { color: var(--ym-text-main); font-size: 13.5px; font-weight: 650; }
.qk-s { color: var(--ym-text-light); font-size: 11px; }
.dash-nearby { margin-bottom: 18px; }
.text-action { width: auto; min-height: 44px; margin: -10px -8px; padding: 10px 8px; border: 0; background: transparent; color: var(--ym-primary); font-size: 12px; font-weight: 650; line-height: 24px; cursor: pointer; }
.nb-list { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.nb-card { min-height: 150px; margin: 0; padding: 16px 14px; border: 1px solid transparent; border-radius: 12px; background: var(--ym-bg-soft); text-align: center; cursor: pointer; transition: .22s; }
.member-avatar { width: 42px; height: 42px; margin: 0 auto 10px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 15px; font-weight: 650; }
.member-avatar.small { width: 34px; height: 34px; margin: 0; flex-shrink: 0; font-size: 13px; }
.tone-0 { background: var(--ym-campus-blue); } .tone-1 { background: var(--ym-campus-green); } .tone-2 { background: var(--ym-primary); } .tone-3 { background: var(--ym-film); }
.nb-card .nm { display: block; color: var(--ym-text-main); font-size: 13px; font-weight: 650; }
.nb-card .st { display: flex; align-items: center; justify-content: center; gap: 5px; margin-top: 5px; color: var(--ym-text-sub); font-size: 10.5px; }
.dot-st { width: 7px; height: 7px; border-radius: 50%; background: var(--ym-film); }
.pv-list { display: flex; flex-wrap: wrap; gap: 10px; }
.privacy-content { display: flex; flex-direction: column; gap: 10px; }
.privacy-map-state { min-height: 44px; display: flex; align-items: center; justify-content: space-between; gap: 12px; color: var(--ym-text-sub); font-size: 12px; }
.pv-chip { min-height: 36px; display: flex; align-items: center; gap: 7px; padding: 7px 13px; border: 1px solid var(--ym-border-light); border-radius: 999px; font-size: 12px; font-weight: 500; }
.pv-chip.on { border-color: rgba(111,139,104,.22); background: rgba(111,139,104,.12); color: var(--ym-campus-green); }
.pv-chip.off { background: var(--ym-bg-soft); color: var(--ym-text-light); }
.pv-chip .d { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.rc-list { display: flex; flex-direction: column; }
.rc-item { display: flex; align-items: center; gap: 13px; min-height: 58px; padding: 11px 0; border-bottom: 1px solid var(--ym-border-faint); }
.rc-item:last-child { border-bottom: 0; }
.rc-item .tx { min-width: 0; flex: 1; color: var(--ym-text-main); font-size: 13px; line-height: 1.5; }
.rc-item .b { font-weight: 650; }
.rc-item .s { color: var(--ym-text-sub); }
.rc-item .tm { flex-shrink: 0; color: var(--ym-text-light); font-size: 11px; }
.section-state { min-height: 120px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 20px; color: var(--ym-text-sub); font-size: 13px; line-height: 1.7; text-align: center; }
.section-state.compact { min-height: 76px; }
.section-state.error { color: var(--ym-danger); }
.section-state.empty { min-height: 160px; }
.empty-ic { width: 54px; height: 54px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--ym-primary-light); color: var(--ym-primary); }
.empty-title { color: var(--ym-text-main); font-family: var(--display); font-size: 18px; font-weight: 700; }
.empty-copy { max-width: 340px; }
@media (prefers-reduced-motion: reduce) { .screen { animation: none; } .qk-item, .nb-card, .switch, .switch-track, .switch-track::after { transition: none; } }
@media (max-width: 900px) {
  .screen { padding: 22px 16px 48px; }
  .dash-grid, .primary-grid { grid-template-columns: 1fr; }
  .nb-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .greet { font-size: 28px; }
}
@media (max-width: 480px) {
  .screen { padding-inline: 12px; }
  .dash-fm, .dash-quick, .dash-privacy, .dash-recent, .dash-nearby { padding: 20px 18px; }
  .qk-grid { grid-template-columns: 1fr; }
  .nb-list { grid-template-columns: 1fr; gap: 9px; }
  .nb-card { min-width: 0; padding-inline: 8px; }
  .fm-quick { flex-direction: column; }
  .meta { flex-wrap: wrap; }
  .rc-item { align-items: flex-start; }
  .rc-item .tm { max-width: 70px; text-align: right; }
}
</style>
