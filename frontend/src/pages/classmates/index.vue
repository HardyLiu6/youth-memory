<template>
  <view v-if="accessState === 'active'" class="page">
    <YmTopnav active="classmates" />

    <view class="screen">
      <view class="page-head">
        <view class="ph-left">
          <view class="breadcrumb">
            <view class="crumb current"><text>同学录</text></view>
          </view>
          <text class="h1">同学录</text>
          <text class="lead">按城市和近况浏览同班同学，快速找到想联系的人。</text>
        </view>
      </view>

      <view class="cl-layout">
        <view class="cl-side">
          <view class="cl-search">
            <svg class="search-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--ym-text-sub)" stroke-width="2">
              <circle cx="11" cy="11" r="7" />
              <path d="M21 21l-4-4" />
            </svg>
            <input
              class="cl-input"
              placeholder="搜索昵称 / 真实姓名"
              :value="keyword"
              confirm-type="search"
              @confirm="onSearch"
              @input="onKeywordInput"
            />
            <view class="search-action" @tap="onSearch">搜索</view>
          </view>

          <view class="card filter-panel">
            <view class="filter-title-row">
              <text class="sg">城市</text>
              <text class="filter-hint">按所在地快速看看</text>
            </view>
            <view class="pill-grid city-pills">
              <view
                v-for="c in cityFilterOptions"
                :key="c.value"
                class="filter-pill"
                :class="{ on: cityCode === c.value }"
                @tap="cls.setCityFilter(c.value)"
              >
                <text>{{ c.label }}</text>
              </view>
            </view>

            <view class="filter-title-row status-title-row">
              <text class="sg">当前状态</text>
              <text class="filter-hint">可选</text>
            </view>
            <view class="pill-grid status-pills">
              <view
                v-for="s in statusFilterOptions"
                :key="s.value"
                class="filter-pill status-pill"
                :class="{ on: currentStatus === s.value }"
                @tap="cls.setStatusFilter(s.value)"
              >
                <view v-if="s.value" class="d" :style="{ background: s.color }" />
                <text>{{ s.label }}</text>
              </view>
            </view>
          </view>

          <view v-if="activeFilterLabels.length" class="filter-summary">
            <view class="summary-head">
              <text>已选筛选</text>
              <text class="clear-action" @tap="onClearFilters">清空</text>
            </view>
            <view class="summary-tags">
              <text v-for="label in activeFilterLabels" :key="label" class="summary-tag">{{ label }}</text>
            </view>
          </view>
        </view>

        <view class="cl-main">
          <view class="section-head">
            <view>
              <text class="section-title">{{ resultTitle }}</text>
              <text class="section-copy">{{ resultSubtitle }}</text>
            </view>
            <view class="section-tools">
              <view class="privacy-boundary" role="button" tabindex="0" aria-label="查看展示范围说明">
                <svg class="privacy-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 3l7 3v5c0 4.4-2.8 8.3-7 10-4.2-1.7-7-5.6-7-10V6l7-3z" />
                  <path d="M9.5 12l1.7 1.7L15 9.8" />
                </svg>
                <view class="privacy-tooltip" role="tooltip">
                  <text class="privacy-tooltip-title">隐私边界</text>
                  <text class="privacy-tooltip-copy">仅展示已公开资料，已关闭展示的同学不会进入搜索结果。</text>
                </view>
              </view>
              <text class="tiny">{{ pageLabel }}</text>
            </view>
          </view>

          <view v-if="loading && users.length === 0 && !isUsingFallbackUsers" class="skeleton-grid">
            <view v-for="n in 6" :key="n" class="card skeleton-card">
              <view class="sk-avatar" />
              <view class="sk-lines">
                <view class="sk-line short" />
                <view class="sk-line" />
              </view>
            </view>
          </view>

          <view v-else-if="displayUsers.length === 0" class="state-card state-empty">
            <text class="state-title">暂时没有同学加入该筛选范围</text>
            <text class="state-copy">你可以清空筛选条件，也可以切换城市或状态后再试。</text>
            <view class="state-action soft" @tap="onClearFilters">查看全部</view>
          </view>

          <view v-else class="cl-grid">
            <view
              v-for="u in displayUsers"
              :key="u.userId"
              class="card cl-card hover"
              @tap="onUserTap(u)"
            >
              <view class="top">
                <view class="avatar av" :style="{ background: userColor(u) }">{{ userInitial(u) }}</view>
                <view class="user-heading">
                  <text class="u-name">{{ userName(u) }}</text>
                  <text class="u-ct">{{ userMeta(u) }}</text>
                </view>
              </view>

              <text v-if="u.bio" class="bio">{{ u.bio }}</text>

              <view class="meta">
                <text v-if="userStatusLabel(u)" class="tag-mini" :style="{ color: userStatusColor(u) }">{{ userStatusLabel(u) }}</text>
              </view>
            </view>
          </view>

          <view v-if="canLoadMore" class="load-more" @tap="onLoadMore">{{ loadMoreText }}</view>
          <view v-else-if="loading && users.length > 0" class="load-more muted">加载中...</view>
        </view>
      </view>
    </view>
  </view>
  <YmPageAccessState
    v-else
    :state="accessState"
    @retry="retryPageAccess"
  />
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import YmPageAccessState from '@/components/ym-page-access-state/ym-page-access-state.vue'
import YmTopnav from '@/components/ym-topnav/ym-topnav.vue'
import { useClassmates } from '@/modules/classmates/use-classmates'
import { useActivePageAccess } from '@/modules/auth/page-access'
import { useAuthStore } from '@/stores/auth'
import {
  CURRENT_STATUS_CONFIG,
  getStatusColor,
  getStatusLabel,
} from '@/modules/classmates/config'
import type { CurrentStatus, DirectoryUser } from '@/types'

