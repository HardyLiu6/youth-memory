<template>
  <view class="cl-page">
    <YmNavbar />

    <view class="cl-head">
      <view class="cl-title">同学录</view>
    </view>

    <!-- 搜索框 -->
    <view class="cl-search">
      <view class="cl-search-icon">
        <wd-icon name="search" size="16px" />
      </view>
      <input
        v-model="keyword"
        class="cl-search-input"
        placeholder="搜索昵称 / 真实姓名（需对方公开）"
        confirm-type="search"
        @confirm="onSearch"
      />
      <view v-if="keyword" class="cl-search-clear" @tap="clearKeyword">
        <wd-icon name="close" size="14px" />
      </view>
    </view>

    <!-- 筛选 -->
    <scroll-view scroll-x class="cl-filters" :show-scrollbar="false">
      <view class="cl-filter-group">
        <view
          :class="['cl-chip', { active: !cityCode }]"
          @tap="setCityFilter('')"
        >
          全部城市
        </view>
        <view
          v-for="city in cityChips"
          :key="city.value"
          :class="['cl-chip', { active: cityCode === city.value }]"
          @tap="setCityFilter(city.value)"
        >
          {{ city.label }}
        </view>
      </view>
    </scroll-view>

    <scroll-view scroll-x class="cl-filters cl-filters-2" :show-scrollbar="false">
      <view class="cl-filter-group">
        <view
          :class="['cl-chip', { active: !currentStatus }]"
          @tap="setStatusFilter('')"
        >
          不限状态
        </view>
        <view
          v-for="status in statusOptions"
          :key="status"
          :class="['cl-chip', { active: currentStatus === status }]"
          @tap="setStatusFilter(status)"
        >
          {{ getStatusLabel(status as CurrentStatus) }}
        </view>
      </view>
    </scroll-view>

    <!-- 列表 -->
    <template v-if="loading && users.length === 0">
      <view class="cl-loading-hint">加载中…</view>
    </template>
    <template v-else-if="error">
      <view class="cl-error-hint">{{ error }}</view>
    </template>
    <template v-else-if="users.length === 0">
      <view class="cl-empty">
        <view class="cl-empty-mark">空</view>
        <view class="cl-empty-text">没有找到匹配的同学</view>
      </view>
    </template>
    <template v-else>
      <view class="cl-list-card">
        <view
          v-for="user in users"
          :key="user.userId"
          class="cl-row"
          @tap="goDetail(user)"
        >
          <view
            class="cl-avatar"
            :style="{ background: getAvatarColor(user.nickname || user.realName || '同') }"
          >
            {{ getAvatarText(user.nickname, user.realName) }}
          </view>
          <view class="cl-info">
            <view class="cl-name">{{ user.nickname || user.realName || '同学' }}</view>
            <view class="cl-meta">
              <text v-if="user.currentCityCode">{{ getCityLabel(user.currentCityCode) }}</text>
              <text v-if="user.currentCityCode && user.currentStatus"> · </text>
              <text v-if="user.currentStatus" :style="{ color: getStatusColor(user.currentStatus) }">
                {{ getStatusLabel(user.currentStatus) }}
              </text>
              <text v-if="!user.currentCityCode && !user.currentStatus" class="cl-meta-hidden">
                资料未公开
              </text>
            </view>
          </view>
          <view class="cl-arrow">›</view>
        </view>
      </view>

      <view
        v-if="hasMore"
        class="cl-load-more"
        @tap="loadMore"
      >
        <text v-if="loading">加载中…</text>
        <text v-else>加载更多</text>
      </view>
      <view v-else class="cl-list-end">
        第 {{ page }} 页 · 共 {{ Math.ceil(total / 20) }} 页 · 已应用可见性过滤
      </view>
    </template>

    <YmTabBar :active="1" />
  </view>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import YmNavbar from '@/components/ym-navbar/ym-navbar.vue'
import YmTabBar from '@/components/ym-tab-bar/ym-tab-bar.vue'
import { useClassmates } from '@/modules/classmates/use-classmates'
import { getStatusLabel, getStatusColor } from '@/modules/classmates/config'
import type { CurrentStatus, DirectoryUser } from '@/types'

const {
  users,
  loading,
  error,
  page,
  total,
  hasMore,
  keyword,
  cityCode,
  currentStatus,
  search,
  loadMore,
  setKeyword,
  setCityFilter,
  setStatusFilter,
} = useClassmates()

const cityChips = ref([
  { label: '北京', value: 'beijing' },
  { label: '上海', value: 'shanghai' },
  { label: '深圳', value: 'shenzhen' },
  { label: '广州', value: 'guangzhou' },
  { label: '成都', value: 'chengdu' },
])

