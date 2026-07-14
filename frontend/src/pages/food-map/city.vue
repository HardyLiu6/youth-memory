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
        <view class="ph-right">
          <text class="tiny">{{ openCount }} 位愿意约饭 · 更新于 3 天前</text>
        </view>
      </view>

      <view class="cm-layout">
        <!-- 侧边筛选 -->
        <view class="cm-side">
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
          <view v-if="loading && displayMembers.length === 0" class="loading-tip">加载中...</view>
          <view v-else-if="displayMembers.length === 0" class="loading-tip">暂无同学</view>
          <view class="cm-grid">
            <view v-for="m in displayMembers" :key="m.userId" class="card member hover">
              <view class="member-top">
                <view class="avatar av" :style="{ background: memberColor(m) }">{{ memberInitial(m) }}</view>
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
                <text class="cl">{{ contactLabel(m.contacts[0]) }}</text>
                <view class="cv">
                  <text>{{ contactDisplay(m) }}</text>
                  <view v-if="!revealed[m.userId] && hasVisibleContact(m)" class="reveal-btn" @tap.stop="revealContact(m)">查看</view>
                </view>
              </view>
              <view v-if="m.updatedAt && isStale(m.updatedAt)" class="stale">
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>
                <text>资料较久未更新</text>
              </view>
            </view>
          </view>

          <view v-if="hasMore" class="load-more" @tap="loadMore()">加载更多 ›</view>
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
import { ref, computed, onMounted } from 'vue'
import YmPageAccessState from '@/components/ym-page-access-state/ym-page-access-state.vue'
import YmTopnav from '@/components/ym-topnav/ym-topnav.vue'
import { useFoodMap } from '@/modules/food-map/use-food-map'
import { useActivePageAccess } from '@/modules/auth/page-access'
import { useAuthStore } from '@/stores/auth'
import { AVAILABILITY_STATUS_CONFIG, FOOD_TAG_CONFIG } from '@/modules/food-map/config'
import { getContactTypeLabel } from '@/modules/profile/contact-type'
import { userApi } from '@/api'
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
const loading = ref(false)
const hasMore = computed(() => fm.hasMoreMembers.value)
const localStatus = ref<AvailabilityStatus | ''>('')
const localTag = ref<FoodTag | ''>('')
const revealed = ref<Record<string, boolean>>({})

const statusOptions = [
  { value: '' as AvailabilityStatus | '', label: '全部', dot: 'var(--ym-text-sub)' },
  { value: 'OPEN_TO_MEET' as AvailabilityStatus, label: '欢迎约饭', dot: 'var(--ym-film)' },
  { value: 'LIMITED_AVAILABILITY' as AvailabilityStatus, label: '建议提前联系', dot: 'var(--ym-campus-blue)' },
  { value: 'PASSING_BY' as AvailabilityStatus, label: '路过可问', dot: 'var(--ym-text-sub)' },
]
const tagOptions: { value: FoodTag | ''; label: string }[] = [
  { value: '', label: '全部' },
  { value: 'COFFEE', label: '咖啡' },
  { value: 'HOT_POT', label: '火锅' },
  { value: 'CITY_WALK', label: 'city walk' },
  { value: 'WEEKEND_MEAL', label: '周末饭局' },
]

const mockMembers: FoodMapMember[] = [
  {
    userId: 'm1', nickname: '林同学', cityCode: 'shanghai',
    realName: null, avatarAssetId: null,
    locationLat: null, locationLng: null, locationText: null,
    availabilityStatus: 'OPEN_TO_MEET', foodTags: ['COFFEE', 'HOT_POT'],
    message: '新到上海，周末常在浦东。咖啡和火锅都欢迎，提前一天说一声就好。',
    contacts: [{ type: 'WECHAT', maskedValue: 'lin_****_2026', visibleToActiveUsers: true }],
    updatedAt: new Date(Date.now() - 3 * 86400000).toISOString(),
  },
  {
    userId: 'm2', nickname: '陈同学', cityCode: 'shanghai',
    realName: null, avatarAssetId: null,
    locationLat: null, locationLng: null, locationText: null,
    availabilityStatus: 'LIMITED_AVAILABILITY', foodTags: ['WEEKEND_MEAL'],
    message: '工作日较忙，周末可约，麻烦提前一周协调时间。',
    contacts: [],
    updatedAt: new Date(Date.now() - 400 * 86400000).toISOString(),
  },
  {
    userId: 'm3', nickname: '周同学', cityCode: 'shanghai',
    realName: null, avatarAssetId: null,
    locationLat: null, locationLng: null, locationText: null,
    availabilityStatus: 'PASSING_BY', foodTags: ['MILK_TEA'],
    message: '经常出差，不一定在沪，路过可以问一声。',
    contacts: [],
    updatedAt: new Date().toISOString(),
  },
  {
    userId: 'm4', nickname: '吴同学', cityCode: 'shanghai',
    realName: null, avatarAssetId: null,
    locationLat: null, locationLng: null, locationText: null,
    availabilityStatus: 'OPEN_TO_MEET', foodTags: ['COFFEE'],
    message: '长宁常驻，工作日午休也能约杯咖啡。',
    contacts: [{ type: 'WECHAT', maskedValue: 'wu_****_2026', visibleToActiveUsers: true }],
    updatedAt: new Date().toISOString(),
  },
]

const displayMembers = computed(() => {
  let list = fm.members.value.length > 0 ? fm.members.value : mockMembers
  if (localStatus.value) list = list.filter((m) => m.availabilityStatus === localStatus.value)
  if (localTag.value) list = list.filter((m) => m.foodTags?.includes(localTag.value as FoodTag))
  return list
})
const totalCount = computed(() => fm.memberTotal.value || displayMembers.value.length)
const openCount = computed(() => displayMembers.value.filter((m) => m.availabilityStatus === 'OPEN_TO_MEET').length)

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
function hasVisibleContact(m: FoodMapMember) {
  return (m.contacts || []).some((c) => c.visibleToActiveUsers)
}
function contactDisplay(m: FoodMapMember) {
  const c = (m.contacts || [])[0]
  if (!c || !c.visibleToActiveUsers) return '对方未公开'
  if (revealed.value[m.userId]) return c.maskedValue?.replace(/\*/g, '') || '已查看'
  return c.maskedValue || '点击查看'
}
async function revealContact(m: FoodMapMember) {
  const c = (m.contacts || [])[0]
  if (!c) return
  try {
    await userApi.revealContact(m.userId, c.type)
  } catch {
    // mock 模式忽略
  }
  revealed.value[m.userId] = true
}

function setLocalStatus(v: AvailabilityStatus | '') {
  localStatus.value = v
}
function setLocalTag(v: FoodTag | '') {
  localTag.value = v
}

function goFoodMap() {
  uni.switchTab({ url: '/pages/food-map/index', fail: () => uni.reLaunch({ url: '/pages/food-map/index' }) })
}
function loadMore() {
  fm.loadMoreMembers()
}

async function loadCityMembers() {
  if (!cityCode.value) return
  loading.value = true
  await fm.loadMembers(cityCode.value, true)
  loading.value = false
}

onMounted(() => {
  return initializePageAccess(async () => {
    const pages = getCurrentPages()
    const cur = pages[pages.length - 1] as any
    cityCode.value = cur?.options?.cityCode || 'shanghai'
    cityName.value = cur?.options?.cityName ? decodeURIComponent(cur.options.cityName) : '上海'
    await loadCityMembers()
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
