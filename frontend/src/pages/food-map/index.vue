<template>
  <view class="fm-page">
    <YmNavbar />

    <view class="fm-head">
      <view>
        <view class="fm-title">蹭饭地图</view>
        <view class="fm-subtitle">看看哪座城市有愿意联系的同学</view>
      </view>
      <view class="fm-view-toggle">
        <view
          :class="['fm-toggle-btn', { on: viewMode === 'map' }]"
          @tap="setViewMode('map')"
        >
          地图
        </view>
        <view
          :class="['fm-toggle-btn', { on: viewMode === 'list' }]"
          @tap="setViewMode('list')"
        >
          列表
        </view>
      </view>
    </view>

    <!-- 状态筛选 -->
    <scroll-view scroll-x class="fm-filters" :show-scrollbar="false">
      <view class="fm-filter-group">
        <view
          :class="['fm-chip', { active: !statusFilter }]"
          @tap="setStatusFilter('')"
        >
          <view class="fm-chip-dot" />
          全部
        </view>
        <view
          v-for="status in statusOptions"
          :key="status"
          :class="['fm-chip', { active: statusFilter === status }]"
          @tap="setStatusFilter(status)"
        >
          {{ getAvailabilityLabel(status) }}
        </view>
      </view>
    </scroll-view>

    <!-- 标签筛选 -->
    <scroll-view scroll-x class="fm-filters fm-filters-2" :show-scrollbar="false">
      <view class="fm-filter-group">
        <view
          :class="['fm-chip', { active: !tagFilter }]"
          @tap="setTagFilter('')"
        >
          不限标签
        </view>
        <view
          v-for="tag in tagOptions"
          :key="tag"
          :class="['fm-chip', { active: tagFilter === tag }]"
          @tap="setTagFilter(tag)"
        >
          {{ getTagLabel(tag) }}
        </view>
      </view>
    </scroll-view>

    <!-- 地图视图 -->
    <view v-if="viewMode === 'map'" class="fm-mapwrap">
      <!-- 地图 SDK 不可用时的示意图层（对齐原型：等高线 + 城市 pin） -->
      <view v-if="!mapAvailable" class="fm-map-schematic">
        <view class="fm-map-note">示意图 · 高德底图加载后替换</view>
        <image
          src="/static/logo.png"
          mode="aspectFit"
          class="fm-map-bg"
        />
        <!-- 城市标记 -->
        <view
          v-for="(city, idx) in schematicPins"
          :key="city.cityCode"
          :class="['fm-pin', { sel: selectedPinIdx === idx }]"
          :style="{ left: city.left + '%', top: city.top + '%' }"
          @tap="onPinTap(idx, city)"
        >
          <view class="fm-pin-bub">{{ city.cityName }} · {{ city.visibleMemberCount }}</view>
          <view class="fm-pin-dot" />
        </view>
        <view class="fm-map-legend">
          <view class="fm-legend-row">
            <view class="fm-legend-dot" style="background: var(--ym-film)" />
            <text>开放约饭</text>
          </view>
          <view class="fm-legend-row">
            <view class="fm-legend-dot fm-legend-selected" />
            <text>当前选中</text>
          </view>
        </view>
      </view>
      <view v-else id="foodMapContainer" class="fm-map-container">
        <view class="fm-map-placeholder">
          <image src="/static/logo.png" mode="aspectFit" class="fm-map-bg" />
          <view class="fm-map-loading">高德底图加载中…</view>
        </view>
        <!-- 城市标记会由地图渲染器绘制 -->
        <view class="fm-map-legend">
          <view class="fm-legend-row">
            <view class="fm-legend-dot" style="background: var(--ym-film)" />
            <text>开放约饭</text>
          </view>
          <view class="fm-legend-row">
            <view class="fm-legend-dot fm-legend-selected" />
            <text>当前选中</text>
          </view>
        </view>
      </view>
    </view>

    <!-- 列表视图 -->
    <view v-if="viewMode === 'list'" class="fm-list">
      <template v-if="citiesLoading">
        <view class="fm-loading-hint">加载中…</view>
      </template>
      <template v-else-if="citiesError">
        <view class="fm-error-hint">{{ citiesError }}</view>
      </template>
      <template v-else-if="cities.length === 0">
        <view class="fm-empty-hint">
          <view class="fm-empty-mark">·</view>
          <view class="fm-empty-text">
            这个筛选范围暂时还没有同学加入地图。你可以先完善自己的蹭饭资料。
          </view>
        </view>
      </template>
      <template v-else>
        <view
          v-for="city in cities"
          :key="city.cityCode"
          class="fm-city-card"
          @tap="goCityMembers(city)"
        >
          <view
            class="fm-city-icon"
            :style="{ background: getCityColor(city.cityName) }"
          >
            {{ getCityInitial(city.cityName) }}
          </view>
          <view class="fm-city-info">
            <text class="fm-city-name">{{ city.cityName }}</text>
            <view class="fm-city-meta">
              {{ city.visibleMemberCount }} 位同学 ·
              <text class="fm-city-highlight">{{ city.openToMeetCount }}</text> 可约饭 ·
              <text class="fm-city-highlight">{{ city.coffeeCount }}</text> 咖啡
            </view>
          </view>
          <view class="fm-city-arrow">›</view>
        </view>
      </template>
    </view>

    <!-- 底部入口：我的蹭饭资料 -->
    <view class="fm-bottom-entry" @tap="goMyProfile">
      <view class="fm-bottom-icon">
        <wd-icon name="location" size="18px" />
      </view>
      <text class="fm-bottom-text">我的蹭饭资料</text>
      <view class="fm-bottom-arrow">›</view>
    </view>

    <YmTabBar :active="0" />
  </view>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import YmNavbar from '@/components/ym-navbar/ym-navbar.vue'
