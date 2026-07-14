<template>
  <view v-if="accessState === 'active'" class="fmp-page">
    <YmNavbar title="我的蹭饭资料" show-back />

    <template v-if="myProfileLoading && !myProfile">
      <view class="fmp-loading">加载中…</view>
    </template>
    <template v-else>
      <!-- 管理员隐藏提示 -->
      <view v-if="myProfile?.moderationStatus === 'HIDDEN'" class="fmp-notice">
        <wd-icon name="warning" size="16px" />
        <text>你的地图资料已被管理员暂时隐藏。请留意管理员通知。</text>
      </view>

      <!-- 所在城市 -->
      <view class="fmp-section-title">所在城市</view>
      <view class="fmp-city-card" @tap="openCityPicker">
        <view class="fmp-city-icon">
          <wd-icon name="location" size="20px" />
        </view>
        <view class="fmp-city-info">
          <view class="fmp-city-name">{{ selectedCityName || '请选择城市' }}</view>
          <view class="fmp-city-desc">城市中心点 · 不采集精确位置</view>
        </view>
        <view class="fmp-city-action">更换</view>
      </view>

      <!-- 约饭状态 -->
      <view class="fmp-section">
        <view class="fmp-section-title">约饭状态</view>
      </view>
      <view class="fmp-opt-list">
        <view
          v-for="status in statusOptions"
          :key="status"
          :class="['fmp-opt', { on: form.availabilityStatus === status }]"
          @tap="form.availabilityStatus = status"
        >
          <view class="fmp-opt-icon" :style="{ background: getStatusColor(status) }">
            {{ getStatusIcon(status) }}
          </view>
          <view class="fmp-opt-text">
            <view class="fmp-opt-title">{{ getAvailabilityLabel(status) }}</view>
            <view class="fmp-opt-desc">{{ getStatusDesc(status) }}</view>
          </view>
          <view class="fmp-opt-check" />
        </view>
      </view>

      <!-- 标签 -->
      <view class="fmp-section">
        <view class="fmp-section-title">标签（最多 5 个）</view>
      </view>
      <view class="fmp-taggrid">
        <view
          v-for="tag in tagOptions"
          :key="tag"
          :class="['fmp-chip', { active: form.foodTags.includes(tag) }]"
          @tap="toggleTag(tag)"
        >
          {{ getTagLabel(tag) }}
        </view>
      </view>

      <!-- 留言 -->
      <view class="fmp-section">
        <view class="fmp-section-head">
          <view class="fmp-section-title">留言</view>
          <view class="fmp-section-hint">不得含联系方式或精确地址</view>
        </view>
      </view>
      <textarea
        v-model="form.message"
        class="fmp-textarea"
        maxlength="120"
        placeholder="说点什么，比如周末有空，欢迎约饭…"
      />
      <view class="fmp-count">{{ (form.message || '').length }} / 120</view>

      <!-- 地图展示开关 -->
      <view class="fmp-section">
        <view class="fmp-section-title">地图展示</view>
      </view>
      <view class="fmp-visible-card">
        <view class="fmp-visible-info">
          <view class="fmp-visible-title">在蹭饭地图上展示我</view>
          <view class="fmp-visible-desc">关闭后立即从城市聚合与成员列表移除</view>
        </view>
        <wd-switch v-model="form.visible" @change="onVisibleChange" />
      </view>

      <!-- 隐私确认 -->
      <view class="fmp-section">
        <view class="fmp-section-head">
          <view class="fmp-section-title">隐私确认</view>
          <view class="fmp-section-hint">
            版本 {{ options?.privacyPolicyVersion || 'v1' }}
          </view>
        </view>
      </view>
      <view class="fmp-privacy">
        <view class="fmp-privacy-title">
          <wd-icon name="shield" size="14px" />
          加入蹭饭地图须知
        </view>
        <view class="fmp-privacy-body">
          {{ options?.privacyPolicyText || defaultPrivacyText }}
        </view>
        <view
          :class="['fmp-consent', { on: consentChecked }]"
          @tap="consentChecked = !consentChecked"
        >
          <view class="fmp-consent-box" />
          <text>我已了解并同意仅展示城市级位置信息。</text>
        </view>
      </view>

      <!-- 操作按钮 -->
      <view class="fmp-actions">
        <wd-button
          type="primary"
          block
          :loading="saving"
          custom-class="fmp-submit-btn"
          @click="onSave"
        >
          保存资料
        </wd-button>
        <wd-button
          block
          plain
          custom-class="fmp-exit-btn"
          @click="onExit"
        >
          退出蹭饭地图
        </wd-button>
      </view>
    </template>

    <!-- 城市选择弹窗 -->
    <wd-popup v-model="showCityPicker" position="bottom" custom-class="fmp-city-popup">
      <view class="fmp-city-popup-head">
        <view class="fmp-city-popup-title">选择城市</view>
        <view class="fmp-city-popup-close" @tap="showCityPicker = false">✕</view>
      </view>
      <scroll-view scroll-y class="fmp-city-popup-list ym-scroll-y">
        <view
          v-for="city in cityList"
          :key="city.cityCode"
          :class="['fmp-city-popup-item', { active: form.cityCode === city.cityCode }]"
          @tap="selectCity(city)"
        >
          <view class="fmp-city-popup-name">{{ city.cityName }}</view>
          <view class="fmp-city-popup-province">{{ city.provinceName }}</view>
        </view>
      </scroll-view>
    </wd-popup>
  </view>
  <YmPageAccessState
    v-else
    :state="accessState"
    @retry="retryPageAccess"
  />
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import YmPageAccessState from '@/components/ym-page-access-state/ym-page-access-state.vue'
import YmNavbar from '@/components/ym-navbar/ym-navbar.vue'
import { useFoodMap } from '@/modules/food-map/use-food-map'
import { useActivePageAccess } from '@/modules/auth/page-access'
import { useAuthStore } from '@/stores/auth'
import { foodMapApi } from '@/api'
import {
  AVAILABILITY_STATUS_CONFIG,
  FOOD_TAG_CONFIG,
} from '@/modules/food-map/config'
import type { AvailabilityStatus, FoodTag, CityCatalogItem, UpdateFoodMapProfilePayload } from '@/types'

