<template>
  <view v-if="accessState === 'active'" class="fmp-page">
    <YmNavbar title="我的蹭饭资料" show-back />

    <template v-if="dependenciesLoading">
      <view class="fmp-loading">正在加载蹭饭资料…</view>
    </template>
    <template v-else-if="!profileDependenciesReady">
      <view class="fmp-state-card">
        <view class="fmp-state-title">
          {{ dependencyError === '暂未开放城市' ? '暂未开放城市' : '暂时无法加载蹭饭资料' }}
        </view>
        <view class="fmp-state-desc">{{ dependencyError || '请检查网络后重试' }}</view>
        <wd-button type="primary" size="small" tabindex="0" @click="loadProfileDependencies" @keydown.enter.prevent="loadProfileDependencies" @keydown.space.prevent="loadProfileDependencies">重新加载</wd-button>
      </view>
    </template>
    <template v-else>
      <view v-if="myProfile?.moderationStatus === 'HIDDEN'" class="fmp-notice">
        <wd-icon name="warning" size="16px" />
        <text>你的地图资料已被管理员隐藏，当前不会对外展示。用户开关仅保留你的个人意愿，管理员隐藏期间不会公开展示。</text>
      </view>

      <view class="fmp-section-title">所在城市</view>
      <button id="food-map-city-trigger" type="button" tabindex="0" class="fmp-city-card fmp-control-button" aria-label="选择所在城市" @tap="openCityPicker" @keydown.enter.prevent="openCityPicker" @keydown.space.prevent="openCityPicker">
        <view class="fmp-city-icon">
          <wd-icon name="location" size="20px" />
        </view>
        <view class="fmp-city-info">
          <view class="fmp-city-name">{{ selectedCityName || '请选择城市' }}</view>
          <view class="fmp-city-desc">城市来自平台受控目录</view>
        </view>
        <view class="fmp-city-action">更换</view>
      </button>

      <view class="fmp-section">
        <view class="fmp-section-title">约饭状态</view>
      </view>
      <view class="fmp-opt-list" role="radiogroup" aria-label="约饭状态">
        <button
          v-for="status in statusOptions"
          :key="status"
          type="button"
          tabindex="0"
          :class="['fmp-opt', { on: form.availabilityStatus === status }]"
          v-bind="getSelectableControlA11yState('radio', form.availabilityStatus === status, getAvailabilityLabel(status))"
          @tap="selectAvailability(status)"
          @keydown.enter.prevent.stop="activateControl($event, () => selectAvailability(status))"
          @keydown.space.prevent.stop="activateControl($event, () => selectAvailability(status))"
        >
          <view class="fmp-opt-icon" :style="{ background: getStatusColor(status) }">
            {{ getStatusIcon(status) }}
          </view>
          <view class="fmp-opt-text">
            <view class="fmp-opt-title">{{ getAvailabilityLabel(status) }}</view>
            <view class="fmp-opt-desc">{{ getStatusDesc(status) }}</view>
          </view>
          <view class="fmp-opt-check" />
        </button>
      </view>

      <view class="fmp-section">
        <view class="fmp-section-title">标签（最多 5 个）</view>
      </view>
      <view class="fmp-taggrid">
        <button
          v-for="tag in tagOptions"
          :key="tag"
          type="button"
          tabindex="0"
          :class="['fmp-chip', { active: form.foodTags.includes(tag) }]"
          v-bind="getSelectableControlA11yState('toggle', form.foodTags.includes(tag), getTagLabel(tag))"
          @tap="toggleTag(tag)"
          @keydown.enter.prevent.stop="activateControl($event, () => toggleTag(tag))"
          @keydown.space.prevent.stop="activateControl($event, () => toggleTag(tag))"
        >
          {{ getTagLabel(tag) }}
        </button>
      </view>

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

      <view class="fmp-section">
        <view class="fmp-section-title">位置精度</view>
      </view>
      <view class="fmp-precision-list" role="radiogroup" aria-label="位置精度">
        <button
          v-for="precision in precisionOptions"
          :key="precision"
          type="button"
          tabindex="0"
          :class="['fmp-chip', { active: form.locationPrecision === precision }]"
          v-bind="getSelectableControlA11yState('radio', form.locationPrecision === precision, precisionLabel(precision))"
          @tap="changePrecision(precision)"
          @keydown.enter.prevent.stop="activateControl($event, () => changePrecision(precision))"
          @keydown.space.prevent.stop="activateControl($event, () => changePrecision(precision))"
        >
          {{ precisionLabel(precision) }}
        </button>
      </view>
      <view v-if="form.locationPrecision !== 'CITY'" class="fmp-location-card">
        <view class="fmp-location-picker" role="group" aria-label="选择区县">
          <view class="fmp-visible-title">选择区县</view>
          <view class="fmp-district-list">
            <button
              v-for="district in districtOptions"
              :key="district.districtCode"
              type="button"
              tabindex="0"
              class="fmp-district-option"
              :class="{ active: form.districtCode === district.districtCode }"
              :aria-pressed="form.districtCode === district.districtCode"
              :data-district-code="district.districtCode"
              :disabled="districtLoading"
              @tap="selectDistrict(district.districtCode)"
              @keydown.enter.prevent.stop="activateControl($event, () => selectDistrict(district.districtCode))"
              @keydown.space.prevent.stop="activateControl($event, () => selectDistrict(district.districtCode))"
            >
              {{ district.districtName }}
            </button>
          </view>
          <view v-if="districtLoading" class="fmp-visible-desc">正在加载区县目录…</view>
          <view v-else-if="districtError" class="fmp-visible-desc">
            <text>{{ districtError }}</text>
            <wd-button size="small" plain tabindex="0" @click="retryDistrictsForPrecision" @keydown.enter.prevent.stop="activateControl($event, retryDistrictsForPrecision)" @keydown.space.prevent.stop="activateControl($event, retryDistrictsForPrecision)">重新加载区县</wd-button>
          </view>
        </view>
        <label v-if="form.locationPrecision === 'PRECISE'" class="fmp-marker-label">
          <text class="fmp-visible-title">标记点名称</text>
          <input
            v-model="form.markerLabel"
            maxlength="80"
            aria-label="标记点名称"
            class="fmp-marker-input"
            placeholder="例如：张江人工确认点"
            @input="handlePreciseMarkerLabelInput"
          >
        </label>
        <YmMapPointPicker
          v-if="pointPickerReady"
          :center="pointPickerCenter"
          :expected-address="pointPickerExpectedAddress"
          :disabled="locating || districtLoading"
          @confirm="handlePointConfirm"
        />
        <view v-if="pointPickerReady" class="fmp-visible-desc">拖动地图或点击地图选择中心点</view>
        <view class="fmp-visible-info">
          <view class="fmp-visible-title">本次位置</view>
          <view class="fmp-visible-desc">
            {{ locationSummary }}
          </view>
        </view>
        <wd-button size="small" plain tabindex="0" :loading="locating" :disabled="locationAssistanceDisabled" :aria-disabled="locationAssistanceDisabled" @click="locateOnceFromPage" @keydown.enter.prevent.stop="activateControl($event, locateOnceFromPage, locationAssistanceDisabled)" @keydown.space.prevent.stop="activateControl($event, locateOnceFromPage, locationAssistanceDisabled)">使用当前位置辅助</wd-button>
        <wd-button
          v-if="form.locationLat !== undefined && form.locationLng !== undefined && !form.locationConfirmed"
          size="small"
          type="primary"
          tabindex="0"
          :disabled="districtLoading"
          @click="confirmLocation"
          @keydown.enter.prevent="confirmLocation"
          @keydown.space.prevent="confirmLocation"
        >
          确认使用本次位置
        </wd-button>
        <text v-if="form.locationConfirmed" class="fmp-location-confirmed">已确认本次位置</text>
      </view>

      <view class="fmp-section">
        <view class="fmp-section-title">地图展示</view>
      </view>
      <view
        class="fmp-visible-card"
        role="switch"
        tabindex="0"
        aria-label="在蹭饭地图上展示我"
        :aria-checked="form.visible"
        :aria-disabled="!canSave"
        @keydown.enter.prevent="toggleVisibilityFromKeyboard"
        @keydown.space.prevent="toggleVisibilityFromKeyboard"
      >
        <view class="fmp-visible-info">
          <view class="fmp-visible-title">在蹭饭地图上展示我</view>
          <view class="fmp-visible-desc">
            {{ myProfile?.moderationStatus === 'HIDDEN'
              ? '管理员隐藏期间不会公开展示；此开关仅表示你的个人意愿'
              : '关闭后立即从城市聚合与成员列表移除' }}
          </view>
        </view>
        <wd-switch v-model="form.visible" :disabled="!canSave" aria-label="在蹭饭地图上展示我" @keydown.stop />
      </view>

      <view class="fmp-section">
        <view class="fmp-section-head">
          <view class="fmp-section-title">隐私确认</view>
          <view class="fmp-section-hint">
            版本 {{ options?.privacyPolicyVersion }}
          </view>
        </view>
      </view>
      <view class="fmp-privacy">
        <view class="fmp-privacy-title">
          <wd-icon name="shield" size="14px" />
          加入蹭饭地图须知
        </view>
        <view class="fmp-privacy-body">
          {{ options?.privacyPolicyText }}
        </view>
        <view v-if="form.locationPrecision !== 'CITY'" class="fmp-privacy-precision">
          {{ PRECISE_LOCATION_DISCLOSURE }}
        </view>
        <button
          type="button"
          tabindex="0"
          :class="['fmp-consent', { on: consentChecked }]"
          v-bind="getSelectableControlA11yState('checkbox', consentChecked, consentCopy)"
          @tap="toggleConsent"
          @keydown.enter.prevent.stop="activateControl($event, toggleConsent)"
          @keydown.space.prevent.stop="activateControl($event, toggleConsent)"
        >
          <view class="fmp-consent-box" />
          <text>{{ consentCopy }}</text>
        </button>
      </view>

      <view class="fmp-actions">
        <wd-button
          type="primary"
          block
          tabindex="0"
          :loading="myProfileSaving"
          :disabled="!canSave"
          custom-class="fmp-submit-btn"
          @click="onSave"
          @keydown.enter.prevent.stop="activateControl($event, onSave, !canSave)"
          @keydown.space.prevent.stop="activateControl($event, onSave, !canSave)"
        >
          保存资料
        </wd-button>
        <wd-button
          block
          plain
          tabindex="0"
          :disabled="!canSave"
          custom-class="fmp-exit-btn"
          @click="onExit"
          @keydown.enter.prevent.stop="activateControl($event, onExit, !canSave)"
          @keydown.space.prevent.stop="activateControl($event, onExit, !canSave)"
        >
          退出蹭饭地图
        </wd-button>
      </view>
    </template>

    <wd-popup v-model="showCityPicker" position="bottom" custom-class="fmp-city-popup" @close="closeCityPicker">
      <view id="food-map-city-dialog" class="fmp-city-dialog" role="dialog" aria-modal="true" aria-label="选择城市" @keydown.esc.prevent="handleCityDialogEscape" @keydown.tab="handleCityDialogTab">
        <view class="fmp-city-popup-head">
          <view class="fmp-city-popup-title">选择城市</view>
          <button id="food-map-city-close" type="button" tabindex="0" class="fmp-city-popup-close fmp-control-button" aria-label="关闭城市选择" @tap="closeCityPicker" @keydown.enter.prevent="closeCityPicker" @keydown.space.prevent="closeCityPicker">✕</button>
        </view>
        <scroll-view scroll-y class="fmp-city-popup-list ym-scroll-y">
          <button
            v-for="city in cityCatalog"
            :key="city.cityCode"
            :id="cityOptionId(city.cityCode)"
            type="button"
            tabindex="0"
            :class="['fmp-city-popup-item', { active: form.cityCode === city.cityCode }]"
            :aria-pressed="form.cityCode === city.cityCode"
            :aria-label="`选择${city.cityName}`"
            @tap="selectCity(city)"
            @keydown.enter.prevent.stop="activateControl($event, () => selectCity(city))"
            @keydown.space.prevent.stop="activateControl($event, () => selectCity(city))"
          >
            <view class="fmp-city-popup-name">{{ city.cityName }}</view>
            <view class="fmp-city-popup-province">{{ city.provinceName }}</view>
          </button>
        </scroll-view>
      </view>
    </wd-popup>
  </view>
  <YmPageAccessState
    v-else
    :state="accessState"
    @retry="retryPageAccess"
  />
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, reactive, ref } from 'vue'
import YmPageAccessState from '@/components/ym-page-access-state/ym-page-access-state.vue'
import YmNavbar from '@/components/ym-navbar/ym-navbar.vue'
import YmMapPointPicker from '@/components/ym-map-point-picker/ym-map-point-picker.vue'
import { ymShowModal, ymToast } from '@/modules/feedback/use-feedback'
import { foodMapApi } from '@/api'
import { useActivePageAccess } from '@/modules/auth/page-access'
import { useAuthStore } from '@/stores/auth'
import { formatLocationError, locateCurrentAddress } from '@/platform/location'
import {
  AVAILABILITY_STATUS_CONFIG,
  FOOD_TAG_CONFIG,
} from '@/modules/food-map/config'
import {
  createFoodMapProfileDraft,
  hasSameLocationIdentity,
  profileLocationSummary,
  setLocationPrecision,
} from './profile-runtime'
import {
  commitConfirmedLocation,
  createLocationEditCoordinator,
  locationEditFingerprint,
  resolveLocationPickerCenter,
} from '@/modules/food-map/location-edit'
import {
  CITY_LOCATION_CONSENT,
  createFoodMapProfileController,
  PRECISE_LOCATION_CONSENT,
  PRECISE_LOCATION_DISCLOSURE,
} from './profile-controller'
import {
  getSelectableControlA11yState,
  useFoodMapProfilePageActions,
} from './profile-page-actions'
import {
  CITY_DIALOG_ID,
  cityOptionId,
  createCityPickerFocusController,
  createH5ShiftKeyTracker,
  handleAccessibleActivation,
  handleDialogEscape,
  resolveH5ActiveElement,
  resolveH5FocusableElement,
  resolveH5FocusableElements,
  type AccessibleKeyboardEvent,
} from './profile-accessibility'
import type { AvailabilityStatus, FoodTag, CityCatalogItem, LocationPrecision } from '@/types'
import type { MapPointCandidate } from '@/platform/map/point-picker-types'