type FilterOption<T extends string | ''> = {
  label: string
  value: T
}

const cls = useClassmates()
const authStore = useAuthStore()
const {
  accessState,
  initialize: initializePageAccess,
  retry: retryPageAccess,
} = useActivePageAccess(authStore, {
  reLaunch: uni.reLaunch,
  showToast: uni.showToast,
})
const {
  users,
  loading,
  total,
  page,
  hasMore,
  keyword,
  cityCode,
  currentStatus,
} = cls

const cityFilterOptions: FilterOption<string>[] = [
  { label: '全部城市', value: '' },
  { label: '上海', value: 'shanghai' },
  { label: '北京', value: 'beijing' },
  { label: '深圳', value: 'shenzhen' },
  { label: '广州', value: 'guangzhou' },
  { label: '杭州', value: 'hangzhou' },
  { label: '成都', value: 'chengdu' },
]

const statusFilterOptions: Array<FilterOption<CurrentStatus | ''> & { color: string }> = [
  { label: '不限状态', value: '', color: 'var(--ym-text-sub)' },
  ...Object.entries(CURRENT_STATUS_CONFIG).map(([value, item]) => ({
    label: item.label,
    value: value as CurrentStatus,
    color: item.color,
  })),
]

const FALLBACK_USERS: DirectoryUser[] = [
  {
    userId: 'fallback-1',
    nickname: '林同学',
    realName: null,
    className: '计科1班',
    major: null,
    graduationYear: null,
    currentCityCode: 'shanghai',
    currentStatus: 'WORKING',
    bio: '在上海做产品研发，周末常去看展，也欢迎同学来之前打个招呼。',
    avatarAssetId: null,
    contacts: [],
  },
  {
    userId: 'fallback-2',
    nickname: '陈同学',
    realName: null,
    className: '计科1班',
    major: null,
    graduationYear: null,
    currentCityCode: 'beijing',
    currentStatus: 'POSTGRADUATE',
    bio: '在北京读研，常驻学院路附近，论文季回复会慢一点。',
    avatarAssetId: null,
    contacts: [],
  },
  {
    userId: 'fallback-3',
    nickname: '周同学',
    realName: null,
    className: '计科1班',
    major: null,
    graduationYear: null,
    currentCityCode: 'shenzhen',
    currentStatus: 'JOB_SEEKING',
    bio: '准备换城市，也在看深圳机会，欢迎交流简历和面试经验。',
    avatarAssetId: null,
    contacts: [],
  },
  {
    userId: 'fallback-4',
    nickname: '吴同学',
    realName: null,
    className: '计科1班',
    major: null,
    graduationYear: null,
    currentCityCode: 'hangzhou',
    currentStatus: 'FREELANCE',
    bio: '自由职业中，最近在做影像和前端项目，时间比较弹性。',
    avatarAssetId: null,
    contacts: [],
  },
  {
    userId: 'fallback-5',
    nickname: '郑同学',
    realName: null,
    className: '计科1班',
    major: null,
    graduationYear: null,
    currentCityCode: 'chengdu',
    currentStatus: 'WORKING',
    bio: '在成都工作，附近同学可以一起喝茶吃饭，慢慢把同学录填起来。',
    avatarAssetId: null,
    contacts: [],
  },
  {
    userId: 'fallback-6',
    nickname: '许同学',
    realName: null,
    className: '计科1班',
    major: null,
    graduationYear: null,
    currentCityCode: 'guangzhou',
    currentStatus: 'OVERSEAS',
    bio: '目前在海外交换，偶尔回广州，联系方式默认保持关闭。',
    avatarAssetId: null,
    contacts: [],
  },
]