const {
  myProfile,
  myProfileLoading,
  myProfileError,
  loadMyProfile,
  saveMyProfile,
  options,
  loadOptions,
} = useFoodMap()
const authStore = useAuthStore()
const {
  accessState,
  initialize: initializePageAccess,
  retry: retryPageAccess,
} = useActivePageAccess(authStore, {
  reLaunch: uni.reLaunch,
  showToast: uni.showToast,
})

const saving = ref(false)
const consentChecked = ref(false)
const showCityPicker = ref(false)
const cityList = ref<CityCatalogItem[]>([])

const form = reactive<UpdateFoodMapProfilePayload>({
  cityCode: '',
  availabilityStatus: 'OPEN_TO_MEET',
  foodTags: [],
  message: '',
  visible: false,
  locationPrecision: 'CITY',
})

const statusOptions = ref<AvailabilityStatus[]>([
  'OPEN_TO_MEET',
  'LIMITED_AVAILABILITY',
  'PASSING_BY',
])
const tagOptions = ref<FoodTag[]>([
  'COFFEE',
  'MILK_TEA',
  'HOT_POT',
  'BBQ',
  'CANTEEN_MEMORY',
  'CITY_WALK',
  'WEEKEND_MEAL',
  'OTHER',
])

const defaultPrivacyText =
  '加入蹭饭地图后，已验证同学可以看到你选择的城市、约饭状态和你主动公开的资料。系统不会获取实时定位，也不会展示精确地址。你可以随时关闭地图展示。'

const selectedCityName = computed(() => {
  const city = cityList.value.find((c) => c.cityCode === form.cityCode)
  return city?.cityName || ''
})

