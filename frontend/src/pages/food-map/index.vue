<template>
  <view class="page">
    <YmTopnav active="foodmap" />

    <view class="screen">
      <view class="page-head">
        <view class="ph-left">
          <view class="breadcrumb">
            <view class="crumb">
              <svg class="ci" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l9-8 9 8M5 10v10h14V10"/></svg>
              <text>蹭饭地图</text>
            </view>
          </view>
          <text class="h1">蹭饭地图</text>
        </view>
        <view class="ph-right">
          <view class="fm-toolbar">
            <view class="grp">
              <text class="gl">状态</text>
              <view
                v-for="s in statusOptions"
                :key="s.value"
                class="chip"
                :class="{ active: fm.statusFilter.value === s.value }"
                @tap="fm.setStatusFilter(s.value)"
              >
                <view v-if="s.value" class="chip-dot" :style="{ background: s.dot }" />
                <text>{{ s.label }}</text>
              </view>
            </view>
            <view class="grp">
              <text class="gl">标签</text>
              <view
                v-for="t in tagOptions"
                :key="t.value"
                class="chip"
                :class="{ active: fm.tagFilter.value === t.value }"
                @tap="fm.setTagFilter(t.value)"
              >
                <text>{{ t.label }}</text>
              </view>
            </view>
          </view>
        </view>
      </view>

      <view class="region-toolbar">
        <view class="region-head">
          <text class="gl">区域</text>
          <text class="region-summary">{{ scopeSummary }}</text>
        </view>
        <scroll-view scroll-x class="region-scroll">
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
        <scroll-view v-if="provinceFilter && hasProvinceNextLevel" scroll-x class="region-scroll city-scroll">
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
        <view v-if="regionLeafHint" class="region-leaf-hint">
          <svg class="leaf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/><path d="M12 8v8"/></svg>
          <text>{{ regionLeafHint }}</text>
        </view>
      </view>

      <view class="fm-split">
        <!-- 地图 -->
        <view class="mapwrap">
          <view v-if="!mapOk" class="map-fallback-note">高德地图加载失败 · 请检查地图配置或网络</view>
          <view class="map-el" id="foodMapContainer" ref="mapContainerRef"></view>
          <!-- 示意 pin 层（amap 不可用时显示） -->
          <template v-if="!mapOk">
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
              v-for="c in fallbackCities"
              :key="c.cityCode"
              class="pin"
              :class="{ sel: selectedCityName === c.cityName }"
              :style="{ left: c.left + '%', top: c.top + '%' }"
              @tap="onFallbackCityTap(c)"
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
              <text class="dt-b">{{ selectedCityName || '选择城市' }}</text>
              <text class="dt-link" @tap="goCityMembers">查看全部 {{ membersTotal }} 位 ›</text>
            </view>
            <view class="dm">
              <text>{{ membersTotal }} 位同学 · </text>
              <text class="dm-em">{{ openCount }}</text>
              <text> 位愿意约饭</text>
            </view>
            <scroll-view scroll-x class="drawer-filters">
              <view class="chip active"><text>全部</text></view>
              <view class="chip" @tap="fm.setStatusFilter('OPEN_TO_MEET')"><text>欢迎约饭</text></view>
              <view class="chip" @tap="fm.setStatusFilter('LIMITED_AVAILABILITY')"><text>建议提前联系</text></view>
            </scroll-view>
          </view>
          <view class="drawer-list-wrap">
            <scroll-view scroll-y class="drawer-list" @scrolltolower="fm.loadMoreMembers()">
              <view v-if="fm.membersLoading.value && displayMembers.length === 0" class="loading-tip">加载中...</view>
              <view v-else-if="displayMembers.length === 0" class="loading-tip">暂无愿意约饭的同学</view>
              <view v-for="m in displayMembers" :key="m.userId" class="card member">
                <view class="member-top">
                  <view class="avatar av" :style="{ background: memberColor(m) }">{{ memberInitial(m) }}</view>
                  <view class="mi">
                    <text class="mi-b">{{ memberName(m) }}</text>
                    <text class="mi-ct">{{ selectedCityName }}</text>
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
            </scroll-view>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import YmTopnav from '@/components/ym-topnav/ym-topnav.vue'