const cityNameMap: Record<string, string> = {
  shanghai: '上海',
  beijing: '北京',
  shenzhen: '深圳',
  guangzhou: '广州',
  hangzhou: '杭州',
  chengdu: '成都',
}

const isUsingFallbackUsers = computed(() => users.value.length === 0)

const displayUsers = computed(() => {
  const source = users.value.length > 0 ? users.value : FALLBACK_USERS
  const cleanKeyword = keyword.value.trim().toLowerCase()

  return source.filter((user) => {
    const name = userName(user).toLowerCase()
    const meta = userMeta(user).toLowerCase()
    const bio = (user.bio || '').toLowerCase()
    const matchesKeyword = !cleanKeyword
      || name.includes(cleanKeyword)
      || meta.includes(cleanKeyword)
      || bio.includes(cleanKeyword)
    const matchesCity = !cityCode.value || user.currentCityCode === cityCode.value
    const matchesStatus = !currentStatus.value || user.currentStatus === currentStatus.value

    return matchesKeyword && matchesCity && matchesStatus
  })
})

const activeFilterLabels = computed(() => {
  const labels: string[] = []
  const cleanKeyword = keyword.value.trim()
  const city = cityFilterOptions.find((item) => item.value === cityCode.value)
  const status = statusFilterOptions.find((item) => item.value === currentStatus.value)

  if (cleanKeyword) labels.push(`关键词：${cleanKeyword}`)
  if (city?.value) labels.push(`城市：${city.label}`)
  if (status?.value) labels.push(`状态：${status.label}`)

  return labels
})

const resultTitle = computed(() => {
  if (loading.value && displayUsers.value.length === 0) return '正在读取同学录'
  const count = isUsingFallbackUsers.value ? displayUsers.value.length : total.value || users.value.length
  return `${count} 位同学`
})

const resultSubtitle = computed(() => {
  if (activeFilterLabels.value.length) return activeFilterLabels.value.join(' · ')
  return '按搜索和筛选查看同学录范围'
})

const loadMoreText = computed(() => (loading.value ? '加载中...' : '加载更多'))
const canLoadMore = computed(() => !isUsingFallbackUsers.value && hasMore.value && !loading.value)
const pageLabel = computed(() => `第 ${page.value} 页`)

function userName(u: DirectoryUser) {
  return u.nickname || u.realName || '同学'
}