const statusOptions = ref<CurrentStatus[]>([
  'WORKING',
  'POSTGRADUATE',
  'OVERSEAS',
  'JOB_SEEKING',
  'FREELANCE',
  'OTHER',
])

onMounted(() => {
  search(true)
})

function onSearch() {
  search(true)
}

function clearKeyword() {
  setKeyword('')
  search(true)
}

function getCityLabel(code: string): string {
  const city = cityChips.value.find((c) => c.value === code)
  return city?.label || code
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

function getAvatarText(nickname?: string, realName?: string): string {
  const name = nickname || realName || '同'
  return name.charAt(0) || '同'
}

function goDetail(_user: DirectoryUser) {
  // 用户详情页待后续实现
  uni.showToast({ title: '详情页待实现', icon: 'none' })
}
</script>

<style lang="scss" scoped>
.cl-page {
  min-height: 100vh;
  padding: 0 36rpx 220rpx;
}

.cl-head {
  padding: 16rpx 0 20rpx;
}

.cl-title {
  font-family: var(--display);
  font-size: 48rpx;
  font-weight: 700;
  color: var(--ym-text-main);
}

/* 搜索框 */
.cl-search {
  display: flex;
  align-items: center;
  gap: 18rpx;
  padding: 22rpx 28rpx;
  background: var(--ym-paper);
  border: 1rpx solid var(--ym-border-light);
  border-radius: 999rpx;
}

.cl-search-icon {
  color: var(--ym-text-sub);
  flex-shrink: 0;
}

.cl-search-input {
  flex: 1;
  font-size: 26rpx;
  color: var(--ym-text-main);
}

.cl-search-clear {
  padding: 8rpx;
  color: var(--ym-text-light);
  flex-shrink: 0;
}

/* 筛选 */
.cl-filters {
  white-space: nowrap;
  margin-top: 20rpx;
}

.cl-filters-2 {
  margin-top: 12rpx;
}

.cl-filter-group {
  display: inline-flex;
  gap: 14rpx;
}

.cl-chip {
  display: inline-flex;
  align-items: center;
  padding: 14rpx 26rpx;
  font-size: 24rpx;
  font-weight: 500;
  color: var(--ym-text-sub);
  background: var(--ym-paper);
  border: 1rpx solid var(--ym-border-light);
  border-radius: 999rpx;
  white-space: nowrap;
  flex-shrink: 0;
}

.cl-chip.active {
  background: var(--ym-primary);
  border-color: var(--ym-primary);
  color: #fff;
}

/* 列表 */
.cl-list-card {
  margin-top: 24rpx;
  padding: 0 28rpx;
  background: linear-gradient(145deg, rgba(255, 253, 248, 0.98), rgba(250, 245, 237, 0.95));
  border: 1rpx solid var(--ym-border-light);
  border-radius: 24rpx;
  box-shadow: 0 12rpx 36rpx rgba(55, 42, 28, 0.08);
}

.cl-row {
  display: flex;
  align-items: center;
  gap: 24rpx;
  padding: 26rpx 0;
  border-bottom: 1rpx solid var(--ym-border-light);
}

.cl-row:last-child {
  border-bottom: 0;
}

.cl-avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 80rpx;
  height: 80rpx;
  font-size: 34rpx;
  font-weight: 700;
  color: #fff;
  border-radius: 50%;
  flex-shrink: 0;
}

.cl-info {
  flex: 1;
  min-width: 0;
}

.cl-name {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.cl-meta {
  margin-top: 6rpx;
  font-size: 22rpx;
  color: var(--ym-text-sub);
  display: flex;
  flex-wrap: wrap;
  gap: 7rpx;
}

.cl-meta-hidden {
  font-size: 20rpx;
  color: var(--ym-text-light);
  background: var(--ym-bg);
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
  border: 1rpx solid var(--ym-border-light);
}

.cl-arrow {
  color: var(--ym-text-light);
  font-size: 32rpx;
}

/* 加载更多 */
.cl-load-more {
  padding: 28rpx 0;
  text-align: center;
  font-size: 26rpx;
  color: var(--ym-primary);
}

.cl-list-end {
  padding: 28rpx 0;
  text-align: center;
  font-size: 22rpx;
  color: var(--ym-text-light);
}

/* 空状态 */
.cl-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20rpx;
  padding: 80rpx 40rpx;
  text-align: center;
}

.cl-empty-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 96rpx;
  height: 96rpx;
  font-size: 28rpx;
  color: var(--ym-primary);
  background: var(--ym-primary-light);
  border-radius: 50%;
}

.cl-empty-text {
  font-size: 26rpx;
  color: var(--ym-text-sub);
}

.cl-loading-hint,
.cl-error-hint {
  padding: 60rpx 0;
  text-align: center;
  font-size: 26rpx;
  color: var(--ym-text-sub);
}
</style>
