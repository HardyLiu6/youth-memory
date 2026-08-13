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
            <view v-if="cityError" class="city-error">
              <text class="filter-hint">{{ cityError }}</text>
              <text class="clear-action" @tap="cls.retryCities">重新加载城市</text>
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

            <view class="advanced-filters" :aria-busy="advancedFiltersApplying">
              <view class="filter-title-row advanced-filter-title-row">
                <text class="sg">班级与毕业年份</text>
                <text class="filter-hint">填写后明确应用</text>
              </view>
              <label class="advanced-filter-field" for="class-filter-input">
                <text class="advanced-filter-label">班级</text>
                <input
                  id="class-filter-input"
                  v-model="classDraft"
                  class="advanced-filter-input"
                  type="text"
                  placeholder="例如：软件 2 班"
                  confirm-type="search"
                  :disabled="advancedFiltersDisabled"
                  @confirm="onApplyAdvancedFilters"
                />
              </label>
              <label class="advanced-filter-field" for="graduation-year-filter-input">
                <text class="advanced-filter-label">毕业年份</text>
                <input
                  id="graduation-year-filter-input"
                  v-model="graduationYearDraft"
                  class="advanced-filter-input"
                  type="text"
                  inputmode="numeric"
                  placeholder="例如：2024"
                  confirm-type="search"
                  :disabled="advancedFiltersDisabled"
                  :aria-invalid="Boolean(graduationYearError)"
                  :aria-describedby="graduationYearError ? 'graduation-year-error' : undefined"
                  @confirm="onApplyAdvancedFilters"
                />
              </label>
              <text
                v-if="graduationYearError"
                id="graduation-year-error"
                class="advanced-filter-error"
                role="alert"
                aria-live="assertive"
              >{{ graduationYearError }}</text>
              <view class="advanced-filter-actions">
                <button
                  type="button"
                  class="advanced-filter-clear"
                  :disabled="advancedFiltersDisabled"
                  @click="onClearFilters"
                >清空筛选</button>
                <button
                  type="button"
                  class="advanced-filter-apply"
                  :disabled="advancedFiltersDisabled"
                  :aria-busy="advancedFiltersApplying"
                  @click="onApplyAdvancedFilters"
                >{{ advancedFiltersApplying ? '应用中...' : '应用筛选' }}</button>
              </view>
            </view>
          </view>

          <view v-if="activeFilterLabels.length" class="filter-summary">
            <view class="summary-head">
              <text>已选筛选</text>
              <button
                type="button"
                class="clear-action clear-button"
                :disabled="advancedFiltersDisabled"
                @click="onClearFilters"
              >清空</button>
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

          <view v-if="loading && users.length === 0" class="skeleton-grid">
            <view v-for="n in 6" :key="n" class="card skeleton-card">
              <view class="sk-avatar" />
              <view class="sk-lines">
                <view class="sk-line short" />
                <view class="sk-line" />
              </view>
            </view>
          </view>

          <view v-else-if="error && users.length === 0" class="state-card state-error">
            <text class="state-title">同学录暂时无法加载</text>
            <text class="state-copy">{{ error }}</text>
            <view class="state-action soft" @tap="onRetry">重新加载</view>
          </view>

          <view v-else-if="users.length === 0" class="state-card state-empty">
            <text class="state-title">暂时没有同学加入该筛选范围</text>
            <text class="state-copy">你可以清空筛选条件，也可以切换城市或状态后再试。</text>
            <button
              type="button"
              class="state-action soft"
              :disabled="advancedFiltersDisabled"
              @click="onClearFilters"
            >查看全部</button>
          </view>

          <view v-else class="cl-grid">
            <view
              v-for="u in users"
              :key="u.userId"
              class="card cl-card hover"
              @tap="onUserTap(u)"
            >
              <view class="top">
                <image v-if="cls.avatarUrl(u.userId)" class="avatar av avatar-image" :src="cls.avatarUrl(u.userId)" mode="aspectFill" />
                <view v-else class="avatar av" :style="{ background: userColor(u) }">{{ userInitial(u) }}</view>
                <view class="user-heading">
                  <text class="u-name">{{ userName(u) }}</text>
                  <text class="u-ct">{{ userMeta(u) }}</text>
                </view>
              </view>

              <text v-if="u.bio" class="bio">{{ u.bio }}</text>

              <view class="meta">
                <text v-if="userStatusLabel(u)" class="tag-mini" :style="{ color: userStatusColor(u) }">{{ userStatusLabel(u) }}</text>
                <text v-for="contact in u.contacts" :key="contact.type" class="tag-mini">{{ contact.maskedValue }}</text>
              </view>
            </view>
          </view>

          <view v-if="error && users.length > 0" class="load-error">
            <text>{{ error }}</text>
            <text class="clear-action" @tap="onLoadMore">重试加载</text>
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
import { computed, onBeforeUnmount, onMounted } from 'vue'
import YmPageAccessState from '@/components/ym-page-access-state/ym-page-access-state.vue'
import YmTopnav from '@/components/ym-topnav/ym-topnav.vue'
import { useClassmates } from '@/modules/classmates/use-classmates'
import { useClassmatesPageFilters } from './classmates-page-filters'
import { useActivePageAccess } from '@/modules/auth/page-access'
import { useAuthStore } from '@/stores/auth'
import {
  CURRENT_STATUS_CONFIG,
  getStatusColor,
  getStatusLabel,
} from '@/modules/classmates/config'
import { ymToast } from '@/modules/feedback/use-feedback'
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
  showToast: ymToast,
})
const {
  users,
  loading,
  error,
  total,
  page,
  hasMore,
  keyword,
  cityCode,
  currentStatus,
  className,
  graduationYear,
  graduationYearError,
  cityOptions,
  cityError,
} = cls