function userInitial(u: DirectoryUser) {
  return userName(u).charAt(0)
}

function userColor(u: DirectoryUser) {
  const colors = ['var(--ym-film)', 'var(--ym-campus-blue)', 'var(--ym-campus-green)', 'var(--ym-primary)']
  return colors[userName(u).charCodeAt(0) % colors.length]
}

function userMeta(u: DirectoryUser) {
  const parts: string[] = []
  const city = u.currentCityCode ? cityNameMap[u.currentCityCode] || u.currentCityCode : ''

  if (u.className) parts.push(u.className)
  if (city) parts.push(city)

  return parts.join(' · ') || '资料简洁展示'
}

function userStatusLabel(u: DirectoryUser) {
  return getStatusLabel(u.currentStatus ?? undefined)
}

function userStatusColor(u: DirectoryUser) {
  return getStatusColor(u.currentStatus ?? undefined)
}

function onKeywordInput(e: any) {
  cls.setKeyword(e?.detail?.value || '')
}

function onSearch() {
  cls.search(true)
}

function onClearFilters() {
  cls.clearFilters()
}

function onLoadMore() {
  if (hasMore.value && !loading.value) {
    cls.loadMore()
  }
}

function onUserTap(u: DirectoryUser) {
  uni.navigateTo({ url: `/pages/profile/public?userId=${encodeURIComponent(u.userId)}` })
}