const profileController = createFoodMapProfileController({
  getProfile: foodMapApi.getMyProfile,
  getOptions: foodMapApi.getOptions,
  listCities: foodMapApi.listCities,
  listDistricts: foodMapApi.listDistricts,
  updateProfile: foodMapApi.updateMyProfile,
  updateVisibility: foodMapApi.updateMyVisibility,
})
const myProfile = profileController.profile
const options = profileController.options
const cityCatalog = profileController.cities
const districtOptions = profileController.districts
const districtLoading = profileController.districtLoading
const districtError = profileController.districtError
const activeDistrictCityCode = profileController.activeDistrictCityCode
const dependenciesLoading = profileController.loading
const profileDependenciesReady = profileController.ready
const dependencyError = profileController.error
const myProfileSaving = profileController.saving
const authStore = useAuthStore()
const {
  accessState,
  initialize: initializePageAccess,
  retry: retryPageAccess,
} = useActivePageAccess(authStore, {
  reLaunch: uni.reLaunch,
  showToast: ymToast,
})

const consentChecked = ref(false)
const showCityPicker = ref(false)
const form = reactive(createFoodMapProfileDraft(null))
const locationCoordinator = createLocationEditCoordinator(
  () => locationEditFingerprint(form),
)
const precisionOptions: LocationPrecision[] = ['CITY', 'DISTRICT', 'PRECISE']
const statusOptions = computed<AvailabilityStatus[]>(() => {
  const statuses = options.value?.availabilityStatuses
  return Array.isArray(statuses) ? statuses : []
})
const tagOptions = computed<FoodTag[]>(() => {
  const tags = options.value?.foodTags
  return Array.isArray(tags) ? tags : []
})