const advancedFilters = useClassmatesPageFilters({
  loading,
  className,
  graduationYear,
  graduationYearError,
  applyAdvancedFilters: cls.applyAdvancedFilters,
  clearFilters: cls.clearFilters,
})
const {
  classDraft,
  graduationYearDraft,
  applying: advancedFiltersApplying,
  disabled: advancedFiltersDisabled,
} = advancedFilters

const cityFilterOptions = computed<FilterOption<string>[]>(() => [
  { label: '全部城市', value: '' },
  ...cityOptions.value,
])

const statusFilterOptions: Array<FilterOption<CurrentStatus | ''> & { color: string }> = [
  { label: '不限状态', value: '', color: 'var(--ym-text-sub)' },
  ...Object.entries(CURRENT_STATUS_CONFIG).map(([value, item]) => ({
    label: item.label,
    value: value as CurrentStatus,
    color: item.color,
  })),
]

const activeFilterLabels = computed(() => {
  const labels: string[] = []
  const cleanKeyword = keyword.value.trim()
  const city = cityFilterOptions.value.find((item) => item.value === cityCode.value)
  const status = statusFilterOptions.find((item) => item.value === currentStatus.value)

  if (cleanKeyword) labels.push(`关键词：${cleanKeyword}`)
  if (city?.value) labels.push(`城市：${city.label}`)
  if (status?.value) labels.push(`状态：${status.label}`)

  labels.push(...advancedFilters.advancedFilterLabels.value)

  return labels
})

const resultTitle = computed(() => {
  if (loading.value && users.value.length === 0) return '正在读取同学录'
  return `${total.value} 位同学`
})

const resultSubtitle = computed(() => {
  if (activeFilterLabels.value.length) return activeFilterLabels.value.join(' · ')
  return '按搜索和筛选查看同学录范围'
})

const loadMoreText = computed(() => (loading.value ? '加载中...' : '加载更多'))
const canLoadMore = computed(() => hasMore.value && !loading.value)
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
  if (u.className) parts.push(u.className)
  if (u.major) parts.push(u.major)
  if (u.graduationYear) parts.push(`${u.graduationYear} 届`)
  const controlledCityName = cls.cityName(u.currentCityCode)
  if (controlledCityName) parts.push(controlledCityName)
  return parts.join(' · ')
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

function onApplyAdvancedFilters() {
  void advancedFilters.apply()
}

function onClearFilters() {
  void advancedFilters.clear()
}

function onLoadMore() {
  if (hasMore.value && !loading.value) {
    cls.loadMore()
  }
}

function onRetry() {
  cls.search(true)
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
    return Promise.all([cls.loadCities(), cls.search(true)]).then(() => undefined)
  })
})

onBeforeUnmount(() => cls.cleanup())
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

.city-error {
  margin-top: 9px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.filter-panel {
  padding: 16px;
}

.status-title-row {
  margin-top: 16px;
}

.advanced-filters {
  display: grid;
  gap: 10px;
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--ym-border-faint, var(--ym-border-light));
}

.advanced-filter-title-row {
  margin-bottom: 1px;
}

.advanced-filter-field {
  display: grid;
  gap: 6px;
}

.advanced-filter-label {
  color: var(--ym-text-sub);
  font-size: 11.5px;
  font-weight: 700;
}

.advanced-filter-input {
  box-sizing: border-box;
  width: 100%;
  min-height: 38px;
  padding: 8px 11px;
  border: 1px solid rgba(139, 94, 60, 0.14);
  border-radius: 10px;
  outline: none;
  background: rgba(255, 253, 248, 0.72);
  color: var(--ym-text-main);
  font-size: 12.5px;
  transition: border-color 0.16s, box-shadow 0.16s;
}

.advanced-filter-input:focus {
  border-color: var(--ym-primary);
  box-shadow: 0 0 0 3px rgba(139, 94, 60, 0.1);
}

.advanced-filter-input:disabled {
  cursor: not-allowed;
  opacity: 0.62;
}

.advanced-filter-error {
  color: var(--ym-danger, #a03f35);
  font-size: 11.5px;
  line-height: 1.55;
}

.advanced-filter-apply {
  min-height: 38px;
  padding: 8px 14px;
  border: 0;
  border-radius: 10px;
  background: var(--ym-primary);
  color: #fffdf8;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.advanced-filter-actions {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr);
  gap: 8px;
}

.advanced-filter-clear {
  min-height: 38px;
  padding: 8px 11px;
  border: 1px solid rgba(139, 94, 60, 0.18);
  border-radius: 10px;
  background: rgba(255, 253, 248, 0.72);
  color: var(--ym-primary);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.advanced-filter-apply:focus-visible,
.advanced-filter-clear:focus-visible,
.clear-button:focus-visible,
.state-action:focus-visible {
  outline: 3px solid rgba(139, 94, 60, 0.2);
  outline-offset: 2px;
}

.advanced-filter-apply:disabled,
.advanced-filter-clear:disabled,
.clear-button:disabled,
.state-action:disabled {
  cursor: not-allowed;
  opacity: 0.58;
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

.clear-button {
  min-height: 28px;
  margin: -5px -8px -5px 0;
  padding: 5px 8px;
  border: 0;
  background: transparent;
  font: inherit;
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

.load-error {
  margin-top: 16px;
  display: flex;
  justify-content: center;
  gap: 12px;
  color: var(--ym-text-sub);
  font-size: 12px;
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
