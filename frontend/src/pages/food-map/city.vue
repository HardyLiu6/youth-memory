<template>
  <view class="cm-page">
    <YmNavbar :title="cityName" show-back />

    <view class="cm-head-info">
      <view class="cm-head-title">{{ cityName }}</view>
      <view class="cm-head-meta" v-if="cityInfo">
        {{ cityInfo.visibleMemberCount }} 位同学 · {{ cityInfo.openToMeetCount }} 可约饭
      </view>
    </view>

    <!-- 筛选 -->
    <scroll-view scroll-x class="cm-filters" :show-scrollbar="false">
      <view class="cm-filter-group">
        <view
          :class="['cm-chip', { active: !statusFilter }]"
          @tap="handleStatusFilter('')"
        >
          全部
        </view>
        <view
          v-for="status in statusOptions"
          :key="status"
          :class="['cm-chip', { active: statusFilter === status }]"
          @tap="handleStatusFilter(status)"
        >
          {{ getAvailabilityLabel(status) }}
        </view>
        <view
          :class="['cm-chip', { active: tagFilter === 'COFFEE' }]"
          @tap="toggleTagFilter('COFFEE')"
        >
          咖啡
        </view>
        <view
          :class="['cm-chip', { active: tagFilter === 'WEEKEND_MEAL' }]"
          @tap="toggleTagFilter('WEEKEND_MEAL')"
        >
          周末饭局
        </view>
      </view>
    </scroll-view>

    <!-- 成员列表 -->
    <template v-if="membersLoading && members.length === 0">
      <view class="cm-loading-hint">加载中…</view>
    </template>
    <template v-else-if="membersError">
      <view class="cm-error-hint">{{ membersError }}</view>
    </template>
    <template v-else-if="members.length === 0">
      <view class="cm-empty">
        <view class="cm-empty-mark">·</view>
        <view class="cm-empty-text">
          这个筛选范围暂时还没有同学加入地图。
        </view>
      </view>
    </template>
    <template v-else>
      <view
        v-for="member in members"
        :key="member.userId"
        class="cm-member-card"
      >
        <view class="cm-member-top">
          <view
            class="cm-avatar"
            :style="{ background: getAvatarColor(member.nickname || '同') }"
          >
            {{ getAvatarText(member.nickname, member.realName) }}
          </view>
          <view class="cm-member-info">
            <view class="cm-member-name">
              {{ member.nickname || member.realName || '同学' }}
            </view>
            <view class="cm-member-city">
              {{ cityName }}<text v-if="member.locationText"> · {{ member.locationText }}</text>
            </view>
          </view>
          <view
            :class="['cm-stamp', getStampClass(member.availabilityStatus)]"
          >
            {{ getAvailabilityLabel(member.availabilityStatus) }}
          </view>
        </view>

        <view v-if="member.message" class="cm-member-msg">
          {{ member.message }}
        </view>

        <view v-if="member.foodTags.length" class="cm-member-tags">
          <view
            v-for="tag in member.foodTags"
            :key="tag"
            class="cm-tag-mini"
          >
            {{ getTagLabel(tag) }}
          </view>
        </view>

        <!-- 联系方式 -->
        <view v-if="member.contacts && member.contacts.length" class="cm-contacts">
          <view
            v-for="contact in member.contacts"
            :key="contact.id"
            :class="['cm-contact-row', { locked: !contact.maskedValue }]"
            @tap="handleContactTap(member.userId, contact)"
          >
            <view class="cm-contact-label">
              {{ getContactTypeLabel(contact.contactType) }}
              <text v-if="contact.maskedValue">（对方已公开）</text>
              <text v-else>（对方未公开）</text>
            </view>
            <view class="cm-contact-value">
              <text v-if="revealedContacts[`${member.userId}-${contact.contactType}`]">
                {{ revealedContacts[`${member.userId}-${contact.contactType}`] }}
              </text>
              <text v-else-if="contact.maskedValue">{{ contact.maskedValue }}</text>
              <text v-else>对方未公开</text>
              <text
                v-if="contact.maskedValue && !revealedContacts[`${member.userId}-${contact.contactType}`]"
                class="cm-contact-action"
              >
                查看
              </text>
            </view>
          </view>
        </view>

        <view class="cm-member-updated">
          <text v-if="isStale(member.updatedAt)" class="cm-stale">
            ⏱ 资料较久未更新（&gt;12 个月）
          </text>
          <text class="cm-updated-time">
            资料更新于 {{ formatRelativeTime(member.updatedAt) }}
          </text>
        </view>
      </view>

      <!-- 加载更多 -->
      <view
        v-if="hasMoreMembers"
        class="cm-load-more"
        @tap="loadMoreMembers"
      >
        <text v-if="membersLoading">加载中…</text>
        <text v-else>加载更多</text>
      </view>
      <view v-else-if="members.length > 0" class="cm-list-end">
        已加载全部
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, onBeforeUnmount } from 'vue'
import YmNavbar from '@/components/ym-navbar/ym-navbar.vue'
import { useFoodMap } from '@/modules/food-map/use-food-map'
import {
  AVAILABILITY_STATUS_CONFIG,
  FOOD_TAG_CONFIG,
} from '@/modules/food-map/config'
import { isStale, formatRelativeTime } from '@/utils'
import { userApi } from '@/api'
import type { AvailabilityStatus, FoodTag, ContactType, UserContact } from '@/types'