import YmTabBar from '@/components/ym-tab-bar/ym-tab-bar.vue'
import { useFoodMap } from '@/modules/food-map/use-food-map'
import {
  AVAILABILITY_STATUS_CONFIG,
  FOOD_TAG_CONFIG,
  getCityInitial,
  getCityColor,
} from '@/modules/food-map/config'
import type { CityAggregation, AvailabilityStatus, FoodTag } from '@/types'
import { createAmapRenderer, type MapRenderer } from '@/platform/map'

const {
  cities,
  citiesLoading,
  citiesError,
  loadCities,
  viewMode,
  mapAvailable,
  setViewMode,
  setMapUnavailable,
  statusFilter,
  tagFilter,
  setStatusFilter,
  setTagFilter,
  selectCity,
} = useFoodMap()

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

const selectedPinIdx = ref(0)

// 示意图层的城市标记位置（按经纬度大致映射到示意区域）
const schematicPins = ref<Array<CityAggregation & { left: number; top: number }>>([])

let renderer: MapRenderer | null = null

onMounted(async () => {
  await loadCities()
  // 生成示意图层 pin 位置（按经纬度映射到示意区域）
  schematicPins.value = cities.value.map((c) => ({
    ...c,
    left: clamp(((c.longitude - 95) / 35) * 100, 8, 92),
    top: clamp(((45 - c.latitude) / 25) * 100, 12, 88),
  }))
  await initMap()
})

onUnmounted(() => {
  renderer?.destroy()
  renderer = null
})

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function onPinTap(idx: number, city: CityAggregation & { left: number; top: number }) {
  selectedPinIdx.value = idx
  selectCity(city)
  goCityMembers(city)
}

async function initMap() {
  const container = document.getElementById('foodMapContainer')
  if (!container) return

  const { renderer: r, result } = await createAmapRenderer(container)
  if (result === 'ok' && r) {
    renderer = r
    r.onCitySelect((event) => {
      const city = cities.value.find((c) => c.cityCode === event.cityCode)
      if (city) {
        selectCity(city)
        goCityMembers(city)
      }
    })
    updateMarkers()
  } else {
    setMapUnavailable()
  }
}

function updateMarkers() {
  if (!renderer) return
  renderer.setMarkers(
    cities.value.map((c) => ({
      cityCode: c.cityCode,
      cityName: c.cityName,
      longitude: c.longitude,
      latitude: c.latitude,
      visibleMemberCount: c.visibleMemberCount,
      openToMeetCount: c.openToMeetCount,
    })),
  )
}