const canSave = computed(
  () => profileDependenciesReady.value
    && !dependenciesLoading.value
    && !myProfileSaving.value
    && !districtLoading.value
    && (form.locationPrecision === 'CITY' || Boolean(selectedDistrict.value)),
)

const selectedCityName = computed(() => {
  const city = cityCatalog.value.find((c) => c.cityCode === form.cityCode)
  return city?.cityName || ''
})
const selectedControlledCity = computed(() => (
  cityCatalog.value.find(city => city.cityCode === form.cityCode) || null
))
const selectedDistrict = computed(() => (
  districtOptions.value.find(district => district.cityCode === form.cityCode
    && district.districtCode === form.districtCode) || null
))
const districtLoaded = computed(() => activeDistrictCityCode.value === form.cityCode
  && districtOptions.value.length > 0
  && !districtLoading.value
  && !districtError.value)
const pointPickerReady = computed(() => form.locationPrecision !== 'CITY'
  && districtLoaded.value
  && activeDistrictCityCode.value === form.cityCode
  && Boolean(selectedControlledCity.value && selectedDistrict.value))
const locationAssistanceDisabled = computed(() => !pointPickerReady.value
  || !canSave.value
  || dependenciesLoading.value
  || myProfileSaving.value
  || districtLoading.value
  || locating.value)