onMounted(async () => {
  await initializePageAccess(async () => {
    await Promise.all([loadMyProfile(), loadOptions(), loadCities()])
    if (myProfile.value) {
      form.cityCode = myProfile.value.cityCode || ''
      form.availabilityStatus = myProfile.value.availabilityStatus || 'OPEN_TO_MEET'
      form.foodTags = [...(myProfile.value.foodTags || [])]
      form.message = myProfile.value.message || ''
      form.visible = myProfile.value.visible
      form.locationPrecision = myProfile.value.locationPrecision || 'CITY'
      consentChecked.value = !!myProfile.value.privacyConfirmedAt
    }
  })
})

async function loadCities() {
  try {
    cityList.value = await foodMapApi.listCities()
  } catch {
    // 城市列表加载失败不阻断
  }
}

function getAvailabilityLabel(status: AvailabilityStatus): string {
  return AVAILABILITY_STATUS_CONFIG[status]?.label || status
}

function getTagLabel(tag: FoodTag): string {
  return FOOD_TAG_CONFIG[tag]?.label || tag
}

function getStatusColor(status: AvailabilityStatus): string {
  return AVAILABILITY_STATUS_CONFIG[status]?.dotColor || 'var(--ym-primary)'
}

function getStatusIcon(status: AvailabilityStatus): string {
  if (status === 'OPEN_TO_MEET') return '饭'
  if (status === 'LIMITED_AVAILABILITY') return '约'
  return '问'
}

function getStatusDesc(status: AvailabilityStatus): string {
  if (status === 'OPEN_TO_MEET') return '可以主动联系，时间双方沟通'
  if (status === 'LIMITED_AVAILABILITY') return '愿意认识，需提前协调时间'
  return '不保证有空，可以询问'
}

function toggleTag(tag: FoodTag) {
  const idx = form.foodTags.indexOf(tag)
  if (idx >= 0) {
    form.foodTags.splice(idx, 1)
  } else {
    if (form.foodTags.length >= 5) {
      uni.showToast({ title: '最多选择 5 个标签', icon: 'none' })
      return
    }
    form.foodTags.push(tag)
  }
}

function openCityPicker() {
  showCityPicker.value = true
}

function selectCity(city: CityCatalogItem) {
  form.cityCode = city.cityCode
  showCityPicker.value = false
}

function onVisibleChange(val: { value: boolean }) {
  if (val.value && !consentChecked.value) {
    uni.showModal({
      title: '需要隐私确认',
      content: '开启地图展示前需确认隐私文案',
      showCancel: false,
    })
    form.visible = false
  }
}

async function onSave() {
  if (!form.cityCode) {
    uni.showToast({ title: '请选择所在城市', icon: 'none' })
    return
  }

  // 开启展示需要隐私确认
  if (form.visible && !consentChecked.value) {
    uni.showToast({ title: '请勾选隐私确认', icon: 'none' })
    return
  }

  // visible 从 false 改 true 或隐私版本变更时需提交版本确认
  const needVersionConfirm =
    (form.visible && !myProfile.value?.visible) ||
    (form.visible &&
      options.value &&
      myProfile.value?.privacyPolicyVersion !== options.value.privacyPolicyVersion)

  if (needVersionConfirm) {
    form.privacyPolicyVersion = options.value?.privacyPolicyVersion
  }

  saving.value = true
  const ok = await saveMyProfile({ ...form })
  saving.value = false
  if (ok) {
    uni.showToast({ title: '保存成功', icon: 'success' })
    setTimeout(() => uni.navigateBack(), 1000)
  } else {
    uni.showToast({ title: myProfileError.value || '保存失败', icon: 'none' })
  }
}

function onExit() {
  uni.showModal({
    title: '退出蹭饭地图',
    content: '退出后你将不再出现在城市聚合和成员列表中。资料会保留，可随时重新开启。',
    confirmText: '确认退出',
    success: async (res) => {
      if (res.confirm) {
        form.visible = false
        saving.value = true
        const ok = await saveMyProfile({ ...form })
        saving.value = false
        if (ok) {
          uni.showToast({ title: '已退出', icon: 'success' })
          setTimeout(() => uni.navigateBack(), 1000)
        }
      }
    },
  })
}
</script>