onMounted(() => {
  return initializePageAccess(() => {
    const pages = getCurrentPages()
    const cur = pages[pages.length - 1] as { options?: { keyword?: string } } | undefined
    const kw = cur?.options?.keyword
    if (kw) {
      cls.setKeyword(decodeURIComponent(kw))
    }
    cls.search(true)
  })
})
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background: radial-gradient(50% 40% at 8% 0%, #efe6d6 0%, transparent 55%),
    radial-gradient(45% 50% at 100% 100%, #e7dcc9 0%, transparent 50%),
    linear-gradient(165deg, #ece3d3, #ddd0bb);
}

.screen {
  max-width: 1280px;
  margin: 0 auto;
  padding: 32px 40px 48px;
  position: relative;
  z-index: 1;
  animation: screenIn 0.5s cubic-bezier(0.22, 0.61, 0.36, 1);
}

@keyframes screenIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin-bottom: 24px;
  flex-wrap: wrap;
  gap: 18px;
}

.ph-left {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 640px;
}

.h1 {
  font-family: var(--display);
  font-size: 34px;
  font-weight: 700;
  color: var(--ym-text-main);
  line-height: 1.16;
}

.lead {
  max-width: 560px;
  color: var(--ym-text-sub);
  font-size: 14px;
  line-height: 1.8;
  text-wrap: pretty;
}

.breadcrumb {
  display: flex;
  align-items: center;
  gap: 6px;
}

.crumb {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 500;
  padding: 6px 14px;
  border-radius: 999px;
  background: rgba(255, 253, 248, 0.55);
  backdrop-filter: blur(14px) saturate(1.6);
  border: 1px solid rgba(139, 94, 60, 0.1);
  color: var(--ym-text-sub);
}

.crumb.current {
  color: var(--ym-primary);
  font-weight: 600;
  background: rgba(244, 232, 216, 0.7);
  border-color: rgba(139, 94, 60, 0.22);
}

.cl-layout {
  display: grid;
  grid-template-columns: 292px 1fr;
  gap: 24px;
  align-items: start;
}

.cl-side {
  position: sticky;
  top: 88px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.cl-search {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 10px 10px 14px;
  border-radius: 999px;
  background: var(--ym-paper);
  border: 1px solid var(--ym-border-faint, var(--ym-border-light));
  box-shadow: 0 8px 24px -18px rgba(55, 42, 28, 0.34);
  transition: 0.2s;
}

.cl-search:focus-within {
  border-color: var(--ym-primary);
  box-shadow: 0 0 0 3px rgba(139, 94, 60, 0.12);
}

.search-icon {
  flex-shrink: 0;
}

.cl-input {
  border: 0;
  background: transparent;
  flex: 1;
  min-width: 0;
  font-size: 13px;
  outline: none;
  color: var(--ym-text-main);
}

.cl-input::placeholder {
  color: var(--ym-text-light);
}

.search-action,
.state-action,
.load-more {
  transition: transform 0.16s, background 0.16s, color 0.16s, border-color 0.16s;
}

.search-action {
  padding: 8px 13px;
  border-radius: 999px;
  background: var(--ym-primary);
  color: #fffdf8;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.search-action:active,
.state-action:active,
.load-more:active {
  transform: scale(0.98);
}

.card {
  background: var(--ym-paper);
  border: 1px solid var(--ym-border-faint, var(--ym-border-light));
  border-radius: 18px;
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.04), 0 8px 24px -8px rgba(55, 42, 28, 0.1);
}

.filter-title-row,
.summary-head,
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.sg {
  font-size: 11px;
  letter-spacing: 0.08em;
  color: var(--ym-text-light);
  font-weight: 700;
  text-transform: uppercase;
  margin-bottom: 11px;
  display: block;
}

.filter-title-row .sg {
  margin-bottom: 0;
}

.filter-hint {
  color: var(--ym-text-light);
  font-size: 11px;
}

.filter-panel {
  padding: 16px;
}

.status-title-row {
  margin-top: 16px;
}

.pill-grid {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}

.city-pills {
  gap: 8px;
}

.status-pills {
  gap: 7px;
}

.filter-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 34px;
  max-width: 100%;
  padding: 7px 13px;
  border-radius: 999px;
  border: 1px solid rgba(139, 94, 60, 0.12);
  background: rgba(255, 253, 248, 0.58);
  font-size: 12.5px;
  color: var(--ym-text-sub);
  cursor: pointer;
  transition: 0.16s;
}

.filter-pill:hover {
  color: var(--ym-text-main);
  background: rgba(139, 94, 60, 0.06);
}

.filter-pill.on {
  color: var(--ym-primary);
  font-weight: 700;
  background: var(--ym-primary-light);
  border-color: rgba(139, 94, 60, 0.16);
}

.filter-pill .d {
  width: 9px;
  height: 9px;
  border-radius: 50% 50% 50% 1px;
  transform: rotate(-45deg);
  flex-shrink: 0;
}

.filter-summary {
  padding: 14px 16px;
  border: 1px dashed rgba(139, 94, 60, 0.26);
  border-radius: 16px;
  background: rgba(255, 253, 248, 0.5);
}

.summary-head {
  color: var(--ym-text-sub);
  font-size: 12px;
  font-weight: 700;
}

.clear-action {
  color: var(--ym-primary);
  cursor: pointer;
}

.summary-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 11px;
}

.summary-tag {
  padding: 4px 9px;
  border-radius: 999px;
  background: var(--ym-primary-light);
  color: var(--ym-primary);
  font-size: 11px;
}

.cl-main {
  min-width: 0;
}

.section-head {
  margin-bottom: 16px;
}

.section-tools {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  flex-shrink: 0;
}

.privacy-boundary {
  position: relative;
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: var(--ym-primary);
  background: rgba(255, 253, 248, 0.7);
  border: 1px solid rgba(139, 94, 60, 0.14);
  box-shadow: 0 8px 22px -18px rgba(55, 42, 28, 0.34);
  cursor: help;
  outline: none;
  transition: transform 0.18s, color 0.18s, background 0.18s, border-color 0.18s, box-shadow 0.18s;
}

.privacy-boundary:hover,
.privacy-boundary:focus {
  color: #fffdf8;
  background: var(--ym-primary);
  border-color: rgba(139, 94, 60, 0.22);
  box-shadow: 0 12px 26px -16px rgba(55, 42, 28, 0.42);
  transform: translateY(-1px);
}