const pointPickerCenter = computed<[number, number]>(() => (
  resolveLocationPickerCenter(
    form.locationLng,
    form.locationLat,
    {
      longitude: selectedControlledCity.value?.longitude || 0,
      latitude: selectedControlledCity.value?.latitude || 0,
    },
  )
))
const pointPickerExpectedAddress = computed(() => ({
  cityCode: form.cityCode,
  districtCode: form.districtCode,
}))
const locationSummary = computed(() => profileLocationSummary({
  city: selectedCityName.value,
  district: selectedDistrict.value?.districtName || '',
  precision: form.locationPrecision,
  locationLng: form.locationLng === undefined ? '' : String(form.locationLng),
  locationLat: form.locationLat === undefined ? '' : String(form.locationLat),
  hasCandidate: form.locationPrecision !== 'CITY'
    && !hasSameLocationIdentity(form, myProfile.value)
    && form.locationLat !== undefined
    && form.locationLng !== undefined,
  locationConfirmed: form.locationConfirmed,
}))
const h5ShiftKeyTracker = createH5ShiftKeyTracker()
const cityPickerFocus = createCityPickerFocusController({
  setOpen: (open) => { showCityPicker.value = open },
  nextTick,
  resolveElement: resolveH5FocusableElement,
  resolveFocusableElements: () => resolveH5FocusableElements(CITY_DIALOG_ID),
  resolveActiveElement: resolveH5ActiveElement,
  resolveShiftKey: h5ShiftKeyTracker.isShiftPressed,
})
onUnmounted(() => {
  h5ShiftKeyTracker.dispose()
})
const consentCopy = computed(() => form.locationPrecision === 'CITY'
  ? CITY_LOCATION_CONSENT
  : PRECISE_LOCATION_CONSENT)
