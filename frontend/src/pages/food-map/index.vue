<template>
  <view v-if="accessState === 'active'" class="page">
    <YmTopnav active="foodmap" />
    <YmNotice
      :visible="notice.visible"
      :title="notice.title"
      :message="notice.message"
      :tone="notice.tone"
      @close="dismissNotice"
    />

    <view class="screen">
      <view class="page-head">
        <view class="ph-left">
          <view class="breadcrumb">
            <view class="crumb">
              <svg class="ci" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l9-8 9 8M5 10v10h14V10"/></svg>
              <text>蹭饭地图</text>
            </view>
          </view>
          <view class="title-row">
            <text class="h1">蹭饭地图</text>
            <view class="title-status-filter ym-scroll-x">
              <text class="filter-label">状态</text>
              <view class="filter-options status-options">
                <view
                  v-for="s in statusOptions"
                  :key="s.value"
                  class="chip filter-chip"
                  :class="{ active: fm.statusFilter.value === s.value }"
                  @tap="fm.setStatusFilter(s.value)"
                >
                  <view v-if="s.value" class="chip-dot" :style="{ background: s.dot }" />
                  <text>{{ s.label }}</text>
                </view>
              </view>
            </view>
          </view>
        </view>
      </view>

      <view v-if="fm.citiesError.value" class="data-state error-state">
        <text>{{ fm.citiesError.value }}</text>
        <text class="state-action" @tap="reloadMapData">重试</text>
      </view>
      <view v-else-if="!fm.citiesLoading.value && canonicalCities.length === 0" class="data-state">
        <text>暂时没有同学加入蹭饭地图</text>
      </view>
      <view v-if="fm.optionsError.value" class="data-state error-state">
        <text>{{ fm.optionsError.value }}</text>
        <text class="state-action" @tap="fm.loadOptions()">重试</text>
      </view>

      <view class="map-control-bar">
        <view class="control-search">
          <view class="map-search-box">
            <svg class="search-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4-4"/></svg>
            <input
              ref="mapSearchInputRef"
              v-model="mapSearchKeyword"
              class="map-search-input"
              placeholder="搜索省份、城市..."
              confirm-type="search"
              role="combobox"
              aria-autocomplete="list"
              aria-haspopup="listbox"
              aria-controls="food-map-search-results"
              :aria-expanded="showSearchResults"
              @focus="openSearchResults"
              @blur="closeSearchResultsSoon"
              @confirm="submitMapSearch"
            />
            <button
              v-if="mapSearchKeyword"
              type="button"
              class="clear-search"
              aria-label="清空地图搜索"
              tabindex="0"
              @click="clearMapSearch"
              @keydown="activateButtonOnKeyboard"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </view>
          <view v-if="showSearchResults" id="food-map-search-results" class="map-search-results" role="listbox" aria-label="省份和城市搜索结果">
            <button
              v-for="result in searchResults"
              :key="searchResultKey(result)"
              type="button"
              class="search-result"
              role="option"
              aria-selected="false"
              tabindex="0"
              :aria-label="`${result.label}，${describeSearchResult(result)}`"
              @focus="cancelSearchBlur"
              @click="handleSearchResult(result)"
              @keydown="activateButtonOnKeyboard"
            >
              <view class="result-type" :class="`result-${result.type}`">
                <text>{{ result.type === 'province' ? '省' : '城' }}</text>
              </view>
              <view class="result-main">
                <text class="result-label">{{ result.label }}</text>
                <text class="result-desc">{{ describeSearchResult(result) }}</text>
              </view>
            </button>
          </view>
        </view>

        <view class="filter-cluster tag-cluster">
          <view class="filter-label tag-label">
            <text>标签</text>
            <text class="tag-count">{{ tagOptions.length - 1 }}</text>
          </view>
          <view class="tag-window">
            <view
              v-if="canPageTagsBackward"
              class="tag-page-btn tag-page-prev"
              title="上一组标签"
              aria-label="上一组标签"
              @tap="pageTags(-1)"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
            </view>
            <view class="filter-options tag-options" :key="tagPageStart">
              <view
                v-for="t in visibleTagOptions"
                :key="t.value"
                class="chip filter-chip tag-chip"
                :class="{ active: fm.tagFilter.value === t.value }"
                @tap="fm.setTagFilter(t.value)"
              >
                <text>{{ t.label }}</text>
              </view>
            </view>
            <view
              v-if="canPageTagsForward"
              class="tag-page-btn tag-page-next"
              title="下一组标签"
              aria-label="下一组标签"
              @tap="pageTags(1)"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg>
            </view>
          </view>
        </view>
      </view>

      <view class="region-toolbar">
        <view class="region-head">
          <text class="gl">区域</text>
          <text class="region-summary">{{ scopeSummary }}</text>
        </view>
        <scroll-view scroll-x class="region-scroll ym-scroll-x">
          <view class="region-strip">
            <view class="chip" :class="{ active: provinceFilter === '' }" @tap="selectProvince('')">
              <text>全国</text>
            </view>
            <view
              v-for="p in provinceOptions"
              :key="p.name"
              class="chip"
              :class="{ active: provinceFilter === p.name, terminal: !provinceHasNextLevel(p.name) }"
              @tap="selectProvince(p.name)"
            >
              <text>{{ p.name }}</text>
              <text class="chip-count">{{ p.count }}</text>
              <text v-if="provinceFilter === p.name && !provinceHasNextLevel(p.name)" class="chip-terminal">末级</text>
            </view>
          </view>
        </scroll-view>
        <scroll-view v-if="provinceFilter && hasProvinceNextLevel" scroll-x class="region-scroll city-scroll ym-scroll-x">
          <view class="region-strip">
            <view class="chip" :class="{ active: cityFilter === '' }" @tap="selectRegionCity('')">
              <text>全省</text>
            </view>
            <view
              v-for="c in cityOptions"
              :key="c.cityCode"
              class="chip"
              :class="{ active: cityFilter === c.cityCode, terminal: true }"
              @tap="selectRegionCity(c.cityCode)"
            >
              <text>{{ c.cityName }}</text>
              <text class="chip-count">{{ c.visibleMemberCount }}</text>
              <text v-if="cityFilter === c.cityCode" class="chip-terminal">末级</text>
            </view>
          </view>
        </scroll-view>
      </view>

      <view class="fm-split">
        <!-- 地图 -->
        <view class="mapwrap">
          <view v-if="!fm.mapAvailable.value" class="map-unavailable-note">地图暂不可用，城市列表仍可使用</view>
          <view class="map-el" id="foodMapContainer" ref="mapContainerRef"></view>
          <!-- 地图不可用时，用真实聚合数据保留可点击的城市视图 -->
          <template v-if="!fm.mapAvailable.value">
            <svg class="contour" viewBox="0 0 600 560" preserveAspectRatio="none">
              <g fill="none" stroke="#b89a73" stroke-width="1" opacity="0.5">
                <path d="M-10,140 C100,90 220,160 360,110 C460,75 560,140 620,110"/>
                <path d="M-10,230 C120,180 240,250 380,200 C480,170 560,230 620,205"/>
                <path d="M-10,320 C100,270 230,340 370,290 C480,260 560,320 620,300"/>
                <path d="M-10,410 C120,360 250,430 390,380 C490,355 560,415 620,395"/>
                <path d="M-10,500 C100,450 240,520 380,470 C480,440 560,505 620,485"/>
              </g>
            </svg>
            <view
              v-for="c in geometryCities"
              :key="c.cityCode"
              class="pin"
              :class="{ sel: selectedMarkerKey === c.cityCode, province: c.markerLevel === 'province', city: c.markerLevel === 'city' }"
              :style="{ left: c.left + '%', top: c.top + '%' }"
              @tap="onGeometryCityTap(c)"
              @dblclick="onGeometryCityDblClick(c)"
            >
              <view class="bub">{{ c.cityName }} · {{ c.count }}</view>
              <view class="dot" />
            </view>
          </template>
          <view class="map-legend">
            <view class="lg"><view class="d" style="background:var(--ym-film)" /><text>愿意约饭</text></view>
            <view class="lg" style="margin-top:5px"><view class="d district" /><text>行政区高亮</text></view>
            <view class="lg" style="margin-top:5px"><view class="d" style="background:var(--ym-primary)" /><text>当前选中</text></view>
          </view>
          <view class="map-ctrl">
            <view class="ctrl-btn" title="放大" aria-label="放大地图" @tap="mapZoom(1)"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg></view>
            <view class="ctrl-btn" title="缩小" aria-label="缩小地图" @tap="mapZoom(-1)"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/></svg></view>
            <view class="ctrl-btn" title="重置" aria-label="重置地图和筛选" @tap="resetMapState"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 3v6h6"/></svg></view>
          </view>
        </view>

        <!-- 成员抽屉 -->
        <view class="card members-drawer">
          <view class="drawer-head">
            <view class="dt">
              <text class="dt-b">{{ drawerTitle }}</text>
              <text v-if="fm.selectedCity.value" class="dt-link" @tap="goCityMembers">查看全部 {{ membersTotal }} 位 ›</text>
              <text v-else-if="fm.selectedMemberRegion.value" class="dt-link dt-link-muted">当前区域名单</text>
              <text v-else class="dt-link dt-link-muted">单击标点查看名单</text>
            </view>
            <view class="dm">
              <text>{{ membersTotal }} 位同学 · </text>
              <text class="dm-em">{{ openCount }}</text>
              <text> 位愿意约饭</text>
            </view>
          </view>
          <view class="drawer-list-wrap">
            <scroll-view
              scroll-y
              class="drawer-list ym-scroll-y"
              :scroll-into-view="memberScrollTarget"
              @scrolltolower="handleDrawerScrollToLower"
            >
              <text
                class="member-selection-status"
                role="status"
                aria-live="polite"
                aria-atomic="true"
              >{{ selectedMemberAnnouncement }}</text>
              <template v-if="hasMemberScope">
                <view v-if="fm.membersLoading.value && displayMembers.length === 0" class="loading-tip">加载中...</view>
                <view v-else-if="fm.membersError.value && displayMembers.length === 0" class="loading-tip error-tip">
                  <text>{{ fm.membersError.value }}</text>
                  <text class="state-action" @tap="retrySelectedMembers">重试</text>
                </view>
                <view v-else-if="displayMembers.length === 0" class="loading-tip">这个筛选范围暂时还没有同学加入地图</view>
                <view
                  v-for="(m, index) in displayMembers"
                  :id="memberCardAnchorId(m.userId, index)"
                  :key="m.userId"
                  class="card member"
                  :class="{ selected: selectedMemberId === m.userId }"
                  :aria-current="selectedMemberId === m.userId ? 'location' : undefined"
                >
                  <view class="member-top">
                    <image v-if="avatarUrl(m)" class="avatar av avatar-image" :src="avatarUrl(m)" mode="aspectFill" @error="handleAvatarError(m)" />
                    <view v-else class="avatar av" :style="{ background: memberColor(m) }">{{ memberInitial(m) }}</view>
                    <view class="mi">
                      <text class="mi-b">{{ memberName(m) }}</text>
                      <text class="mi-ct">{{ memberCityName(m) }}</text>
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
                <view v-if="fm.membersError.value && displayMembers.length > 0" class="loading-tip error-tip">
                  <text>{{ fm.membersError.value }}</text>
                  <text class="state-action" @tap="retrySelectedMembers">重试</text>
                </view>
              </template>
              <template v-else>
                <view class="loading-tip">单击地图标点查看该地区同学名单</view>
              </template>
            </scroll-view>
          </view>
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
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import YmPageAccessState from '@/components/ym-page-access-state/ym-page-access-state.vue'
import YmTopnav from '@/components/ym-topnav/ym-topnav.vue'
import YmNotice from '@/components/ym-notice/ym-notice.vue'
import { useFoodMap } from '@/modules/food-map/use-food-map'
import { ymToast } from '@/modules/feedback/use-feedback'
import { useActivePageAccess } from '@/modules/auth/page-access'
import { useAuthStore } from '@/stores/auth'
import {
  AVAILABILITY_STATUS_CONFIG,
  FOOD_TAG_CONFIG,
  getCityColor,
} from '@/modules/food-map/config'
import { getCityAdcode, getProvinceAdcode } from '@/modules/food-map/adcodes'
import { getContactTypeLabel } from '@/modules/profile/contact-type'
import { createFoodMapMemberRuntime } from './member-card-runtime'
import { createFoodMapMemberLayerRuntime, memberCardAnchorId } from './member-layer-runtime'
import { createFoodMapRendererRuntime } from './map-renderer-runtime'
import { getFoodMapOpenCount } from './map-summary-runtime'
import {
  buildProvinceAggregations,
  getProvinceMarkerKey,
  getCityScopeDrillState,
  getMapCityDrillTarget,
  getProvinceDrillState,
  normalizeFoodMapCities,
  searchFoodMapTargets,
} from '@/modules/food-map/region-drill'
import { createAmapRenderer } from '@/platform/map'
import type {
  MapRenderer,
  MapCityMarker,
  MapScope,
  MapCitySelectEvent,
  MapMemberSelectEvent,
} from '@/platform/map'
import { mediaApi, userApi } from '@/api'
import { isStale } from '@/utils'
import { activateButtonOnKeyboard } from '@/utils/keyboard-activation'
import type { FoodMapMember, AvailabilityStatus, FoodTag, CityAggregation, UserContact } from '@/types'
import type { FoodMapSearchTarget } from '@/modules/food-map/region-drill'