function getAvailabilityLabel(status: AvailabilityStatus): string {
  return AVAILABILITY_STATUS_CONFIG[status]?.label || status
}

function getTagLabel(tag: FoodTag): string {
  return FOOD_TAG_CONFIG[tag]?.label || tag
}

function goCityMembers(city: CityAggregation) {
  selectCity(city)
  uni.navigateTo({
    url: `/pages/food-map/city?cityCode=${encodeURIComponent(city.cityCode)}&cityName=${encodeURIComponent(city.cityName)}`,
  })
}

function goMyProfile() {
  uni.navigateTo({ url: '/pages/food-map/profile' })
}
</script>

<style lang="scss" scoped>
.fm-page {
  min-height: 100vh;
  padding: 0 36rpx 320rpx;
}

.fm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16rpx 0 24rpx;
}

.fm-title {
  font-family: var(--display);
  font-size: 48rpx;
  font-weight: 700;
  color: var(--ym-text-main);
}

.fm-subtitle {
  margin-top: 6rpx;
  font-size: 22rpx;
  color: var(--ym-text-sub);
}

.fm-view-toggle {
  display: flex;
  padding: 6rpx;
  background: var(--ym-paper);
  border: 1rpx solid var(--ym-border-light);
  border-radius: 999rpx;
}

.fm-toggle-btn {
  padding: 14rpx 28rpx;
  font-size: 24rpx;
  font-weight: 600;
  color: var(--ym-text-sub);
  border-radius: 999rpx;
}

.fm-toggle-btn.on {
  background: var(--ym-primary);
  color: #fff;
}

.fm-filters {
  white-space: nowrap;
  margin-bottom: 16rpx;
}

.fm-filters-2 {
  margin-top: -8rpx;
}

.fm-filter-group {
  display: inline-flex;
  gap: 14rpx;
  padding: 4rpx 0;
}

.fm-chip {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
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

.fm-chip.active {
  background: var(--ym-primary);
  border-color: var(--ym-primary);
  color: #fff;
}

.fm-chip-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.8;
}

/* 地图 */
.fm-mapwrap {
  height: 600rpx;
  margin-top: 8rpx;
  border-radius: 32rpx;
  overflow: hidden;
  border: 1rpx solid var(--ym-border-light);
}

.fm-map-container {
  position: relative;
  width: 100%;
  height: 100%;
}

.fm-map-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  background: radial-gradient(80% 60% at 50% 40%, #f1ead9, #e7dcc6 60%, #ddcfb4 100%);
}

.fm-map-bg {
  width: 120rpx;
  height: 120rpx;
  opacity: 0.3;
}

.fm-map-loading {
  margin-top: 16rpx;
  font-size: 22rpx;
  color: var(--ym-text-sub);
}

.fm-map-fallback {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 20rpx;
  height: 100%;
  padding: 32rpx;
  text-align: center;
  background: var(--ym-bg);
}

/* 示意图层（地图不可用时，对齐原型等高线 + pin 标记） */
.fm-map-schematic {
  position: relative;
  width: 100%;
  height: 100%;
  background:
    radial-gradient(80% 60% at 50% 40%, #f1ead9 0%, #e7dcc6 60%, #ddcfb4 100%);
  overflow: hidden;
}

.fm-map-schematic::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-image:
    repeating-linear-gradient(
      0deg,
      transparent 0,
      transparent 38rpx,
      rgba(184, 154, 115, 0.18) 38rpx,
      rgba(184, 154, 115, 0.18) 39rpx
    ),
    repeating-linear-gradient(
      90deg,
      transparent 0,
      transparent 38rpx,
      rgba(156, 127, 90, 0.1) 38rpx,
      rgba(156, 127, 90, 0.1) 39rpx
    );
}

/* 城市标记 pin */
.fm-pin {
  position: absolute;
  transform: translate(-50%, -100%);
  z-index: 2;
}

.fm-pin-dot {
  width: 28rpx;
  height: 28rpx;
  border-radius: 50% 50% 50% 2rpx;
  background: var(--ym-film);
  transform: rotate(-45deg);
  box-shadow: var(--ym-shadow-pin);
  border: 4rpx solid #fff;
}

