<template>
  <view v-if="accessState === 'active'" class="page">
    <YmTopnav active="foodmap" />

    <view class="screen">
      <view class="breadcrumb">
        <view class="crumb" @tap="goFoodMap">
          <svg class="ci" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>
          <text>蹭饭地图</text>
        </view>
        <text class="crumb-sep">›</text>
        <view class="crumb current"><text>{{ cityName }} · {{ totalCount }} 位同学</text></view>
      </view>

      <view class="page-head">
        <text class="h1">{{ cityName }}</text>
        <view class="ph-right"><text class="tiny">共 {{ totalCount }} 位同学</text></view>
      </view>

      <view class="cm-layout">
        <!-- 侧边筛选 -->
        <view class="cm-side">
          <view class="card sf">
            <text class="sg">关键词</text>
            <input v-model="keyword" class="keyword-input" placeholder="搜索昵称或留言" confirm-type="search" @confirm="applyFilters" />
          </view>
          <view class="card sf">
            <text class="sg">状态</text>
            <view class="opts">
              <view
                v-for="s in statusOptions"
                :key="s.value"
                class="opt"
                :class="{ on: localStatus === s.value }"
                @tap="setLocalStatus(s.value)"
              >
                <view v-if="s.value" class="d" :style="{ background: s.dot }" />
                <text>{{ s.label }}</text>
              </view>
            </view>
          </view>
          <view class="card sf">
            <text class="sg">标签</text>
            <view class="opts">
              <view
                v-for="t in tagOptions"
                :key="t.value"
                class="opt"
                :class="{ on: localTag === t.value }"
                @tap="setLocalTag(t.value)"
              >
                <text>{{ t.label }}</text>
              </view>
            </view>
          </view>
        </view>

        <!-- 成员网格 -->
        <view>
          <view v-if="fm.optionsError.value" class="loading-tip error-tip">
            <text>{{ fm.optionsError.value }}</text>
            <text class="state-action" @tap="fm.loadOptions()">重试</text>
          </view>
          <view v-if="invalidCity" class="loading-tip error-tip">城市不在可用目录中，请返回地图重新选择</view>
          <view v-else-if="catalogError" class="loading-tip error-tip">
            <text>{{ catalogError }}</text>
            <text class="state-action" @tap="initializeCity">重试</text>
          </view>
          <view v-else-if="fm.membersLoading.value && displayMembers.length === 0" class="loading-tip">加载中...</view>
          <view v-else-if="fm.membersError.value && displayMembers.length === 0" class="loading-tip error-tip">
            <text>{{ fm.membersError.value }}</text>
            <text class="state-action" @tap="loadCityMembers">重试</text>
          </view>
          <view v-else-if="displayMembers.length === 0" class="loading-tip">这个筛选范围暂时还没有同学加入地图。你可以先完善自己的蹭饭资料。</view>
          <view class="cm-grid">
            <view v-for="m in displayMembers" :key="m.userId" class="card member hover">
              <view class="member-top">
                <image v-if="avatarUrl(m)" class="avatar av avatar-image" :src="avatarUrl(m)" mode="aspectFill" @error="handleAvatarError(m)" />
                <view v-else class="avatar av" :style="{ background: memberColor(m) }">{{ memberInitial(m) }}</view>
                <view class="mi">
                  <text class="mi-b">{{ memberName(m) }}</text>
                  <text class="mi-ct">{{ cityName }}</text>
                </view>
                <view class="stamp" :class="stampClass(m.availabilityStatus)">{{ statusLabel(m.availabilityStatus) }}</view>
              </view>
              <text v-if="m.message" class="member-msg">{{ m.message }}</text>
              <view v-if="memberTags(m).length" class="member-tags">
                <text v-for="t in memberTags(m)" :key="t" class="tag-mini">{{ t }}</text>
              </view>
              <view v-if="m.contacts && m.contacts.length" class="contact-row" :class="{ locked: !hasVisibleContact(m) }">
                <text class="cl">{{ contactLabelForMember(m) }}</text>
                <view class="cv">
                  <text>{{ contactDisplay(m) }}</text>
                  <text v-if="contactRemaining(m)" class="reveal-countdown">{{ contactRemaining(m) }} 秒</text>
                  <view v-if="!hasContactReveal(m) && hasVisibleContact(m)" class="reveal-btn" @tap.stop="revealContact(m)">
                    {{ contactLoading(m) ? '加载中' : '查看' }}
                  </view>
                </view>
              </view>
              <text v-if="contactError(m)" class="contact-error">{{ contactError(m) }}</text>
              <view v-if="m.updatedAt && isStale(m.updatedAt)" class="stale">
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>
                <text>资料较久未更新</text>
              </view>
            </view>
          </view>

          <view v-if="fm.membersError.value && displayMembers.length > 0" class="loading-tip error-tip">
            <text>{{ fm.membersError.value }}</text>
            <text class="state-action" @tap="loadMore">重试</text>
          </view>

          <view v-if="hasMore" class="load-more" @tap="loadMore()">{{ fm.membersLoading.value ? '加载中...' : '加载更多 ›' }}</view>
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
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import YmPageAccessState from '@/components/ym-page-access-state/ym-page-access-state.vue'
import YmTopnav from '@/components/ym-topnav/ym-topnav.vue'
import { useFoodMap } from '@/modules/food-map/use-food-map'
import { useActivePageAccess } from '@/modules/auth/page-access'
import { useAuthStore } from '@/stores/auth'
import { AVAILABILITY_STATUS_CONFIG, FOOD_TAG_CONFIG } from '@/modules/food-map/config'
import { getContactTypeLabel } from '@/modules/profile/contact-type'
import { createRevealKey, createRevealState } from '@/modules/profile/reveal-state'
import { createAvatarResolver } from '@/modules/profile/avatar-resolver'
import { foodMapApi, mediaApi, userApi } from '@/api'
import { isStale } from '@/utils'
import type { FoodMapMember, AvailabilityStatus, FoodTag, UserContact } from '@/types'