<style lang="scss" scoped>
.fmp-page {
  min-height: 100vh;
  padding: 0 36rpx 48rpx;
}

.fmp-loading {
  padding: 120rpx 0;
  text-align: center;
  font-size: 28rpx;
  color: var(--ym-text-sub);
}

/* 管理员隐藏通知 */
.fmp-notice {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 20rpx 24rpx;
  margin-bottom: 24rpx;
  font-size: 24rpx;
  color: var(--ym-film);
  background: rgba(196, 111, 63, 0.08);
  border: 1rpx solid rgba(196, 111, 63, 0.2);
  border-radius: 20rpx;
}

/* 段落标题 */
.fmp-section {
  margin-top: 36rpx;
  margin-bottom: 16rpx;
}

.fmp-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.fmp-section-title {
  font-family: var(--display);
  font-size: 32rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.fmp-section-hint {
  font-size: 20rpx;
  color: var(--ym-text-light);
}

/* 城市卡片 */
.fmp-city-card {
  display: flex;
  align-items: center;
  gap: 24rpx;
  padding: 30rpx;
  background: var(--ym-paper);
  border: 1rpx solid var(--ym-border-light);
  border-radius: 24rpx;
}

.fmp-city-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 76rpx;
  height: 76rpx;
  color: var(--ym-primary);
  background: var(--ym-primary-light);
  border-radius: 20rpx;
}

.fmp-city-info {
  flex: 1;
}

.fmp-city-name {
  font-size: 30rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.fmp-city-desc {
  margin-top: 6rpx;
  font-size: 22rpx;
  color: var(--ym-text-sub);
}

.fmp-city-action {
  padding: 10rpx 20rpx;
  font-size: 22rpx;
  font-weight: 600;
  color: var(--ym-primary);
  background: rgba(139, 94, 60, 0.1);
  border-radius: 999rpx;
}

/* 状态选项 */
.fmp-opt-list {
  display: grid;
  gap: 16rpx;
}

.fmp-opt {
  display: flex;
  align-items: center;
  gap: 22rpx;
  padding: 26rpx;
  border: 3rpx solid var(--ym-border-light);
  border-radius: 24rpx;
  background: var(--ym-paper);
}

.fmp-opt.on {
  border-color: var(--ym-primary);
  background: var(--ym-primary-light);
}

.fmp-opt-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 60rpx;
  height: 60rpx;
  font-size: 26rpx;
  font-weight: 700;
  color: #fff;
  border-radius: 16rpx;
  flex-shrink: 0;
}

.fmp-opt-text {
  flex: 1;
}

.fmp-opt-title {
  font-size: 26rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.fmp-opt-desc {
  margin-top: 6rpx;
  font-size: 22rpx;
  color: var(--ym-text-sub);
}

.fmp-opt-check {
  width: 36rpx;
  height: 36rpx;
  border: 3rpx solid var(--ym-border-light);
  border-radius: 50%;
  flex-shrink: 0;
}

.fmp-opt.on .fmp-opt-check {
  background: var(--ym-primary);
  border-color: var(--ym-primary);
  position: relative;
}

.fmp-opt.on .fmp-opt-check::after {
  content: '';
  position: absolute;
  left: 10rpx;
  top: 4rpx;
  width: 10rpx;
  height: 18rpx;
  border: solid #fff;
  border-width: 0 4rpx 4rpx 0;
  transform: rotate(45deg);
}

/* 标签 */
.fmp-taggrid {
  display: flex;
  flex-wrap: wrap;
  gap: 16rpx;
}

.fmp-chip {
  display: inline-flex;
  align-items: center;
  padding: 14rpx 26rpx;
  font-size: 24rpx;
  font-weight: 500;
  color: var(--ym-text-sub);
  background: var(--ym-paper);
  border: 1rpx solid var(--ym-border-light);
  border-radius: 999rpx;
}

.fmp-chip.active {
  background: var(--ym-primary);
  border-color: var(--ym-primary);
  color: #fff;
}

/* 留言 */
.fmp-textarea {
  width: 100%;
  min-height: 156rpx;
  padding: 22rpx;
  font-size: 26rpx;
  font-family: inherit;
  color: var(--ym-text-main);
  background: var(--ym-paper);
  border: 1rpx solid var(--ym-border-light);
  border-radius: 20rpx;
  resize: none;
  box-sizing: border-box;
}

.fmp-count {
  margin-top: 8rpx;
  text-align: right;
  font-size: 20rpx;
  color: var(--ym-text-light);
}

/* 展示开关 */
.fmp-visible-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24rpx;
  padding: 30rpx;
  background: var(--ym-paper);
  border: 1rpx solid var(--ym-border-light);
  border-radius: 24rpx;
}