const {
  members,
  membersLoading,
  membersError,
  memberTotal,
  hasMoreMembers,
  loadMembers,
  loadMoreMembers,
  selectedCity,
  statusFilter,
  tagFilter,
  cities,
} = useFoodMap()

const cityName = ref('')
const cityCode = ref('')
const cityInfo = ref(selectedCity.value)
const revealedContacts = reactive<Record<string, string>>({})
const revealTimers = ref<Record<string, ReturnType<typeof setTimeout>>>({})

const statusOptions = ref<AvailabilityStatus[]>([
  'OPEN_TO_MEET',
  'LIMITED_AVAILABILITY',
  'PASSING_BY',
])

onMounted(() => {
  const pages = getCurrentPages()
  const currentPage = pages[pages.length - 1] as any
  const options = currentPage?.$page?.options || currentPage?.options || {}
  cityCode.value = decodeURIComponent(options.cityCode || '')
  cityName.value = decodeURIComponent(options.cityName || '')

  if (!cityInfo.value && cityCode.value) {
    cityInfo.value = cities.value.find((c) => c.cityCode === cityCode.value) || null
  }

  if (cityCode.value) {
    loadMembers(cityCode.value, true)
  }
})

onBeforeUnmount(() => {
  Object.values(revealTimers.value).forEach(clearTimeout)
})

function handleStatusFilter(status: AvailabilityStatus | '') {
  statusFilter.value = status
  if (cityCode.value) {
    loadMembers(cityCode.value, true)
  }
}

function toggleTagFilter(tag: FoodTag | '') {
  tagFilter.value = tagFilter.value === tag ? '' : tag
  if (cityCode.value) {
    loadMembers(cityCode.value, true)
  }
}

function getAvailabilityLabel(status: AvailabilityStatus): string {
  return AVAILABILITY_STATUS_CONFIG[status]?.label || status
}

function getTagLabel(tag: FoodTag): string {
  return FOOD_TAG_CONFIG[tag]?.label || tag
}

function getStampClass(status: AvailabilityStatus): string {
  return AVAILABILITY_STATUS_CONFIG[status]?.stampClass || ''
}

function getContactTypeLabel(type: ContactType): string {
  return type === 'WECHAT' ? '微信' : '联系邮箱'
}