const fm = useFoodMap()
const authStore = useAuthStore()
const {
  accessState,
  initialize: initializePageAccess,
  retry: retryPageAccess,
} = useActivePageAccess(authStore, {
  reLaunch: uni.reLaunch,
  showToast: ymToast,
})
const TAG_PAGE_SIZE = 8
const TAG_PAGE_STEP = 7

const mapContainerRef = ref<any>(null)
const mapSearchInputRef = ref<HTMLInputElement | null>(null)
let renderer: MapRenderer | null = null
let mapObserver: IntersectionObserver | null = null
let mapInitStarted = false
let mapDisposed = false
let mapInitGeneration = 0

const mapRendererRuntime = createFoodMapRendererRuntime(createAmapRenderer, () => {
  fm.setMapUnavailable()
})

const memberRuntime = createFoodMapMemberRuntime({
  revealContact: userApi.revealContact,
  loadAvatarAccessUrl: mediaApi.getAccessUrl,
})
const selectedCityName = ref('')
const selectedProvinceName = ref('')
const mapSearchKeyword = ref('')
const searchFocused = ref(false)
const provinceFilter = ref('')
const cityFilter = ref('')
const tagPageStart = ref(0)
let noticeTimer: ReturnType<typeof setTimeout> | null = null
let searchBlurTimer: ReturnType<typeof setTimeout> | null = null