import { useFoodMap } from '@/modules/food-map/use-food-map'
import {
  AVAILABILITY_STATUS_CONFIG,
  FOOD_TAG_CONFIG,
  getCityColor,
} from '@/modules/food-map/config'
import { getCityAdcode, getProvinceAdcode } from '@/modules/food-map/adcodes'
import { getCityDrillState, getProvinceDrillState } from '@/modules/food-map/region-drill'
import { createAmapRenderer } from '@/platform/map'
import type { MapRenderer, MapCityMarker, MapScope } from '@/platform/map'
import { userApi } from '@/api'
import { isStale } from '@/utils'
import type { FoodMapMember, AvailabilityStatus, CityAggregation } from '@/types'

const fm = useFoodMap()

const mapContainerRef = ref<any>(null)
let renderer: MapRenderer | null = null
const mapOk = ref(true)

const revealed = ref<Record<string, boolean>>({})
const selectedCityName = ref('上海')
const provinceFilter = ref('')
const cityFilter = ref('')

const statusOptions = [
  { value: '' as AvailabilityStatus | '', label: '全部', dot: 'var(--ym-text-sub)' },
  { value: 'OPEN_TO_MEET' as AvailabilityStatus, label: '欢迎约饭', dot: 'var(--ym-film)' },
  { value: 'LIMITED_AVAILABILITY' as AvailabilityStatus, label: '建议提前联系', dot: 'var(--ym-campus-blue)' },
]
const tagOptions = [
  { value: '' as any, label: '不限' },
  { value: 'COFFEE' as any, label: '咖啡' },
  { value: 'HOT_POT' as any, label: '火锅' },
]