const {
  locating,
  loadProfileDependencies,
  locateOnce: locateOnceFromActions,
  invalidateLocationEdit,
  confirmLocation,
  onSave,
  onExit,
} = useFoodMapProfilePageActions({
  controller: profileController,
  form,
  consentChecked,
  canSave,
  cityCatalog,
  districtCatalog: districtOptions,
  districtLoaded,
  activeDistrictCityCode,
  locationCoordinator,
  initializePageAccess,
  locateCurrentAddress,
  formatLocationError,
  showToast: ymToast,
  showModal: ymShowModal,
})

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
      ymToast({ title: '最多选择 5 个标签', icon: 'none' })
      return
    }
    form.foodTags.push(tag)
  }
}

function selectAvailability(status: AvailabilityStatus) {
  form.availabilityStatus = status
}

function toggleConsent() {
  consentChecked.value = !consentChecked.value
}

function activateControl(
  event: AccessibleKeyboardEvent,
  action: () => void | Promise<void>,
  disabled = false,
) {
  handleAccessibleActivation(event, () => { void action() }, { disabled })
}

function toggleVisibilityFromKeyboard(event: AccessibleKeyboardEvent) {
  handleAccessibleActivation(
    event,
    () => { form.visible = !form.visible },
    { disabled: !canSave.value, selfOnly: true },
  )
}