const notice = ref<{
  visible: boolean
  title: string
  message: string
  tone: 'info' | 'success' | 'warning'
}>({
  visible: false,
  title: '区域提示',
  message: '',
  tone: 'info',
})

const statusOptions = computed<Array<{ value: AvailabilityStatus | ''; label: string; dot: string }>>(() => [
  { value: '', label: '全部', dot: 'var(--ym-text-sub)' },
  ...(fm.options.value?.availabilityStatuses || []).map((value) => ({
    value,
    label: AVAILABILITY_STATUS_CONFIG[value]?.shortLabel || value,
    dot: AVAILABILITY_STATUS_CONFIG[value]?.dotColor || 'var(--ym-text-sub)',
  })),
])
const tagOptions = computed<Array<{ value: FoodTag | ''; label: string }>>(() => [
  { value: '', label: '不限' },
  ...(fm.options.value?.foodTags || []).map((value) => ({
    value,
    label: FOOD_TAG_CONFIG[value]?.label || value,
  })),
])
const lastTagPageStart = computed(() => Math.max(0, tagOptions.value.length - TAG_PAGE_SIZE))
const visibleTagOptions = computed(() =>
  tagOptions.value.slice(tagPageStart.value, tagPageStart.value + TAG_PAGE_SIZE),
)
const canPageTagsBackward = computed(() => tagPageStart.value > 0)
const canPageTagsForward = computed(() => tagPageStart.value < lastTagPageStart.value)

const displayMembers = computed(() => fm.members.value)
const memberMarkerCityCode = computed(() =>
  fm.selectedMemberRegion.value ? null : fm.selectedCity.value?.cityCode || null,
)
const selectedMemberId = ref<string | null>(null)
const memberScrollTarget = ref('')
const selectedMemberAnnouncement = computed(() => (
  selectedMemberId.value ? '已定位到当前成员卡片' : ''
))
const memberLayerRuntime = createFoodMapMemberLayerRuntime({
  setMemberMarkers(markers) {
    if (!renderer) return false
    renderer.setMemberMarkers(markers)
    return true
  },
  nextTick: async () => {
    await nextTick()
  },
  setSelectedMemberId(memberId) {
    selectedMemberId.value = memberId
  },
  setScrollTarget(target) {
    memberScrollTarget.value = target
  },
})
const canonicalCities = computed(() => normalizeFoodMapCities(fm.cities.value))
const provinceAggregations = computed(() => buildProvinceAggregations(canonicalCities.value))
const hasMemberScope = computed(() => Boolean(fm.selectedCity.value || fm.selectedMemberRegion.value))
const selectedRegionCities = computed(() => {
  const region = fm.selectedMemberRegion.value
  if (!region) return []
  return region.cityCodes
    .map((cityCode) => canonicalCities.value.find((city) => city.cityCode === cityCode))
    .filter((city): city is CityAggregation => Boolean(city))
})
const drawerCities = computed(() => {
  if (fm.selectedCity.value) return [fm.selectedCity.value]
  if (fm.selectedMemberRegion.value) return selectedRegionCities.value
  if (selectedProvinceName.value) {
    return canonicalCities.value.filter((city) => city.provinceName === selectedProvinceName.value)
  }
  if (provinceFilter.value) return provinceCities.value
  return canonicalCities.value
})
const drawerTitle = computed(() => {
  if (fm.selectedCity.value) return fm.selectedCity.value.cityName
  if (fm.selectedMemberRegion.value) return fm.selectedMemberRegion.value.title
  if (selectedProvinceName.value) return selectedProvinceName.value
  if (provinceFilter.value) return provinceFilter.value
  return '选择地区'
})
const membersTotal = computed(() =>
  hasMemberScope.value
    ? fm.memberTotal.value || displayMembers.value.length
    : drawerCities.value.reduce((sum, city) => sum + city.visibleMemberCount, 0),
)
const openCount = computed(() => getFoodMapOpenCount(fm.selectedCity.value, drawerCities.value))
const provinceOptions = computed(() => {
  return provinceAggregations.value
    .map((province) => ({
      name: province.provinceName,
      count: province.visibleMemberCount,
      adcode: province.provinceAdcode || getProvinceAdcode(province.provinceName),
    }))
    .sort((a, b) => b.count - a.count)
})
const provinceCities = computed(() => {
  if (!provinceFilter.value) return canonicalCities.value
  return canonicalCities.value.filter((c) => c.provinceName === provinceFilter.value)
})
const cityOptions = computed(() =>
  provinceFilter.value
    ? getProvinceDrillState(provinceFilter.value, canonicalCities.value).nextCities
    : provinceCities.value
      .slice()
      .sort((a, b) => b.visibleMemberCount - a.visibleMemberCount),
)
const provinceDrillState = computed(() =>
  provinceFilter.value ? getProvinceDrillState(provinceFilter.value, canonicalCities.value) : null,
)
const hasProvinceNextLevel = computed(() => Boolean(provinceDrillState.value?.hasNextLevel))
const filteredCities = computed(() => {
  const base = provinceCities.value
  if (!cityFilter.value) return base
  return base.filter((c) => c.cityCode === cityFilter.value)
})
const scopeSummary = computed(() => {
  const count = filteredCities.value.length
  const members = filteredCities.value.reduce((sum, c) => sum + c.visibleMemberCount, 0)
  const label = cityFilter.value
    ? filteredCities.value[0]?.cityName || '城市'
    : provinceFilter.value || '全国'
  return `${label} · ${count} 城 · ${members} 位`
})
const mapScope = computed<MapScope>(() => {
  if (cityFilter.value) {
    const city = filteredCities.value[0] || fm.selectedCity.value
    const adcode = city?.cityAdcode || getCityAdcode(cityFilter.value)
    if (city && adcode) {
      return {
        level: 'city',
        name: city.cityName,
        adcode,
        provinceAdcode: city.provinceAdcode || getProvinceAdcode(city.provinceName),
      }
    }
  }

  if (provinceFilter.value) {
    const province = provinceOptions.value.find((p) => p.name === provinceFilter.value)
    const adcode = province?.adcode || getProvinceAdcode(provinceFilter.value)
    if (adcode) {
      return {
        level: 'province',
        name: provinceFilter.value,
        adcode,
      }
    }
  }

  return { level: 'country' }
})
const geometryCities = computed(() =>
  mapMarkers.value.map((m) => ({
    cityCode: m.cityCode,
    cityName: m.cityName,
    markerLevel: m.markerLevel || 'city',
    count: m.visibleMemberCount,
    ...geometryPosition(m.longitude, m.latitude),
  })),
)
const mapMarkers = computed<MapCityMarker[]>(() => {
  if (mapScope.value.level === 'country') {
    return provinceAggregations.value.map((province) => ({
      cityCode: province.markerKey,
      cityName: province.provinceName,
      markerLevel: 'province',
      provinceName: province.provinceName,
      provinceAdcode: province.provinceAdcode || getProvinceAdcode(province.provinceName),
      longitude: province.longitude,
      latitude: province.latitude,
      visibleMemberCount: province.visibleMemberCount,
      openToMeetCount: province.openToMeetCount,
    }))
  }

  return filteredCities.value.map((city) => ({
    cityCode: city.cityCode,
    cityName: city.cityName,
    markerLevel: 'city',
    provinceName: city.provinceName,
    provinceAdcode: city.provinceAdcode || getProvinceAdcode(city.provinceName),
    cityAdcode: city.cityAdcode || getCityAdcode(city.cityCode),
    longitude: city.longitude,
    latitude: city.latitude,
    visibleMemberCount: city.visibleMemberCount,
    openToMeetCount: city.openToMeetCount,
  }))
})
const selectedMarkerKey = computed(() => {
  if (fm.selectedCity.value) return fm.selectedCity.value.cityCode
  if (fm.selectedMemberRegion.value) return fm.selectedMemberRegion.value.key
  if (selectedProvinceName.value && mapScope.value.level === 'country') {
    return getProvinceMarkerKey(selectedProvinceName.value)
  }
  return null
})
const searchResults = computed(() =>
  searchFoodMapTargets(canonicalCities.value, mapSearchKeyword.value),
)
const showSearchResults = computed(() =>
  Boolean(searchFocused.value && mapSearchKeyword.value.trim() && searchResults.value.length > 0),
)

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
  const idx = memberName(m).charCodeAt(0) % colors.length
  return colors[idx]
}
function syncMemberMarkers() {
  memberLayerRuntime.sync(memberMarkerCityCode.value, displayMembers.value)
}
function onMapMemberSelect(event: MapMemberSelectEvent) {
  void memberLayerRuntime.select(event.memberId, displayMembers.value)
}
function memberCityName(m: FoodMapMember) {
  return canonicalCities.value.find((city) => city.cityCode === m.cityCode)?.cityName
    || m.locationText
    || drawerTitle.value
}
function memberTags(m: FoodMapMember) {
  return (m.foodTags || []).map((t) => FOOD_TAG_CONFIG[t]?.label || t)
}
function contactLabel(contact: UserContact) {
  return getContactTypeLabel(contact.type)
}
function contactLabelForMember(m: FoodMapMember) {
  const contact = memberRuntime.visibleContact(m)
  return contact ? contactLabel(contact) : '联系方式'
}
function hasVisibleContact(m: FoodMapMember) {
  return Boolean(memberRuntime.visibleContact(m))
}
function hasContactReveal(m: FoodMapMember) {
  return memberRuntime.hasValue(m)
}
function contactDisplay(m: FoodMapMember) {
  return memberRuntime.contactDisplay(m)
}
function contactRemaining(m: FoodMapMember) {
  return memberRuntime.remaining(m)
}
function contactLoading(m: FoodMapMember) {
  return memberRuntime.loading(m)
}
function contactError(m: FoodMapMember) {
  return memberRuntime.error(m)
}
function avatarUrl(m: FoodMapMember) {
  return memberRuntime.avatarUrl(m)
}
function handleAvatarError(m: FoodMapMember) {
  memberRuntime.clearAvatar(m)
}