.privacy-boundary:focus-visible {
  box-shadow: 0 0 0 3px rgba(139, 94, 60, 0.14), 0 12px 26px -16px rgba(55, 42, 28, 0.42);
}

.privacy-icon {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}

.privacy-tooltip {
  position: absolute;
  bottom: calc(100% + 10px);
  right: 0;
  z-index: 8;
  width: 260px;
  padding: 12px 13px;
  border-radius: 13px;
  color: var(--ym-text-main);
  background:
    linear-gradient(135deg, rgba(255, 253, 248, 0.98), rgba(250, 245, 237, 0.94)),
    radial-gradient(110% 80% at 0% 0%, rgba(139, 94, 60, 0.1), transparent 58%);
  border: 1px solid rgba(139, 94, 60, 0.14);
  box-shadow: 0 18px 42px -26px rgba(55, 42, 28, 0.36), 0 8px 18px -14px rgba(139, 94, 60, 0.3);
  opacity: 0;
  pointer-events: none;
  transform: translateY(4px) scale(0.98);
  transform-origin: bottom right;
  transition: opacity 0.18s, transform 0.18s;
}

.privacy-tooltip::before {
  content: '';
  position: absolute;
  bottom: -5px;
  right: 12px;
  width: 9px;
  height: 9px;
  background: rgba(255, 253, 248, 0.98);
  border-right: 1px solid rgba(139, 94, 60, 0.14);
  border-bottom: 1px solid rgba(139, 94, 60, 0.14);
  transform: rotate(45deg);
}

.privacy-boundary:hover .privacy-tooltip,
.privacy-boundary:focus .privacy-tooltip,
.privacy-boundary:focus-within .privacy-tooltip {
  opacity: 1;
  transform: translateY(0) scale(1);
}

.privacy-tooltip-title,
.privacy-tooltip-copy {
  display: block;
}

.privacy-tooltip-title {
  font-size: 12px;
  font-weight: 800;
  color: var(--ym-text-main);
}

.privacy-tooltip-copy {
  margin-top: 4px;
  color: var(--ym-text-sub);
  font-size: 11.5px;
  line-height: 1.55;
  text-wrap: pretty;
}

.section-title,
.section-copy {
  display: block;
}

.section-title {
  font-family: var(--display);
  font-size: 18px;
  font-weight: 700;
  color: var(--ym-text-main);
}

.section-copy {
  margin-top: 5px;
  color: var(--ym-text-sub);
  font-size: 12px;
  line-height: 1.6;
}

.tiny {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--ym-text-light);
}

.state-card {
  min-height: 260px;
  border-radius: 22px;
  border: 1px solid var(--ym-border-faint, var(--ym-border-light));
  background: rgba(255, 253, 248, 0.72);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 36px 24px;
  text-align: center;
}

.state-title {
  color: var(--ym-text-main);
  font-family: var(--display);
  font-size: 20px;
  font-weight: 700;
}

.state-copy {
  max-width: 520px;
  margin-top: 10px;
  color: var(--ym-text-sub);
  font-size: 13px;
  line-height: 1.8;
  text-wrap: pretty;
}

.state-action {
  margin-top: 18px;
  padding: 9px 16px;
  border-radius: 999px;
  background: var(--ym-primary);
  color: #fffdf8;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.state-action.soft {
  background: var(--ym-primary-light);
  color: var(--ym-primary);
}

.skeleton-grid,
.cl-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.skeleton-card {
  min-height: 148px;
  padding: 18px;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  overflow: hidden;
}

.sk-avatar,
.sk-line {
  position: relative;
  overflow: hidden;
  background: rgba(139, 94, 60, 0.1);
}

.sk-avatar::after,
.sk-line::after {
  content: '';
  position: absolute;
  inset: 0;
  transform: translateX(-100%);
  background: linear-gradient(90deg, transparent, rgba(255, 253, 248, 0.68), transparent);
  animation: shimmer 1.4s infinite;
}