async function openCityPicker() {
  await cityPickerFocus.open(form.cityCode)
}

async function closeCityPicker() {
  await cityPickerFocus.close()
}

async function handleCityDialogEscape(event: AccessibleKeyboardEvent) {
  await handleDialogEscape(event, closeCityPicker)
}

function handleCityDialogTab(event: AccessibleKeyboardEvent) {
  return cityPickerFocus.handleTab(event)
}

async function selectCity(city: CityCatalogItem) {
  invalidateLocationEdit()
  if (form.cityCode === city.cityCode) {
    const token = locationCoordinator.start()
    await profileController.ensureDistrictsForPrecision(city.cityCode, form.locationPrecision)
    if (!locationCoordinator.isCurrent(token)) return
    await cityPickerFocus.close()
    return
  }
  form.cityCode = city.cityCode
  form.districtCode = ''
  form.locationLat = undefined
  form.locationLng = undefined
  form.markerLabel = ''
  if (form.locationPrecision !== 'CITY') {
    setLocationPrecision(form, form.locationPrecision)
  }
  consentChecked.value = false
  const token = locationCoordinator.start()
  await profileController.ensureDistrictsForPrecision(city.cityCode, form.locationPrecision)
  if (!locationCoordinator.isCurrent(token)) return
  await cityPickerFocus.close()
}

async function changePrecision(precision: LocationPrecision) {
  if (form.locationPrecision === precision) return
  invalidateLocationEdit()
  setLocationPrecision(form, precision)
  consentChecked.value = false
  const token = locationCoordinator.start()
  await profileController.ensureDistrictsForPrecision(form.cityCode, precision)
  if (!locationCoordinator.isCurrent(token)) return
}

async function retryDistrictsForPrecision() {
  if (form.locationPrecision === 'CITY') return
  const token = locationCoordinator.start()
  await profileController.ensureDistrictsForPrecision(form.cityCode, form.locationPrecision)
  if (!locationCoordinator.isCurrent(token)) return
}

function selectDistrict(districtCode: string) {
  if (!districtOptions.value.some(district => district.districtCode === districtCode)) return
  if (form.districtCode === districtCode) return
  invalidateLocationEdit()
  form.districtCode = districtCode
  form.locationLat = undefined
  form.locationLng = undefined
  form.markerLabel = ''
  form.locationConfirmed = false
  consentChecked.value = false
}

function handlePreciseMarkerLabelInput() {
  if (form.locationPrecision !== 'PRECISE') return
  invalidateLocationEdit()
  form.locationConfirmed = false
  consentChecked.value = false
}

async function locateOnceFromPage() {
  if (locationAssistanceDisabled.value) return
  await locateOnceFromActions()
}

function handlePointConfirm(candidate: MapPointCandidate) {
  invalidateLocationEdit()
  const result = commitConfirmedLocation(form, candidate)
  if (!result.ok) {
    ymToast({ title: result.error, icon: 'none' })
    return
  }
  consentChecked.value = false
}

function precisionLabel(precision: LocationPrecision): string {
  if (precision === 'CITY') return '城市级'
  if (precision === 'DISTRICT') return '区级'
  return '精确标记点'
}