function clampTagPageStart(start: number) {
  return Math.min(lastTagPageStart.value, Math.max(0, start))
}

function pageTags(direction: -1 | 1) {
  tagPageStart.value = clampTagPageStart(tagPageStart.value + direction * TAG_PAGE_STEP)
}

function ensureTagVisible(tagValue: FoodTag | '') {
  const activeIndex = tagOptions.value.findIndex((tag) => tag.value === tagValue)
  if (activeIndex < 0) return
  if (activeIndex < tagPageStart.value || activeIndex >= tagPageStart.value + TAG_PAGE_SIZE) {
    tagPageStart.value = clampTagPageStart(Math.floor(activeIndex / TAG_PAGE_STEP) * TAG_PAGE_STEP)
  }
}

async function revealContact(m: FoodMapMember) {
  await memberRuntime.reveal(m)
}

async function ensureMapContainer(cancelled: () => boolean): Promise<HTMLElement | null> {
  const containerId = 'foodMapContainer'
  const wrapperSelector = '.mapwrap'

  // 1. 优先使用 Vue ref（uni-app H5 中 ref 可能返回组件实例，需取 $el）
  const refVal = mapContainerRef.value
  const refEl =
    refVal instanceof HTMLElement
      ? refVal
      : refVal?.$el instanceof HTMLElement
        ? refVal.$el
        : null
  if (cancelled()) return null
  if (refEl) {
    if (!refEl.id) refEl.id = containerId
    return refEl
  }

  // 2. 回退到 querySelector（id 在 uni-app 编译后可能不在 DOM 上）
  const byId = document.getElementById(containerId)
  if (byId) return byId

  const byQuery = document.querySelector(`[id="${containerId}"]`)
  if (byQuery) return byQuery as HTMLElement

  // 3. 等待 .mapwrap 渲染完成并动态创建容器
  for (let i = 0; i < 100; i++) {
    if (cancelled()) return null
    const wrapper = document.querySelector(wrapperSelector)
    if (wrapper) {
      const el = document.createElement('div')
      el.id = containerId
      el.className = 'map-el'
      wrapper.appendChild(el)
      return el
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
    if (cancelled()) return null
  }
  return null
}

function onGeometryCityTap(c: { cityCode: string; cityName: string; markerLevel: string; count: number }) {
  if (c.markerLevel === 'province') {
    selectProvincePreview(c.cityName)
    return
  }
  const city = canonicalCities.value.find((x) => x.cityCode === c.cityCode)
  if (city) selectCity(city)
}

function onGeometryCityDblClick(c: { cityCode: string; cityName: string; markerLevel: string; count: number }) {
  if (c.markerLevel === 'province') {
    enterProvinceScope(c.cityName)
    return
  }
  const city = canonicalCities.value.find((x) => x.cityCode === c.cityCode)
  if (city) enterCityScope(city)
}

function geometryPosition(longitude: number, latitude: number) {
  const left = ((longitude - 73) / (135 - 73)) * 100
  const top = ((54 - latitude) / (54 - 18)) * 100
  return {
    left: Math.min(92, Math.max(8, Math.round(left))),
    top: Math.min(88, Math.max(12, Math.round(top))),
  }
}

function goCityMembers() {
  const city = fm.selectedCity.value
  if (!city) {
    showNotice('请先在地图上单击一座城市，再查看同学名单。', '先选择城市', 'info')
    return
  }
  const code = city.cityCode
  const name = encodeURIComponent(city.cityName)
  uni.navigateTo({ url: `/pages/food-map/city?cityCode=${code}&cityName=${name}` })
}

function mapZoom(delta: number) {
  renderer?.zoom(delta)
}

function handleDrawerScrollToLower() {
  if (hasMemberScope.value) {
    fm.loadMoreMembers()
  }
}

async function resetMapState() {
  provinceFilter.value = ''
  cityFilter.value = ''
  selectedProvinceName.value = ''
  selectedCityName.value = ''
  mapSearchKeyword.value = ''
  fm.statusFilter.value = ''
  fm.tagFilter.value = ''
  tagPageStart.value = 0
  await fm.loadCities()
  await selectCountryMembers()
  await nextTick()
  renderMarkers(true)
  renderer?.resetView()
}

async function reloadMapData() {
  await fm.loadCities()
  if (!fm.citiesError.value) await selectCountryMembers()
}

function retrySelectedMembers() {
  if (fm.selectedCity.value) {
    fm.loadMembers(fm.selectedCity.value.cityCode, true)
    return
  }
  if (fm.selectedMemberRegion.value) fm.loadMoreMembers()
}

function dismissNotice() {
  if (noticeTimer) {
    clearTimeout(noticeTimer)
    noticeTimer = null
  }
  notice.value.visible = false
}

function showNotice(message: string, title = '区域提示', tone: 'info' | 'success' | 'warning' = 'info') {
  if (noticeTimer) clearTimeout(noticeTimer)
  notice.value = {
    visible: true,
    title,
    message,
    tone,
  }
  noticeTimer = setTimeout(() => {
    notice.value.visible = false
    noticeTimer = null
  }, 2400)
}

function provinceHasNextLevel(provinceName: string) {
  return getProvinceDrillState(provinceName, canonicalCities.value).hasNextLevel
}

function getProvinceCities(provinceName: string) {
  return getProvinceDrillState(provinceName, canonicalCities.value).nextCities
}

async function selectMemberRegion(key: string, title: string, cities: CityAggregation[]) {
  await fm.selectMemberRegion({ key, title, cities })
}

async function selectCountryMembers() {
  selectedProvinceName.value = ''
  selectedCityName.value = ''
  await selectMemberRegion('country', '全国', canonicalCities.value)
}

function renderMarkers(fitView = false) {
  if (!renderer) return
  renderer.setSelectedCity(selectedMarkerKey.value)
  renderer.setScope(mapScope.value)
  renderer.setMarkers(mapMarkers.value, { fitView })
}

function selectCity(city: CityAggregation, resetView = false) {
  selectedProvinceName.value = ''
  selectedCityName.value = city.cityName
  fm.selectCity(city)
  if (cityFilter.value && cityFilter.value !== city.cityCode) {
    cityFilter.value = city.cityCode
  }
  nextTick(() => {
    renderMarkers(resetView)
    if (resetView) renderer?.resetView()
  })
}

function enterCityScope(city: CityAggregation, resetView = true) {
  const drillState = getCityScopeDrillState(city, {
    provinceFilter: provinceFilter.value,
    cityFilter: cityFilter.value,
  })
  if (!drillState.hasNextLevel) {
    showNotice(drillState.hint, city.cityName, 'warning')
    return
  }

  const target = drillState.target || getMapCityDrillTarget(city)
  provinceFilter.value = target.provinceFilter
  cityFilter.value = target.cityFilter
  selectCity(city, resetView)
}

function selectProvincePreview(provinceName: string, resetView = false) {
  selectedProvinceName.value = provinceName
  selectedCityName.value = ''
  selectMemberRegion(getProvinceMarkerKey(provinceName), provinceName, getProvinceCities(provinceName))
  nextTick(() => {
    renderMarkers(resetView)
    if (resetView) renderer?.resetView()
  })
}

function enterProvinceScope(provinceName: string) {
  const drillState = getProvinceDrillState(provinceName, canonicalCities.value)
  if (!drillState.hasNextLevel) {
    selectProvincePreview(provinceName)
    showNotice(drillState.hint, '已到末级区域', 'warning')
    return
  }
  provinceFilter.value = provinceName
  cityFilter.value = ''
  selectedProvinceName.value = ''
  selectedCityName.value = ''
  selectMemberRegion(getProvinceMarkerKey(provinceName), provinceName, drillState.nextCities)
  nextTick(() => {
    renderMarkers(true)
    renderer?.resetView()
  })
}

async function selectProvince(provinceName: string) {
  provinceFilter.value = provinceName
  cityFilter.value = ''
  selectedProvinceName.value = ''
  selectedCityName.value = ''
  if (provinceName) {
    await selectMemberRegion(getProvinceMarkerKey(provinceName), provinceName, getProvinceCities(provinceName))
  } else {
    await selectCountryMembers()
  }

  if (provinceName && !provinceHasNextLevel(provinceName)) {
    showNotice(getProvinceDrillState(provinceName, canonicalCities.value).hint, '已到末级区域', 'warning')
  }

  nextTick(() => {
    renderMarkers(true)
    renderer?.resetView()
  })
}

function selectRegionCity(cityCode: string) {
  if (!cityCode) {
    cityFilter.value = ''
    selectedCityName.value = ''
    if (provinceFilter.value) {
      selectMemberRegion(getProvinceMarkerKey(provinceFilter.value), provinceFilter.value, provinceCities.value)
    } else {
      selectCountryMembers()
    }
    nextTick(() => {
      renderMarkers(true)
      renderer?.resetView()
    })
    return
  }

  const targetCity = provinceCities.value.find((city) => city.cityCode === cityCode)
    || canonicalCities.value.find((city) => city.cityCode === cityCode)
  if (targetCity) {
    enterCityScope(targetCity)
  } else {
    selectedCityName.value = ''
    selectCountryMembers()
    renderMarkers(true)
    renderer?.resetView()
  }
}

function onMapMarkerSelect(e: MapCitySelectEvent) {
  if (e.level === 'province') {
    const provinceName = e.provinceName || e.cityName || e.cityCode.replace(/^province:/, '')
    if (e.action === 'drill') {
      enterProvinceScope(provinceName)
    } else {
      selectProvincePreview(provinceName)
    }
    return
  }

  const city = canonicalCities.value.find((c) => c.cityCode === e.cityCode)
  if (!city) return
  if (e.action === 'drill') {
    enterCityScope(city)
  } else {
    selectCity(city)
  }
}

function describeSearchResult(result: FoodMapSearchTarget): string {
  if (result.type === 'province') return `省份 · ${result.visibleMemberCount} 位`
  return `城市 · ${result.provinceName} · ${result.visibleMemberCount} 位`
}

function searchResultKey(result: FoodMapSearchTarget): string {
  return result.type === 'province' ? result.markerKey : `city:${result.cityCode}`
}

function handleSearchResult(result: FoodMapSearchTarget) {
  mapSearchKeyword.value = result.label
  searchFocused.value = false
  if (result.type === 'province') {
    selectProvincePreview(result.provinceName, true)
    return
  }
  const city = canonicalCities.value.find((c) => c.cityCode === result.cityCode)
  if (city) selectCity(city)
}

function closeSearchResultsSoon() {
  cancelSearchBlur()
  searchBlurTimer = setTimeout(() => {
    searchFocused.value = false
    searchBlurTimer = null
  }, 140)
}

function cancelSearchBlur() {
  if (!searchBlurTimer) return
  clearTimeout(searchBlurTimer)
  searchBlurTimer = null
}

function openSearchResults() {
  cancelSearchBlur()
  searchFocused.value = true
}

async function clearMapSearch() {
  cancelSearchBlur()
  mapSearchKeyword.value = ''
  searchFocused.value = true
  await nextTick()
  mapSearchInputRef.value?.focus()
}

function submitMapSearch() {
  const first = searchResults.value[0]
  if (first) {
    handleSearchResult(first)
    return
  }
  if (mapSearchKeyword.value.trim()) {
    showNotice('没有找到匹配的省份或城市，可以换个关键词试试。', '没有搜索结果', 'info')
  }
}

async function initMapRenderer() {
  if (mapDisposed || mapInitStarted || renderer) return
  mapInitStarted = true
  const generation = ++mapInitGeneration
  const cancelled = () => mapDisposed || generation !== mapInitGeneration
  await nextTick()
  if (cancelled()) return
  await new Promise((resolve) => setTimeout(resolve, 0))
  if (cancelled()) return

  const el = await ensureMapContainer(cancelled)
  if (cancelled()) return
  if (!el) {
    fm.setMapUnavailable()
    return
  }

  await mapRendererRuntime.initialize(el, (acquired) => {
    renderer = acquired
    memberLayerRuntime.reset()
    acquired.onCitySelect(onMapMarkerSelect)
    acquired.onMemberSelect(onMapMemberSelect)
    renderMarkers(true)
    syncMemberMarkers()
  })
}

function initMapWhenVisible() {
  if (typeof IntersectionObserver === 'undefined') {
    initMapRenderer()
    return
  }

  const wrapper = document.querySelector('.mapwrap')
  if (!wrapper) {
    initMapRenderer()
    return
  }

  mapObserver = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return
    mapObserver?.disconnect()
    mapObserver = null
    initMapRenderer()
  }, { rootMargin: '160px' })
  mapObserver.observe(wrapper)
}