const fm = useFoodMap()
const authStore = useAuthStore()
const {
  accessState,
  initialize: initializePageAccess,
  retry: retryPageAccess,
} = useActivePageAccess(authStore, {
  reLaunch: uni.reLaunch,
  showToast: uni.showToast,
})

const cityCode = ref('')
const cityName = ref('城市')
const keyword = ref('')
const invalidCity = ref(false)
const catalogError = ref('')
const hasMore = computed(() => fm.hasMoreMembers.value)
const localStatus = ref<AvailabilityStatus | ''>('')
const localTag = ref<FoodTag | ''>('')
const revealState = createRevealState()
const avatarResolver = createAvatarResolver(mediaApi.getAccessUrl)
const revealActivity = ref(0)

const statusOptions = computed(() => [
  { value: '' as AvailabilityStatus | '', label: '全部', dot: 'var(--ym-text-sub)' },
  ...(fm.options.value?.availabilityStatuses || []).map((value) => ({
    value,
    label: AVAILABILITY_STATUS_CONFIG[value]?.label || value,
    dot: AVAILABILITY_STATUS_CONFIG[value]?.dotColor || 'var(--ym-text-sub)',
  })),
])
const tagOptions = computed<Array<{ value: FoodTag | ''; label: string }>>(() => [
  { value: '', label: '全部' },
  ...(fm.options.value?.foodTags || []).map((value) => ({
    value,
    label: FOOD_TAG_CONFIG[value]?.label || value,
  })),
])

const displayMembers = computed(() => fm.members.value)
const totalCount = computed(() => fm.memberTotal.value)

function statusLabel(s: AvailabilityStatus) {
  return AVAILABILITY_STATUS_CONFIG[s]?.label || s
}
function stampClass(s: AvailabilityStatus) {
  return AVAILABILITY_STATUS_CONFIG[s]?.stampClass || ''
}
function memberName(m: FoodMapMember) {
  return m.nickname || m.realName || '同学'
}
function memberInitial(m: FoodMapMember) {
  return memberName(m).charAt(0)
}
function memberColor(m: FoodMapMember) {
  const colors = ['var(--ym-film)', 'var(--ym-campus-blue)', 'var(--ym-campus-green)', 'var(--ym-primary)']
  return colors[memberName(m).charCodeAt(0) % colors.length]
}
function memberTags(m: FoodMapMember) {
  return (m.foodTags || []).map((t) => FOOD_TAG_CONFIG[t]?.label || t)
}
function contactLabel(contact: UserContact) {
  return `${getContactTypeLabel(contact.type)}（已公开）`
}
function contactLabelForMember(m: FoodMapMember) {
  const contact = visibleContact(m)
  return contact ? contactLabel(contact) : '联系方式'
}
function hasVisibleContact(m: FoodMapMember) {
  return (m.contacts || []).some((c) => c.visibleToActiveUsers)
}
function visibleContact(m: FoodMapMember) {
  return (m.contacts || []).find((contact) => contact.visibleToActiveUsers)
}
function contactKey(m: FoodMapMember) {
  const contact = visibleContact(m)
  return contact ? createRevealKey(m.userId, contact.type) : null
}
function contactRevealedValue(m: FoodMapMember) {
  const key = contactKey(m)
  return key ? revealState.value(key) : undefined
}
function hasContactReveal(m: FoodMapMember) {
  return contactRevealedValue(m) !== undefined
}
function contactDisplay(m: FoodMapMember) {
  const c = visibleContact(m)
  if (!c) return '对方未公开'
  const revealedValue = contactRevealedValue(m)
  if (revealedValue !== undefined) return revealedValue
  return c.maskedValue || '点击查看'
}
function contactRemaining(m: FoodMapMember) {
  const key = contactKey(m)
  return key ? revealState.remaining(key) : 0
}
function contactLoading(m: FoodMapMember) {
  revealActivity.value
  const key = contactKey(m)
  return key ? revealState.loading(key) : false
}
function contactError(m: FoodMapMember) {
  const key = contactKey(m)
  return key ? revealState.error(key) : ''
}
function avatarUrl(m: FoodMapMember) {
  return avatarResolver.url(m.userId)
}
function handleAvatarError(m: FoodMapMember) {
  void avatarResolver.resolve(m.userId, null)
}
async function revealContact(m: FoodMapMember) {
  const contact = visibleContact(m)
  if (!contact) return
  const key = createRevealKey(m.userId, contact.type)
  const request = revealState.reveal(key, contact.type, () => userApi.revealContact(m.userId, contact.type))
  revealActivity.value += 1
  await request
  revealActivity.value += 1
}