.fm-pin-bub {
  position: absolute;
  left: 50%;
  bottom: 40rpx;
  transform: translateX(-50%);
  padding: 4rpx 14rpx;
  font-size: 20rpx;
  font-weight: 700;
  color: var(--ym-text-main);
  white-space: nowrap;
  background: #fff;
  border: 1rpx solid var(--ym-border-light);
  border-radius: 999rpx;
  box-shadow: var(--ym-shadow-card);
}

.fm-pin.sel .fm-pin-dot {
  width: 36rpx;
  height: 36rpx;
  background: var(--ym-primary);
}

.fm-pin.sel .fm-pin-bub {
  background: var(--ym-primary);
  color: #fff;
  border-color: var(--ym-primary);
  transform: translateX(-50%) scale(1.08);
}

.fm-map-note {
  font-size: 26rpx;
  color: var(--ym-text-sub);
}

.fm-map-legend {
  position: absolute;
  right: 20rpx;
  bottom: 20rpx;
  padding: 14rpx 18rpx;
  background: rgba(255, 253, 248, 0.9);
  border: 1rpx solid var(--ym-border-light);
  border-radius: 20rpx;
  font-size: 20rpx;
  color: var(--ym-text-sub);
}

.fm-legend-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.fm-legend-row + .fm-legend-row {
  margin-top: 8rpx;
}

.fm-legend-dot {
  width: 16rpx;
  height: 16rpx;
  border-radius: 50% 50% 50% 2rpx;
  transform: rotate(-45deg);
}

.fm-legend-selected {
  background: var(--ym-primary);
}

/* 列表 */
.fm-list {
  margin-top: 8rpx;
}

.fm-city-card {
  display: flex;
  align-items: center;
  gap: 26rpx;
  padding: 28rpx;
  margin-bottom: 20rpx;
  background: linear-gradient(145deg, rgba(255, 253, 248, 0.98), rgba(250, 245, 237, 0.95));
  border: 1rpx solid var(--ym-border-light);
  border-radius: 24rpx;
  box-shadow: 0 12rpx 36rpx rgba(55, 42, 28, 0.08);
}

.fm-city-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 84rpx;
  height: 84rpx;
  border-radius: 22rpx;
  font-size: 30rpx;
  font-weight: 700;
  color: #fff;
  flex-shrink: 0;
}

.fm-city-info {
  flex: 1;
  min-width: 0;
}

.fm-city-name {
  font-size: 30rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.fm-city-meta {
  margin-top: 6rpx;
  font-size: 22rpx;
  color: var(--ym-text-sub);
}

.fm-city-highlight {
  color: var(--ym-film);
  font-weight: 700;
}

.fm-city-arrow {
  color: var(--ym-text-light);
  font-size: 32rpx;
}

/* 空状态 */
.fm-empty-hint {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20rpx;
  padding: 60rpx 40rpx;
  text-align: center;
}

.fm-empty-mark {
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

.fm-empty-text {
  font-size: 26rpx;
  line-height: 1.6;
  color: var(--ym-text-sub);
}

.fm-loading-hint,
.fm-error-hint {
  padding: 60rpx 0;
  text-align: center;
  font-size: 26rpx;
  color: var(--ym-text-sub);
}

/* 底部入口 */
.fm-bottom-entry {
  position: fixed;
  left: 36rpx;
  right: 36rpx;
  bottom: 200rpx;
  display: flex;
  align-items: center;
  gap: 20rpx;
  padding: 24rpx 28rpx;
  background: linear-gradient(135deg, rgba(139, 94, 60, 0.08), rgba(196, 111, 63, 0.04));
  border: 1rpx solid rgba(139, 94, 60, 0.15);
  border-radius: 24rpx;
  box-shadow: 0 8rpx 24rpx rgba(55, 42, 28, 0.06);
}

.fm-bottom-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 60rpx;
  height: 60rpx;
  color: var(--ym-primary);
  background: var(--ym-primary-light);
  border-radius: 16rpx;
}

.fm-bottom-text {
  flex: 1;
  font-size: 28rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.fm-bottom-arrow {
  color: var(--ym-primary);
  font-size: 32rpx;
}
</style>