watch(filteredCities, () => {
  const selected = fm.selectedCity.value
  if (selected && !filteredCities.value.some((c) => c.cityCode === selected.cityCode)) {
    selectedCityName.value = ''
    selectCountryMembers()
  }
  renderMarkers(true)
})
watch(() => fm.selectedCity.value, (c) => {
  if (c) {
    selectedCityName.value = c.cityName
    renderer?.setSelectedCity(c.cityCode)
    renderMarkers()
  } else {
    renderer?.setSelectedCity(selectedMarkerKey.value)
    renderMarkers()
  }
})
watch(() => fm.tagFilter.value, (tagValue) => {
  ensureTagVisible(tagValue)
})
watch([memberMarkerCityCode, displayMembers], () => {
  syncMemberMarkers()
})
watch(displayMembers, (currentMembers) => {
  void memberRuntime.syncAvatars(currentMembers)
}, { immediate: true })

onMounted(async () => {
  await initializePageAccess(async () => {
    await fm.loadCities()
    await selectCountryMembers()
    await fm.loadOptions()
    await nextTick()
    initMapWhenVisible()
  })
})

onUnmounted(() => {
  mapDisposed = true
  mapInitGeneration += 1
  dismissNotice()
  cancelSearchBlur()
  mapObserver?.disconnect()
  mapObserver = null
  memberLayerRuntime.destroy()
  mapRendererRuntime.cleanup()
  renderer = null
  memberRuntime.cleanup()
})
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  width: 100%;
  background: radial-gradient(50% 40% at 8% 0%, #efe6d6 0%, transparent 55%),
    radial-gradient(45% 50% at 100% 100%, #e7dcc9 0%, transparent 50%),
    linear-gradient(165deg, #ece3d3, #ddd0bb);
}

.screen {
  flex: 1;
  display: flex;
  flex-direction: column;
  width: 100%;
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

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin-bottom: 24px;
  flex-wrap: wrap;
  gap: 16px;
}
.ph-left {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 100%;
}
.title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  width: 100%;
}
.h1 {
  font-family: var(--display);
  font-size: 30px;
  font-weight: 700;
  color: var(--ym-text-main);
}
.title-status-filter {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 8px 7px 12px;
  border: 1px solid rgba(139, 94, 60, 0.08);
  border-radius: 999px;
  background: rgba(255, 253, 248, 0.5);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.42), 0 12px 28px -24px rgba(55, 42, 28, 0.28);
}