async function setLocalStatus(v: AvailabilityStatus | '') {
  localStatus.value = v
  await applyFilters()
}
async function setLocalTag(v: FoodTag | '') {
  localTag.value = v
  await applyFilters()
}
async function applyFilters() {
  fm.keywordFilter.value = keyword.value.trim()
  fm.statusFilter.value = localStatus.value
  fm.tagFilter.value = localTag.value
  await loadCityMembers()
}

function goFoodMap() {
  uni.switchTab({ url: '/pages/food-map/index', fail: () => uni.reLaunch({ url: '/pages/food-map/index' }) })
}
function loadMore() {
  fm.loadMoreMembers()
}

async function loadCityMembers() {
  if (!cityCode.value || invalidCity.value) return
  await fm.loadMembers(cityCode.value, true)
}

async function initializeCity() {
  catalogError.value = ''
  invalidCity.value = false
  const pages = getCurrentPages()
  const cur = pages[pages.length - 1] as any
  const routeCityCode = typeof cur?.options?.cityCode === 'string' ? cur.options.cityCode.trim() : ''
  cityCode.value = routeCityCode
  if (!routeCityCode) {
    invalidCity.value = true
    return
  }
  try {
    const catalog = await foodMapApi.listCities()
    const city = catalog.find((city) => city.cityCode === routeCityCode)
    if (!city) {
      invalidCity.value = true
      return
    }
    cityName.value = city.cityName
    await Promise.all([fm.loadOptions(), loadCityMembers()])
  } catch {
    catalogError.value = '暂时无法加载城市信息，请稍后重试'
  }
}

watch(displayMembers, (currentMembers) => {
  currentMembers.forEach((member) => {
    void avatarResolver.resolve(member.userId, member.avatarAssetId)
  })
}, { immediate: true })

onMounted(() => {
  return initializePageAccess(initializeCity)
})

onUnmounted(() => {
  revealState.cleanup()
  avatarResolver.cleanup()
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
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: none; }
}

.breadcrumb {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 24px;
  flex-wrap: wrap;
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
  transition: 0.2s;
  cursor: pointer;
}
.crumb:hover {
  color: var(--ym-primary);
  border-color: var(--ym-primary-soft);
}
.crumb.current {
  color: var(--ym-primary);
  font-weight: 600;
  background: rgba(244, 232, 216, 0.7);
  border-color: rgba(139, 94, 60, 0.22);
  cursor: default;
}
.crumb .ci {
  width: 13px;
  height: 13px;
  opacity: 0.7;
}
.crumb-sep {
  color: var(--ym-text-light);
  font-size: 11px;
  opacity: 0.6;
}

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin-bottom: 20px;
  flex-wrap: wrap;
  gap: 16px;
}
.h1 {
  font-family: var(--display);
  font-size: 30px;
  font-weight: 700;
  color: var(--ym-text-main);
}
.tiny {
  font-size: 11px;
  color: var(--ym-text-light);
}