.fmp-visible-info {
  flex: 1;
}

.fmp-visible-title {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.fmp-visible-desc {
  margin-top: 6rpx;
  font-size: 22rpx;
  color: var(--ym-text-sub);
}

/* 隐私确认 */
.fmp-privacy {
  padding: 28rpx;
  border: 1rpx solid var(--ym-border-light);
  border-radius: 24rpx;
  background: linear-gradient(135deg, rgba(244, 232, 216, 0.6), rgba(255, 253, 248, 0.4));
}

.fmp-privacy-title {
  display: flex;
  align-items: center;
  gap: 14rpx;
  font-size: 24rpx;
  font-weight: 700;
  color: var(--ym-primary);
  margin-bottom: 16rpx;
}

.fmp-privacy-body {
  font-size: 24rpx;
  line-height: 1.7;
  color: var(--ym-text-sub);
}

.fmp-consent {
  display: flex;
  align-items: flex-start;
  gap: 18rpx;
  margin-top: 22rpx;
  font-size: 24rpx;
  color: var(--ym-text-main);
}

.fmp-consent-box {
  width: 36rpx;
  height: 36rpx;
  border: 3rpx solid var(--ym-primary);
  border-radius: 10rpx;
  flex-shrink: 0;
  margin-top: 2rpx;
  position: relative;
}

.fmp-consent.on .fmp-consent-box {
  background: var(--ym-primary);
}

.fmp-consent.on .fmp-consent-box::after {
  content: '';
  position: absolute;
  left: 10rpx;
  top: 2rpx;
  width: 10rpx;
  height: 18rpx;
  border: solid #fff;
  border-width: 0 4rpx 4rpx 0;
  transform: rotate(45deg);
}

/* 操作按钮 */
.fmp-actions {
  display: grid;
  gap: 20rpx;
  margin-top: 44rpx;
}

:deep(.fmp-submit-btn),
:deep(.fmp-exit-btn) {
  height: 88rpx;
  border-radius: 999rpx;
}

:deep(.fmp-exit-btn) {
  color: var(--ym-text-sub);
  border-color: var(--ym-border-light);
}

/* 城市选择弹窗 */
:deep(.fmp-city-popup) {
  border-radius: 32rpx 32rpx 0 0;
}

.fmp-city-popup-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 32rpx;
  border-bottom: 1rpx solid var(--ym-border-light);
}

.fmp-city-popup-title {
  font-size: 32rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.fmp-city-popup-close {
  font-size: 32rpx;
  color: var(--ym-text-sub);
}

.fmp-city-popup-list {
  max-height: 600rpx;
}

.fmp-city-popup-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 28rpx 32rpx;
  border-bottom: 1rpx solid var(--ym-border-light);
}

.fmp-city-popup-item.active {
  background: var(--ym-primary-light);
}

.fmp-city-popup-name {
  font-size: 30rpx;
  font-weight: 500;
  color: var(--ym-text-main);
}

.fmp-city-popup-province {
  font-size: 24rpx;
  color: var(--ym-text-sub);
}
</style>