/* 面包屑 */
.breadcrumb {
  display: flex;
  align-items: center;
  gap: 6px;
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
  -webkit-backdrop-filter: blur(14px) saturate(1.6);
  border: 1px solid rgba(139, 94, 60, 0.1);
  color: var(--ym-text-sub);
  transition: 0.2s;
}
.crumb:hover {
  color: var(--ym-primary);
  border-color: var(--ym-primary-soft);
}
.crumb .ci {
  width: 13px;
  height: 13px;
  opacity: 0.7;
}

/* 工具栏 */
.gl {
  font-size: 11px;
  color: var(--ym-text-light);
  font-weight: 600;
  margin-right: 2px;
  letter-spacing: 0.04em;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  padding: 7px 13px;
  border-radius: 999px;
  background: var(--ym-paper);
  border: 1px solid var(--ym-border-faint);
  color: var(--ym-text-sub);
  white-space: nowrap;
  cursor: pointer;
  transition: 0.18s;
  font-weight: 500;
}
.chip:hover {
  border-color: var(--ym-primary-soft);
  color: var(--ym-text-main);
  transform: translateY(-1px);
}
.chip.active {
  background: var(--ym-primary);
  border-color: var(--ym-primary);
  color: #fff;
  box-shadow: 0 4px 12px -3px rgba(139, 94, 60, 0.45);
}
.chip-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.85;
}
.chip-count {
  min-width: 18px;
  height: 18px;
  padding: 0 6px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 700;
  background: rgba(139, 94, 60, 0.1);
  color: currentColor;
}
.chip.active .chip-count {
  background: rgba(255, 255, 255, 0.18);
  color: #fff;
}
.chip.terminal:not(.active) {
  border-style: dashed;
  color: var(--ym-text-light);
}
.chip-terminal {
  height: 18px;
  padding: 0 6px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 700;
  background: rgba(255, 255, 255, 0.22);
  color: currentColor;
}
.map-control-bar {
  position: relative;
  z-index: 7;
  display: grid;
  grid-template-columns: minmax(320px, 0.82fr) minmax(0, 1.18fr);
  align-items: center;
  gap: 10px;
  margin: -6px 0 14px;
  padding: 10px;
  border: 1px solid rgba(139, 94, 60, 0.08);
  border-radius: 18px;
  background: rgba(255, 253, 248, 0.48);
  backdrop-filter: blur(14px) saturate(1.4);
  -webkit-backdrop-filter: blur(14px) saturate(1.4);
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.04), 0 16px 36px -24px rgba(55, 42, 28, 0.28);
}
.control-search {
  position: relative;
  min-width: 0;
}
.filter-cluster {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 2px;
}
.filter-label {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--ym-text-light);
  font-weight: 700;
  letter-spacing: 0.04em;
}
.filter-options {
  display: flex;
  align-items: center;
  gap: 6px;
}
.status-options {
  flex-wrap: nowrap;
}
.filter-chip {
  height: 34px;
  padding: 0 12px;
  background: rgba(255, 253, 248, 0.72);
}
.tag-cluster {
  overflow: hidden;
  align-items: center;
}
.tag-label {
  height: 30px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.tag-count {
  min-width: 16px;
  height: 16px;
  padding: 0 5px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(139, 94, 60, 0.08);
  color: var(--ym-primary);
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
}
.tag-window {
  position: relative;
  flex: 1;
  min-width: 0;
  height: 44px;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 6px;
  border: 1px solid rgba(139, 94, 60, 0.08);
  border-radius: 15px;
  background: linear-gradient(180deg, rgba(255, 253, 248, 0.62), rgba(255, 253, 248, 0.34));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.52);
  overflow: hidden;
}
.tag-options {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  overflow: hidden;
  animation: tagWindowIn 0.22s cubic-bezier(0.22, 0.61, 0.36, 1);
}
.tag-chip {
  flex: 0 0 auto;
  min-width: 44px;
  max-width: 92px;
  height: 30px;
  justify-content: center;
  padding: 0 12px;
  white-space: nowrap;
}
.tag-chip text {
  display: block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  word-break: keep-all;
}
.tag-page-btn {
  width: 30px;
  height: 30px;
  border-radius: 999px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ym-primary);
  background: rgba(139, 94, 60, 0.08);
  border: 1px solid rgba(139, 94, 60, 0.1);
  cursor: pointer;
  transition: transform 0.18s ease, background 0.18s ease, color 0.18s ease, box-shadow 0.18s ease;
  flex-shrink: 0;
}
.tag-page-btn svg {
  width: 15px;
  height: 15px;
}
.tag-page-btn:hover {
  color: #fff;
  background: var(--ym-primary);
  box-shadow: 0 6px 14px -8px rgba(139, 94, 60, 0.55);
  transform: translateY(-1px);
}
@keyframes tagWindowIn {
  from { opacity: 0; transform: translateY(3px); }
  to { opacity: 1; transform: translateY(0); }
}
.region-toolbar {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 10px 12px;
  align-items: center;
  margin: 0 0 18px;
  padding: 10px 12px;
  border: 1px solid rgba(139, 94, 60, 0.08);
  border-radius: 16px;
  background: rgba(255, 253, 248, 0.42);
  backdrop-filter: blur(12px) saturate(1.4);
  -webkit-backdrop-filter: blur(12px) saturate(1.4);
}
.region-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 132px;
}
.region-summary {
  font-size: 11px;
  color: var(--ym-text-sub);
  font-weight: 600;
  white-space: nowrap;
}
.region-scroll {
  min-width: 0;
  white-space: nowrap;
}
.city-scroll {
  grid-column: 2;
}
.region-strip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 1px 2px;
}
.map-search-box {
  height: 44px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 14px;
  border: 1px solid rgba(139, 94, 60, 0.1);
  border-radius: 999px;
  background: rgba(255, 253, 248, 0.82);
  backdrop-filter: blur(16px) saturate(1.4);
  -webkit-backdrop-filter: blur(16px) saturate(1.4);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.52), 0 8px 22px -18px rgba(55, 42, 28, 0.24);
}
.search-icon {
  width: 15px;
  height: 15px;
  color: var(--ym-text-light);
  flex-shrink: 0;
}
.map-search-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  font-size: 13px;
  color: var(--ym-text-main);
}
.clear-search {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ym-text-light);
  cursor: pointer;
  transition: 0.18s;
  margin: 0;
  padding: 0;
  border: 0;
  font: inherit;
  line-height: 1;
}
.clear-search svg {
  width: 13px;
  height: 13px;
}
.clear-search:hover {
  color: var(--ym-primary);
  background: rgba(139, 94, 60, 0.08);
}
.map-search-results {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  right: 0;
  padding: 8px;
  border-radius: 14px;
  border: 1px solid rgba(139, 94, 60, 0.1);
  background: rgba(255, 253, 248, 0.96);
  box-shadow: 0 18px 42px -22px rgba(55, 42, 28, 0.32);
}
.search-result {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 10px;
  cursor: pointer;
  transition: 0.18s;
  margin: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
}
.clear-search::after,
.search-result::after {
  display: none;
}
.clear-search:focus-visible,
.search-result:focus-visible {
  outline: 2px solid var(--ym-primary);
  outline-offset: 2px;
}
.search-result:hover {
  background: rgba(139, 94, 60, 0.07);
}
.result-type {
  width: 28px;
  height: 28px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  color: #fff;
  flex-shrink: 0;
}
.result-province {
  background: var(--ym-film);
}
.result-city {
  background: var(--ym-primary);
}
.result-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.result-label {
  font-size: 13px;
  font-weight: 700;
  color: var(--ym-text-main);
}
.result-desc {
  font-size: 11px;
  color: var(--ym-text-sub);
}
/* 双栏布局 */
.fm-split {
  display: grid;
  grid-template-columns: 1.55fr 1fr;
  gap: 20px;
  flex: 1;
  min-height: 560px;
}