.cm-layout {
  display: grid;
  grid-template-columns: 240px 1fr;
  gap: 24px;
}
.cm-side {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.card {
  background: var(--ym-paper);
  border: 1px solid var(--ym-border-faint);
  border-radius: 18px;
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.04), 0 8px 24px -8px rgba(55, 42, 28, 0.1);
}
.sf {
  padding: 18px;
}
.sg {
  font-size: 11px;
  letter-spacing: 0.08em;
  color: var(--ym-text-light);
  font-weight: 600;
  text-transform: uppercase;
  margin-bottom: 11px;
  display: block;
}
.opts {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.opt {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 12.5px;
  color: var(--ym-text-sub);
  cursor: pointer;
  padding: 7px 8px;
  border-radius: 8px;
  transition: 0.16s;
}
.opt:hover {
  color: var(--ym-text-main);
  background: rgba(139, 94, 60, 0.05);
}
.opt.on {
  color: var(--ym-primary);
  font-weight: 600;
  background: var(--ym-primary-light);
}
.opt .d {
  width: 9px;
  height: 9px;
  border-radius: 50% 50% 50% 1px;
  transform: rotate(-45deg);
  flex-shrink: 0;
}

.loading-tip {
  text-align: center;
  font-size: 13px;
  color: var(--ym-text-light);
  padding: 40px 0;
}
.error-tip,
.contact-error {
  color: var(--ym-film);
}
.state-action {
  display: block;
  margin-top: 8px;
  color: var(--ym-primary);
  font-weight: 700;
  cursor: pointer;
}
.keyword-input {
  width: 100%;
  box-sizing: border-box;
  padding: 9px 10px;
  border: 1px solid var(--ym-border-faint);
  border-radius: 9px;
  background: var(--ym-bg-soft);
  color: var(--ym-text-main);
  font-size: 12px;
}
.avatar-image {
  background: var(--ym-bg-soft);
}
.reveal-countdown,
.contact-error {
  font-size: 10px;
}
.contact-error {
  display: block;
  margin-top: 6px;
  text-align: right;
}

.cm-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
}
.member {
  padding: 16px;
  margin: 0;
  cursor: pointer;
  transition: transform 0.3s, box-shadow 0.3s;
}
.member.hover:hover {
  transform: translateY(-3px);
  box-shadow: 0 4px 8px rgba(55, 42, 28, 0.06), 0 28px 60px -16px rgba(75, 58, 39, 0.22);
}
.member-top {
  display: flex;
  align-items: center;
  gap: 11px;
}
.avatar {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--display);
  font-weight: 700;
  color: #fff;
  flex-shrink: 0;
  font-size: 13px;
}
.mi {
  flex: 1;
  min-width: 0;
}
.mi-b {
  font-size: 14px;
  font-weight: 600;
  color: var(--ym-text-main);
}
.mi-ct {
  font-size: 11px;
  color: var(--ym-text-sub);
  margin-top: 2px;
  display: block;
}
.stamp {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  padding: 4px 9px;
  border-radius: 6px;
  border: 1.2px dashed currentColor;
  transform: rotate(-1.5deg);
  background: rgba(255, 253, 248, 0.6);
}
.stamp::before {
  content: '';
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}
.stamp-open { color: var(--ym-film); }
.stamp-limited { color: var(--ym-campus-blue); }
.stamp-passing { color: var(--ym-text-sub); }
.member-msg {
  margin: 11px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--ym-text-sub);
  display: block;
}
.member-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}
.tag-mini {
  font-size: 10.5px;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--ym-primary-light);
  color: var(--ym-primary);
  border: 1px solid var(--ym-border-faint);
}
.contact-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 12px;
  padding: 10px 12px;
  background: var(--ym-bg-soft);
  border-radius: 10px;
  border: 1px dashed var(--ym-border-faint);
}
.contact-row .cl {
  font-size: 11.5px;
  color: var(--ym-text-sub);
}
.contact-row .cv {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ym-text-main);
  display: flex;
  align-items: center;
  gap: 8px;
}
.contact-row.locked .cv {
  color: var(--ym-text-light);
}
.reveal-btn {
  font-size: 10px;
  color: var(--ym-primary);
  background: var(--ym-primary-light);
  padding: 2px 8px;
  border-radius: 999px;
  cursor: pointer;
  font-weight: 600;
  transition: 0.2s;
  white-space: nowrap;
}
.reveal-btn:hover {
  background: var(--ym-primary);
  color: #fff;
}
.stale {
  font-size: 10px;
  color: var(--ym-film);
  background: rgba(196, 111, 63, 0.1);
  padding: 3px 8px;
  border-radius: 999px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 8px;
}

.load-more {
  text-align: center;
  font-size: 13px;
  color: var(--ym-primary);
  font-weight: 600;
  padding: 18px 0;
  cursor: pointer;
}

@media (max-width: 900px) {
  .cm-layout {
    grid-template-columns: 1fr;
  }
  .cm-grid {
    grid-template-columns: 1fr;
  }
  .screen {
    padding: 20px 16px 40px;
  }
}
</style>