function getAvatarText(nickname?: string, realName?: string): string {
  const name = nickname || realName || '同'
  return name.charAt(0) || '同'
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

function handleContactTap(userId: string, contact: UserContact) {
  if (contact.maskedValue) {
    revealContact(userId, contact.contactType)
  }
}

async function revealContact(userId: string, contactType: ContactType) {
  const key = `${userId}-${contactType}`
  if (revealedContacts[key]) return

  try {
    const res = await userApi.revealContact(userId, contactType)
    revealedContacts[key] = res.value

    // 60 秒后恢复脱敏
    if (revealTimers.value[key]) {
      clearTimeout(revealTimers.value[key])
    }
    revealTimers.value[key] = setTimeout(() => {
      delete revealedContacts[key]
    }, 60000)
  } catch {
    uni.showToast({ title: '查看失败，请稍后重试', icon: 'none' })
  }
}
</script>

<style lang="scss" scoped>
.cm-page {
  min-height: 100vh;
  padding: 0 36rpx 48rpx;
}

.cm-head-info {
  padding: 8rpx 0 16rpx;
}

.cm-head-title {
  font-size: 38rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.cm-head-meta {
  margin-top: 8rpx;
  font-size: 22rpx;
  color: var(--ym-text-sub);
}

.cm-filters {
  white-space: nowrap;
  margin: 0 -36rpx 24rpx;
  padding: 0 36rpx;
}

.cm-filter-group {
  display: inline-flex;
  gap: 14rpx;
}

.cm-chip {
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

.cm-chip.active {
  background: var(--ym-primary);
  border-color: var(--ym-primary);
  color: #fff;
}

/* 成员卡片 */
.cm-member-card {
  padding: 30rpx;
  margin-bottom: 24rpx;
  background: linear-gradient(145deg, rgba(255, 253, 248, 0.98), rgba(250, 245, 237, 0.95));
  border: 1rpx solid var(--ym-border-light);
  border-radius: 24rpx;
  box-shadow: 0 12rpx 36rpx rgba(55, 42, 28, 0.08);
}

.cm-member-top {
  display: flex;
  align-items: center;
  gap: 22rpx;
}

.cm-avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 84rpx;
  height: 84rpx;
  font-size: 36rpx;
  font-weight: 700;
  color: #fff;
  border-radius: 50%;
  flex-shrink: 0;
}

.cm-member-info {
  flex: 1;
  min-width: 0;
}

.cm-member-name {
  font-size: 30rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.cm-member-city {
  margin-top: 6rpx;
  font-size: 22rpx;
  color: var(--ym-text-sub);
}

/* 状态印章 */
.cm-stamp {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  padding: 8rpx 18rpx;
  font-size: 20rpx;
  font-weight: 700;
  letter-spacing: 0.02em;
  border: 2rpx dashed currentColor;
  border-radius: 12rpx;
  transform: rotate(-1.5deg);
  background: rgba(255, 253, 248, 0.6);
  flex-shrink: 0;
}

.cm-stamp::before {
  content: '';
  width: 10rpx;
  height: 10rpx;
  border-radius: 50%;
  background: currentColor;
}

.cm-stamp.stamp-open {
  color: var(--ym-film);
}

.cm-stamp.stamp-limited {
  color: var(--ym-campus-blue);
}

.cm-stamp.stamp-passing {
  color: var(--ym-text-sub);
}

.cm-member-msg {
  margin-top: 22rpx;
  font-size: 26rpx;
  line-height: 1.6;
  color: var(--ym-text-sub);
}

.cm-member-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 20rpx;
}

.cm-tag-mini {
  padding: 6rpx 16rpx;
  font-size: 20rpx;
  color: var(--ym-primary);
  background: var(--ym-primary-light);
  border: 1rpx solid var(--ym-border-light);
  border-radius: 999rpx;
}

/* 联系方式 */
.cm-contacts {
  margin-top: 24rpx;
}

.cm-contact-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20rpx 24rpx;
  background: var(--ym-bg);
  border: 2rpx dashed var(--ym-border-light);
  border-radius: 20rpx;
}

.cm-contact-row.locked {
  opacity: 0.7;
}

.cm-contact-label {
  font-size: 24rpx;
  color: var(--ym-text-sub);
}

.cm-contact-value {
  display: flex;
  align-items: center;
  gap: 12rpx;
  font-size: 24rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.cm-contact-row.locked .cm-contact-value {
  color: var(--ym-text-light);
}

.cm-contact-action {
  padding: 6rpx 16rpx;
  font-size: 20rpx;
  font-weight: 600;
  color: var(--ym-primary);
  background: var(--ym-primary-light);
  border-radius: 999rpx;
}

/* 更新时间 */
.cm-member-updated {
  display: flex;
  flex-wrap: wrap;
  gap: 16rpx;
  margin-top: 16rpx;
}

.cm-stale {
  font-size: 20rpx;
  font-weight: 600;
  color: var(--ym-film);
  background: rgba(196, 111, 63, 0.1);
  padding: 6rpx 16rpx;
  border-radius: 999rpx;
}

.cm-updated-time {
  font-size: 20rpx;
  color: var(--ym-text-light);
}

/* 加载更多 */
.cm-load-more {
  padding: 28rpx 0;
  text-align: center;
  font-size: 26rpx;
  color: var(--ym-primary);
}

.cm-list-end {
  padding: 28rpx 0;
  text-align: center;
  font-size: 22rpx;
  color: var(--ym-text-light);
}

/* 空状态 */
.cm-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20rpx;
  padding: 80rpx 40rpx;
  text-align: center;
}

.cm-empty-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 108rpx;
  height: 108rpx;
  font-size: 40rpx;
  font-weight: 700;
  color: var(--ym-primary);
  background: var(--ym-primary-light);
  border-radius: 50%;
}

.cm-empty-text {
  font-size: 26rpx;
  line-height: 1.6;
  color: var(--ym-text-sub);
}

.cm-loading-hint,
.cm-error-hint {
  padding: 60rpx 0;
  text-align: center;
  font-size: 26rpx;
  color: var(--ym-text-sub);
}
</style>