.mapwrap {
  position: relative;
  border-radius: 18px;
  overflow: hidden;
  border: 1px solid var(--ym-border-faint);
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.04), 0 8px 24px -8px rgba(55, 42, 28, 0.1);
  background: radial-gradient(80% 60% at 50% 40%, #f1ead9 0%, #e7dcc6 60%, #ddcfb4 100%);
}
.map-el {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 1;
  overflow: hidden;
  contain: layout paint;
}
.contour {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0.5;
}
.map-unavailable-note {
  position: absolute;
  left: 14px;
  top: 14px;
  font-size: 11px;
  color: var(--ym-text-sub);
  background: rgba(255, 253, 248, 0.88);
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--ym-border-faint);
  z-index: 3;
}
.data-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-bottom: 14px;
  padding: 12px 16px;
  border-radius: 12px;
  background: rgba(255, 253, 248, 0.72);
  color: var(--ym-text-sub);
  font-size: 12px;
}
.error-state,
.error-tip,
.contact-error {
  color: var(--ym-film);
}
.state-action {
  color: var(--ym-primary);
  font-weight: 700;
  cursor: pointer;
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
.pin {
  position: absolute;
  transform: translate(-50%, -100%);
  cursor: pointer;
  transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
  z-index: 2;
}
.pin:hover {
  transform: translate(-50%, -104%);
}
.pin .dot {
  width: 16px;
  height: 16px;
  border-radius: 50% 50% 50% 2px;
  background: var(--ym-film);
  transform: rotate(-45deg);
  box-shadow: 0 4px 10px rgba(196, 111, 63, 0.3);
  border: 2px solid #fff;
}
.pin.province .dot {
  width: 20px;
  height: 20px;
  background: var(--ym-campus-blue);
  box-shadow: 0 5px 14px rgba(59, 121, 160, 0.32);
}
.pin.city .dot {
  width: 18px;
  height: 18px;
  border-radius: 6px 6px 6px 1px;
  background: var(--ym-film);
}
.pin .bub {
  position: absolute;
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  background: #fff;
  border: 1px solid var(--ym-border-light);
  border-radius: 999px;
  padding: 3px 10px;
  font-size: 11px;
  font-weight: 700;
  color: var(--ym-text-main);
  white-space: nowrap;
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.04), 0 8px 24px -8px rgba(55, 42, 28, 0.1);
}
.pin.province .bub {
  border-color: rgba(59, 121, 160, 0.28);
  color: var(--ym-campus-blue);
}
.pin.city .bub {
  border-color: rgba(196, 111, 63, 0.28);
  color: var(--ym-primary);
}
.pin.sel .dot {
  width: 20px;
  height: 20px;
  background: var(--ym-primary);
}
.pin.sel .bub {
  background: var(--ym-primary);
  color: #fff;
  border-color: var(--ym-primary);
  transform: translateX(-50%) scale(1.08);
}
.map-legend {
  position: absolute;
  right: 14px;
  bottom: 14px;
  background: rgba(255, 253, 248, 0.94);
  border: 1px solid var(--ym-border-faint);
  border-radius: 11px;
  padding: 10px 13px;
  font-size: 11px;
  color: var(--ym-text-sub);
  z-index: 3;
}
.map-legend .lg {
  display: flex;
  align-items: center;
  gap: 6px;
}
.map-legend .lg .d {
  width: 8px;
  height: 8px;
  border-radius: 50% 50% 50% 1px;
  transform: rotate(-45deg);
}
.map-legend .lg .d.district {
  width: 14px;
  height: 9px;
  border-radius: 3px;
  background: rgba(196, 111, 63, 0.22);
  border: 1.5px solid rgba(139, 94, 60, 0.55);
  transform: none;
}
.map-ctrl {
  position: absolute;
  right: 14px;
  top: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  z-index: 3;
}
.ctrl-btn {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: rgba(255, 253, 248, 0.94);
  border: 1px solid var(--ym-border-faint);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ym-text-main);
  transition: 0.2s;
}
.ctrl-btn:hover {
  color: var(--ym-primary);
  border-color: var(--ym-primary);
  transform: scale(1.05);
}