const displayMembers = computed(() => fm.members.value)
const membersTotal = computed(() =>
  fm.selectedCity.value
    ? fm.memberTotal.value || displayMembers.value.length
    : displayMembers.value.length,
)
const openCount = computed(() =>
  displayMembers.value.filter((m) => m.availabilityStatus === 'OPEN_TO_MEET').length,
)
const provinceOptions = computed(() => {
  const grouped = new Map<string, { name: string; count: number; adcode?: string }>()
  for (const city of fm.cities.value) {
    const current = grouped.get(city.provinceName) || {
      name: city.provinceName,
      count: 0,
      adcode: city.provinceAdcode || getProvinceAdcode(city.provinceName),
    }
    current.count += city.visibleMemberCount
    current.adcode = current.adcode || city.provinceAdcode || getProvinceAdcode(city.provinceName)
    grouped.set(city.provinceName, current)
  }
  return Array.from(grouped.values()).sort((a, b) => b.count - a.count)
})
const provinceCities = computed(() => {
  if (!provinceFilter.value) return fm.cities.value
  return fm.cities.value.filter((c) => c.provinceName === provinceFilter.value)
})
const cityOptions = computed(() =>
  provinceFilter.value
    ? getProvinceDrillState(provinceFilter.value, fm.cities.value).nextCities
    : provinceCities.value
      .slice()
      .sort((a, b) => b.visibleMemberCount - a.visibleMemberCount),
)
const provinceDrillState = computed(() =>
  provinceFilter.value ? getProvinceDrillState(provinceFilter.value, fm.cities.value) : null,
)
const hasProvinceNextLevel = computed(() => Boolean(provinceDrillState.value?.hasNextLevel))
const filteredCities = computed(() => {
  const base = provinceCities.value
  if (!cityFilter.value) return base
  return base.filter((c) => c.cityCode === cityFilter.value)
})
const regionLeafHint = computed(() => {
  if (cityFilter.value) {
    const cityName = filteredCities.value[0]?.cityName || selectedCityName.value || '当前城市'
    return getCityDrillState(cityName).hint
  }
  if (provinceFilter.value && provinceDrillState.value && !provinceDrillState.value.hasNextLevel) {
    return provinceDrillState.value.hint
  }
  return ''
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
const fallbackCities = computed(() =>
  filteredCities.value.map((c) => ({
    cityCode: c.cityCode,
    cityName: c.cityName,
    count: c.visibleMemberCount,
    ...fallbackPosition(c.longitude, c.latitude),
  })),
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
function memberTags(m: FoodMapMember) {
  return (m.foodTags || []).map((t) => FOOD_TAG_CONFIG[t]?.label || t)
}
function contactLabel(c: any) {
  return c.contactType === 'WECHAT' ? '微信' : '联系邮箱'
}
function hasVisibleContact(m: FoodMapMember) {
  return (m.contacts || []).some((c) => c.visibleToActiveUsers)
}
function contactDisplay(m: FoodMapMember) {
  const c = (m.contacts || [])[0]
  if (!c) return '对方未公开'
  if (!c.visibleToActiveUsers) return '对方未公开'
  if (revealed.value[m.userId]) return c.maskedValue?.replace(/\*/g, '') || '已查看'
  return c.maskedValue || '点击查看'
}

async function revealContact(m: FoodMapMember) {
  const c = (m.contacts || [])[0]
  if (!c) return
  try {
    await userApi.revealContact(m.userId, c.contactType)
    revealed.value[m.userId] = true
  } catch {
    // mock 模式直接显示
    revealed.value[m.userId] = true
  }
}

async function ensureMapContainer(): Promise<HTMLElement | null> {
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
    const wrapper = document.querySelector(wrapperSelector)
    if (wrapper) {
      const el = document.createElement('div')
      el.id = containerId
      el.className = 'map-el'
      wrapper.appendChild(el)
      return el
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return null
}

function onFallbackCityTap(c: { cityCode: string; cityName: string; count: number }) {
  const city = fm.cities.value.find((x) => x.cityCode === c.cityCode)
  if (city) selectCity(city)
}

function fallbackPosition(longitude: number, latitude: number) {
  const left = ((longitude - 73) / (135 - 73)) * 100
  const top = ((54 - latitude) / (54 - 18)) * 100
  return {
    left: Math.min(92, Math.max(8, Math.round(left))),
    top: Math.min(88, Math.max(12, Math.round(top))),
  }
}

function goCityMembers() {
  const code = fm.selectedCity.value?.cityCode || 'shanghai'
  const name = encodeURIComponent(selectedCityName.value)
  uni.navigateTo({ url: `/pages/food-map/city?cityCode=${code}&cityName=${name}` })
}

function mapZoom(delta: number) {
  renderer?.zoom(delta)
}
async function resetMapState() {
  provinceFilter.value = ''
  cityFilter.value = ''
  fm.statusFilter.value = ''
  fm.tagFilter.value = ''
  await fm.loadCities()
  await nextTick()
  const firstCity = fm.cities.value[0]
  if (firstCity) {
    selectCity(firstCity, false)
  }
  renderMarkers()
  renderer?.resetView()
}

function showNoNextLevelHint(message: string) {
  uni.showToast({ title: message, icon: 'none' })
}

function provinceHasNextLevel(provinceName: string) {
  return getProvinceDrillState(provinceName, fm.cities.value).hasNextLevel
}

function renderMarkers() {
  if (!renderer) return
  const cities = filteredCities.value
  const markers: MapCityMarker[] = cities.map((c: CityAggregation) => ({
    cityCode: c.cityCode,
    cityName: c.cityName,
    provinceName: c.provinceName,
    provinceAdcode: c.provinceAdcode || getProvinceAdcode(c.provinceName),
    cityAdcode: c.cityAdcode || getCityAdcode(c.cityCode),
    longitude: c.longitude,
    latitude: c.latitude,
    visibleMemberCount: c.visibleMemberCount,
    openToMeetCount: c.openToMeetCount,
  }))
  renderer.setSelectedCity(fm.selectedCity.value?.cityCode || null)
  renderer.setScope(mapScope.value)
  renderer.setMarkers(markers)
}

function selectCity(city: CityAggregation, resetView = true) {
  selectedCityName.value = city.cityName
  fm.selectCity(city)
  if (cityFilter.value && cityFilter.value !== city.cityCode) {
    cityFilter.value = city.cityCode
  }
  nextTick(() => {
    renderMarkers()
    if (resetView) renderer?.resetView()
  })
}

function selectProvince(provinceName: string) {
  provinceFilter.value = provinceName
  cityFilter.value = ''
  const drillState = provinceName
    ? getProvinceDrillState(provinceName, fm.cities.value)
    : null
  const firstCity = filteredCities.value[0]
  if (firstCity) {
    if (drillState && !drillState.hasNextLevel) {
      cityFilter.value = firstCity.cityCode
      showNoNextLevelHint(drillState.hint)
    }
    selectCity(firstCity)
  } else {
    renderMarkers()
    renderer?.resetView()
  }
}

function selectRegionCity(cityCode: string) {
  cityFilter.value = cityCode
  const firstCity = filteredCities.value[0]
  if (firstCity) {
    if (cityCode) {
      showNoNextLevelHint(getCityDrillState(firstCity.cityName).hint)
    }
    selectCity(firstCity)
  } else {
    renderMarkers()
    renderer?.resetView()
  }
}

watch(filteredCities, () => {
  const selected = fm.selectedCity.value
  if (selected && !filteredCities.value.some((c) => c.cityCode === selected.cityCode)) {
    const firstCity = filteredCities.value[0]
    if (firstCity) selectCity(firstCity, false)
  }
  renderMarkers()
})
watch(() => fm.selectedCity.value, (c) => {
  if (c) {
    selectedCityName.value = c.cityName
    renderer?.setSelectedCity(c.cityCode)
    renderMarkers()
  }
})

onMounted(async () => {
  await fm.loadCities()
  await fm.loadOptions()
  await nextTick() // 确保 Vue 渲染周期完成
  // uni-app H5 的 DOM 挂载可能滞后于 nextTick，再延迟一帧确保元素已进入 document
  await new Promise((resolve) => setTimeout(resolve, 0))

  // 尝试初始化高德地图
  const el = await ensureMapContainer()
  if (el) {
    try {
      const { renderer: r, result } = await createAmapRenderer(el)
      if (r && result === 'ok') {
        renderer = r
        r.onCitySelect((e) => {
          const city = fm.cities.value.find((c) => c.cityCode === e.cityCode)
          if (city) selectCity(city)
        })
        renderMarkers()
        mapOk.value = true
      } else {
        mapOk.value = false
      }
    } catch {
      mapOk.value = false
    }
  } else {
    mapOk.value = false
  }

  // 默认选中第一个城市
  if (fm.cities.value.length > 0 && !fm.selectedCity.value) {
    selectCity(fm.cities.value[0], false)
  } else if (fm.cities.value.length === 0) {
    // mock 模式
    selectedCityName.value = '上海'
  }
})

onUnmounted(() => {
  renderer?.destroy()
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
}
.h1 {
  font-family: var(--display);
  font-size: 30px;
  font-weight: 700;
  color: var(--ym-text-main);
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
.fm-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.grp {
  display: flex;
  gap: 8px;
  align-items: center;
}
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
.region-toolbar {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 10px 12px;
  align-items: center;
  margin: -8px 0 18px;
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
.region-leaf-hint {
  grid-column: 2;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: fit-content;
  max-width: 100%;
  padding: 6px 10px;
  border-radius: 999px;
  border: 1px dashed rgba(139, 94, 60, 0.18);
  background: rgba(255, 253, 248, 0.58);
  color: var(--ym-text-sub);
  font-size: 11px;
  font-weight: 600;
}
.leaf-icon {
  width: 12px;
  height: 12px;
  color: var(--ym-film);
  flex: 0 0 auto;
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
}
.contour {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0.5;
}
.map-fallback-note {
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
.drawer-head .dm {
  font-size: 11.5px;
  color: var(--ym-text-sub);
  margin-top: 6px;
}
.dm-em {
  color: var(--ym-film);
  font-weight: 700;
}
.drawer-filters {
  display: flex;
  gap: 7px;
  margin-top: 13px;
  white-space: nowrap;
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
.loading-tip {
  text-align: center;
  font-size: 12px;
  color: var(--ym-text-light);
  padding: 24px 0;
}
.member {
  padding: 16px;
  margin-bottom: 12px;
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
  .region-toolbar {
    grid-template-columns: 1fr;
  }
  .city-scroll {
    grid-column: 1;
  }
  .region-leaf-hint {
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
:deep(.amap-city-label-sel) {
  background: var(--ym-primary, #8b5e3c);
  color: #fff;
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}
:deep(.amap-maps) {
  border-radius: 18px;
}
</style>