@keyframes shimmer {
  to {
    transform: translateX(100%);
  }
}

.sk-avatar {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  flex-shrink: 0;
}

.sk-lines {
  flex: 1;
  padding-top: 5px;
}

.sk-line {
  height: 12px;
  border-radius: 999px;
  margin-bottom: 11px;
}

.sk-line.short {
  width: 46%;
}

.cl-card {
  min-height: 150px;
  padding: 18px;
  cursor: pointer;
  transition: transform 0.3s, box-shadow 0.3s, border-color 0.3s;
}

.cl-card.hover:hover {
  transform: translateY(-3px);
  border-color: rgba(139, 94, 60, 0.18);
  box-shadow: 0 4px 8px rgba(55, 42, 28, 0.06), 0 28px 60px -16px rgba(75, 58, 39, 0.22);
}

.cl-card .top {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}

.avatar,
.avatar-img {
  width: 46px;
  height: 46px;
  border-radius: 50%;
  flex-shrink: 0;
}

.avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--display);
  font-weight: 700;
  color: #fff;
  font-size: 14px;
}

.avatar-img {
  display: block;
  object-fit: cover;
  background: var(--ym-primary-light);
}

.user-heading {
  min-width: 0;
}

.u-name,
.u-ct {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.u-name {
  font-size: 15px;
  font-weight: 700;
  color: var(--ym-text-main);
}

.u-ct {
  margin-top: 3px;
  font-size: 11.5px;
  color: var(--ym-text-sub);
}

.bio {
  display: -webkit-box;
  margin-top: 14px;
  color: var(--ym-text-sub);
  font-size: 12.5px;
  line-height: 1.7;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  text-wrap: pretty;
}

.meta {
  display: flex;
  gap: 7px;
  flex-wrap: wrap;
  margin-top: 14px;
}

.tag-mini {
  font-size: 10.5px;
  padding: 4px 9px;
  border-radius: 999px;
  border: 1px solid var(--ym-border-faint, var(--ym-border-light));
  background: var(--ym-primary-light);
  color: var(--ym-primary);
}

.tag-mini.muted {
  background: var(--ym-bg-soft);
  color: var(--ym-text-sub);
}

.load-more {
  width: fit-content;
  margin: 20px auto 0;
  padding: 11px 18px;
  border-radius: 999px;
  border: 1px solid rgba(139, 94, 60, 0.18);
  background: rgba(255, 253, 248, 0.72);
  color: var(--ym-primary);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}

.load-more.muted {
  color: var(--ym-text-light);
  cursor: default;
}

@media (prefers-reduced-motion: reduce) {
  .screen,
  .sk-avatar::after,
  .sk-line::after {
    animation: none;
  }

  .cl-card,
  .search-action,
  .state-action,
  .load-more,
  .privacy-boundary,
  .privacy-tooltip {
    transition: none;
  }
}

@media (max-width: 1100px) {
  .screen {
    padding: 24px 18px 42px;
  }

  .cl-layout {
    grid-template-columns: 1fr;
  }

  .cl-side {
    position: static;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .cl-search,
  .filter-panel,
  .filter-summary {
    grid-column: 1 / -1;
  }

  .skeleton-grid,
  .cl-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .screen {
    padding: 20px 14px 38px;
  }

  .page-head {
    align-items: stretch;
  }

  .h1 {
    font-size: 30px;
  }

  .cl-side {
    display: flex;
  }

  .section-head {
    align-items: flex-start;
    flex-direction: column;
  }

  .section-tools {
    width: 100%;
    justify-content: space-between;
  }

  .privacy-tooltip {
    left: 0;
    right: auto;
    width: min(260px, calc(100vw - 56px));
    transform-origin: bottom left;
  }

  .privacy-tooltip::before {
    left: 12px;
    right: auto;
  }

  .skeleton-grid,
  .cl-grid {
    grid-template-columns: 1fr;
  }
}
</style>