/* 成员抽屉 */
.card {
  background: var(--ym-paper);
  border: 1px solid var(--ym-border-faint);
  border-radius: 18px;
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.04), 0 8px 24px -8px rgba(55, 42, 28, 0.1);
}
.members-drawer {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-height: 0;
}
.drawer-head {
  padding: 20px 22px;
  border-bottom: 1px solid var(--ym-border-faint);
}
.drawer-head .dt {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.dt-b {
  font-family: var(--display);
  font-size: 19px;
  font-weight: 600;
  color: var(--ym-text-main);
}
.dt-link {
  font-size: 11px;
  color: var(--ym-primary);
  background: rgba(139, 94, 60, 0.1);
  padding: 6px 13px;
  border-radius: 999px;
  font-weight: 600;
  cursor: pointer;
}
.dt-link-muted {
  color: var(--ym-text-light);
  background: rgba(139, 94, 60, 0.06);
  cursor: default;
}
.drawer-head .dm {
  font-size: 11.5px;
  color: var(--ym-text-sub);
  margin-top: 6px;
}
.dm-em {
  color: var(--ym-film);
  font-weight: 700;
}
.drawer-list-wrap {
  flex: 1;
  overflow: hidden;
  position: relative;
  min-height: 0;
}
.drawer-list {
  position: absolute;
  inset: 0;
  padding: 14px 16px;
  box-sizing: border-box;
}
/* 确保 uni-app H5 中 scroll-view 内部滚动层也有显式高度 */
.drawer-list :deep(.uni-scroll-view),
.drawer-list :deep(.uni-scroll-view-view) {
  height: 100% !important;
}
.member-selection-status {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.loading-tip {
  text-align: center;
  font-size: 12px;
  color: var(--ym-text-light);
  padding: 24px 0;
}
.member {
  padding: 16px;
  margin-bottom: 12px;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}
.member.selected {
  border-color: rgba(139, 94, 60, 0.5);
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.04), 0 10px 24px -10px rgba(139, 94, 60, 0.28);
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
.stamp-open {
  color: var(--ym-film);
}
.stamp-limited {
  color: var(--ym-campus-blue);
}
.stamp-passing {
  color: var(--ym-text-sub);
}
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

@media (max-width: 1100px) {
  .fm-split {
    grid-template-columns: 1fr;
    height: auto;
    flex: none;
  }
  .mapwrap {
    height: 360px;
  }
  .members-drawer {
    max-height: 500px;
  }
  .drawer-list-wrap {
    max-height: 400px;
  }
  .drawer-list {
    max-height: 400px;
  }
  .screen {
    padding: 20px 16px 40px;
  }
  .title-row {
    align-items: flex-start;
    flex-direction: column;
    gap: 12px;
  }
  .title-status-filter {
    width: 100%;
    border-radius: 16px;
  }
  .map-control-bar {
    grid-template-columns: 1fr;
    gap: 9px;
  }
  .filter-cluster {
    align-items: flex-start;
  }
  .filter-options {
    min-width: 0;
  }
  .status-options {
    padding-bottom: 1px;
  }
  .tag-cluster {
    align-items: center;
  }
  .tag-window {
    width: 100%;
  }
  .region-toolbar {
    grid-template-columns: 1fr;
  }
  .city-scroll {
    grid-column: 1;
  }
}

/* 高德地图自定义城市标记样式 */
:deep(.amap-city-pin) {
  display: flex;
  flex-direction: column;
  align-items: center;
  cursor: pointer;
}
:deep(.amap-city-bub) {
  background: #fff;
  border: 1px solid var(--ym-border-faint, #ebe2d7);
  border-radius: 999px;
  padding: 3px 10px;
  font-size: 11px;
  font-weight: 700;
  color: #2f2a25;
  white-space: nowrap;
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.04), 0 8px 24px -8px rgba(55, 42, 28, 0.1);
  margin-bottom: 2px;
}
:deep(.amap-city-dot) {
  width: 16px;
  height: 16px;
  border-radius: 50% 50% 50% 2px;
  background: #b6aaa0;
  transform: rotate(-45deg);
  box-shadow: 0 4px 10px rgba(55, 42, 28, 0.2);
  border: 2px solid #fff;
}
:deep(.amap-city-dot.open) {
  background: var(--ym-film, #c46f3f);
  box-shadow: 0 4px 10px rgba(196, 111, 63, 0.3);
}
:deep(.amap-city-pin--province .amap-city-bub) {
  border-color: rgba(196, 111, 63, 0.28);
  color: var(--ym-primary, #8b5e3c);
  background: rgba(255, 253, 248, 0.94);
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.06), 0 12px 28px -10px rgba(139, 94, 60, 0.28);
}
:deep(.amap-city-pin--province .amap-city-dot) {
  width: 18px;
  height: 18px;
  border-radius: 6px 6px 6px 1px;
  background: var(--ym-film, #c46f3f);
}
:deep(.amap-city-pin--city .amap-city-bub) {
  border-color: rgba(59, 121, 160, 0.28);
  color: var(--ym-campus-blue, #3b79a0);
  background: rgba(255, 253, 248, 0.96);
}
:deep(.amap-city-pin--city .amap-city-dot) {
  width: 20px;
  height: 20px;
  background: var(--ym-campus-blue, #3b79a0);
  box-shadow: 0 5px 14px rgba(59, 121, 160, 0.32);
}
:deep(.amap-city-pin:hover .amap-city-bub) {
  background: var(--ym-primary, #8b5e3c);
  color: #fff;
  border-color: var(--ym-primary, #8b5e3c);
}
:deep(.amap-city-pin--selected) {
  transform: translateY(-4px) scale(1.06);
  filter: drop-shadow(0 10px 14px rgba(139, 94, 60, 0.24));
}
:deep(.amap-city-pin--selected .amap-city-bub) {
  background: var(--ym-primary, #8b5e3c);
  color: #fff;
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  border-color: var(--ym-primary, #8b5e3c);
  box-shadow: 0 8px 18px -8px rgba(139, 94, 60, 0.55);
}
:deep(.amap-city-pin--selected .amap-city-dot) {
  width: 22px;
  height: 22px;
  background: var(--ym-primary, #8b5e3c);
  border-width: 3px;
  box-shadow: 0 0 0 5px rgba(139, 94, 60, 0.18), 0 8px 18px rgba(139, 94, 60, 0.24);
}
:deep(.amap-maps) {
  border-radius: 18px;
}
:deep(.amap-native-container),
:deep(.amap-container),
:deep(.amap-maps),
:deep(.amap-layers),
:deep(.amap-layer),
:deep(.amap-layer img) {
  overflow: hidden !important;
  contain: layout paint;
}
:deep(.amap-layer-tile),
:deep(.amap-layer-overlay) {
  inset: 0 !important;
  width: 100% !important;
  height: 100% !important;
  overflow: hidden !important;
}
</style>