</script>

<style lang="scss" scoped>
.fmp-page {
  /* 对比度覆写：全局 --ym-text-sub(#8a8178 ≈3.8:1)与 --ym-text-light(#b6aaa0 ≈2.2:1)
     达不到正文 4.5:1 基线；参照个人中心页在页面根作用域加深辅助文字色。
     本页提示文字直接落在全局渐变页面背景上（最深合成约 rgb(236,227,212)），
     故 text-light 取比个人中心更深的 #6b635b，全部真实背景组合实测 ≥4.65:1。 */
  --ym-text-sub: #665f58;
  --ym-text-light: #6b635b;
  min-height: 100vh;
  padding: 0 36rpx 48rpx;
}

.fmp-control-button,
button.fmp-opt,
button.fmp-chip,
button.fmp-consent,
button.fmp-district-option,
button.fmp-city-popup-item {
  margin: 0;
  padding-block: 0;
  font: inherit;
  line-height: inherit;
  text-align: inherit;
  appearance: none;
}

.fmp-control-button::after,
button.fmp-opt::after,
button.fmp-chip::after,
button.fmp-consent::after,
button.fmp-district-option::after,
button.fmp-city-popup-item::after {
  border: 0;
}

.fmp-page button:focus-visible {
  outline: 4rpx solid var(--ym-campus-blue);
  outline-offset: 4rpx;
}

.fmp-loading {
  padding: 120rpx 0;
  text-align: center;
  font-size: 28rpx;
  color: var(--ym-text-sub);
}

.fmp-state-card,
.fmp-location-card {
  display: grid;
  gap: 18rpx;
  padding: 30rpx;
  background: var(--ym-paper);
  border: 1rpx solid var(--ym-border-light);
  border-radius: 24rpx;
}

.fmp-state-card {
  margin-top: 48rpx;
  text-align: center;
}

.fmp-state-title {
  font-size: 30rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.fmp-state-desc,
.fmp-location-confirmed {
  font-size: 23rpx;
  color: var(--ym-text-sub);
}

.fmp-precision-list {
  display: flex;
  flex-wrap: wrap;
  gap: 16rpx;
}

.fmp-location-card {
  margin-top: 18rpx;
}

.fmp-location-picker,
.fmp-marker-label {
  display: grid;
  gap: 12rpx;
}

.fmp-district-list {
  display: flex;
  gap: 12rpx;
  overflow-x: auto;
  padding-bottom: 4rpx;
}

.fmp-district-option {
  margin: 0;
  color: var(--ym-text-sub);
  background: var(--ym-paper);
  border: 1rpx solid var(--ym-border-light);
}

.fmp-district-option {
  flex: 0 0 auto;
  min-height: 88rpx;
  padding: 12rpx 20rpx;
  border-radius: 999rpx;
  font-size: 22rpx;
}

.fmp-marker-input {
  box-sizing: border-box;
  width: 100%;
  min-height: 72rpx;
  padding: 14rpx 18rpx;
  color: var(--ym-text-main);
  background: var(--ym-paper);
  border: 1rpx solid var(--ym-border-light);
  border-radius: 16rpx;
}

.fmp-district-option.active {
  color: #fff;
  background: var(--ym-primary);
  border-color: var(--ym-primary);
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
  width: 100%;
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
  width: 100%;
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

.fmp-privacy-precision {
  padding-top: 18rpx;
  margin-top: 18rpx;
  font-size: 23rpx;
  line-height: 1.7;
  color: var(--ym-film);
  border-top: 1rpx solid var(--ym-border-light);
}

.fmp-consent {
  display: flex;
  align-items: flex-start;
  gap: 18rpx;
  margin-top: 22rpx;
  font-size: 24rpx;
  color: var(--ym-text-main);
  width: 100%;
  padding-inline: 0;
  background: transparent;
  border: 0;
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
  padding: 0;
  font-size: 32rpx;
  color: var(--ym-text-sub);
  background: transparent;
  border: 0;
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
  width: 100%;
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
