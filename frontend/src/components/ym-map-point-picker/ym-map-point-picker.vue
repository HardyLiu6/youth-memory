<template>
  <section class="ym-map-point-picker" aria-label="手动地图选点">
    <div class="map-stage">
      <div
        ref="mapContainer"
        class="map-native-container"
        data-testid="map-native-container"
        :inert="disabled || undefined"
        :aria-disabled="disabled ? 'true' : undefined"
      />
      <div
        v-if="disabled"
        class="map-disabled-overlay"
        data-testid="map-disabled-overlay"
        aria-hidden="true"
      >
        <span>地图选点已停用</span>
      </div>
      <div class="map-crosshair" data-testid="map-crosshair" aria-hidden="true">
        <span />
      </div>
    </div>

    <div class="picker-controls" aria-label="微调地图中心">
      <button
        v-for="control in nudgeControls"
        :key="control.direction"
        type="button"
        tabindex="0"
        class="nudge-button"
        :aria-label="control.label"
        :disabled="disabled"
        @click="nudge(control.direction)"
      >
        {{ control.symbol }}
      </button>
    </div>

    <div class="picker-actions">
      <button
        type="button"
        tabindex="0"
        class="picker-button picker-button-secondary"
        aria-label="使用地图中心点"
        :disabled="disabled"
        @click="useMapCenter"
      >
        使用地图中心点
      </button>
      <button
        type="button"
        tabindex="0"
        class="picker-button picker-button-primary"
        aria-label="确认选点"
        :disabled="disabled || loading || !candidate"
        @click="confirmPoint"
      >
        确认选点
      </button>
    </div>

    <p v-if="candidate" class="candidate-summary">
      已选：{{ candidate.address.province }} · {{ candidate.address.city }} · {{ candidate.address.district }}
      <span>待确认 · 确认后才会写入资料</span>
    </p>
    <p v-else class="candidate-summary candidate-summary-empty">请使用地图中心点生成候选位置</p>
    <p class="picker-status" role="status" aria-live="polite">{{ statusMessage }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { AddressCascadeValue } from '@/components/ym-address-cascade/address-data'
import { AmapPointPicker } from '@/platform/map/amap-point-picker'
import type {
  MapPointCandidate,
  MapPointNudgeDirection,
} from '@/platform/map/point-picker-types'

const props = withDefaults(defineProps<{
  center: [number, number]
  expectedAddress: Pick<AddressCascadeValue, 'cityCode' | 'districtCode'>
  disabled?: boolean
}>(), {
  disabled: false,
})

const emit = defineEmits<{
  (event: 'confirm', value: MapPointCandidate): void
}>()

const mapContainer = ref<HTMLDivElement | null>(null)
const candidate = ref<MapPointCandidate | null>(null)
const loading = ref(false)
const errorMessage = ref('')
const initialized = ref(false)

let picker: AmapPointPicker | null = null
let lifecycleGeneration = 0
let requestGeneration = 0
let isUnmounted = false

const nudgeControls: Array<{
  direction: MapPointNudgeDirection
  label: string
  symbol: string
}> = [
  { direction: 'up', label: '上移地图中心', symbol: '↑' },
  { direction: 'down', label: '下移地图中心', symbol: '↓' },
  { direction: 'left', label: '左移地图中心', symbol: '←' },
  { direction: 'right', label: '右移地图中心', symbol: '→' },
]

const statusMessage = computed(() => {
  if (loading.value) return '正在校验地图中心点…'
  if (errorMessage.value) return errorMessage.value
  if (initialized.value) return ''
  return '地图正在准备中…'
})

onMounted(() => {
  void initializePicker()
})

onBeforeUnmount(() => {
  isUnmounted = true
  lifecycleGeneration += 1
  requestGeneration += 1
  picker?.destroy()
  picker = null
})

watch(
  () => [props.expectedAddress.cityCode, props.expectedAddress.districtCode] as const,
  () => {
    invalidateCandidate()
    picker?.setExpectedAddress(props.expectedAddress)
  },
)

watch(
  () => [props.center[0], props.center[1]] as const,
  () => {
    invalidateCandidate()
    void initializePicker()
  },
)

watch(
  () => props.disabled,
  (disabled) => {
    picker?.setInteractionEnabled(!disabled)
    if (disabled) invalidateRequest()
  },
)

function invalidateCandidate() {
  invalidateRequest()
  candidate.value = null
}

function invalidateRequest() {
  requestGeneration += 1
  loading.value = false
  errorMessage.value = ''
}

async function initializePicker() {
  const generation = ++lifecycleGeneration
  requestGeneration += 1
  candidate.value = null
  loading.value = false
  errorMessage.value = ''
  initialized.value = false
  picker?.destroy()
  picker = null

  const container = mapContainer.value
  if (!container) return

  const nextPicker = new AmapPointPicker()
  nextPicker.setInteractionEnabled(!props.disabled)
  nextPicker.setExpectedAddress(props.expectedAddress)
  nextPicker.onCenterChange(() => {
    if (isUnmounted || generation !== lifecycleGeneration || picker !== nextPicker) return
    invalidateCandidate()
  })
  try {
    await nextPicker.init(container, [...props.center] as [number, number])
    if (isUnmounted || generation !== lifecycleGeneration) {
      nextPicker.destroy()
      return
    }
    nextPicker.setExpectedAddress(props.expectedAddress)
    nextPicker.setInteractionEnabled(!props.disabled)
    picker = nextPicker
    initialized.value = true
  } catch (error) {
    nextPicker.destroy()
    if (isUnmounted || generation !== lifecycleGeneration) return
    errorMessage.value = toErrorMessage(error, '地图暂时无法加载，请稍后重试')
  }
}

function nudge(direction: MapPointNudgeDirection) {
  if (props.disabled || !picker) return
  try {
    picker.nudge(direction)
  } catch (error) {
    errorMessage.value = toErrorMessage(error, '地图中心暂时无法微调')
  }
}

async function useMapCenter() {
  if (props.disabled || !picker) return
  await requestCandidate(false)
}

async function confirmPoint() {
  if (props.disabled || loading.value || !candidate.value || !picker) return
  await requestCandidate(true)
}

async function requestCandidate(shouldEmit: boolean) {
  const currentPicker = picker
  if (!currentPicker) return
  const generation = ++requestGeneration
  loading.value = true
  errorMessage.value = ''
  try {
    const nextCandidate = toControlledCandidate(await currentPicker.confirmCenter())
    if (!isCurrentRequest(generation, currentPicker)) return
    candidate.value = nextCandidate
    if (shouldEmit) emit('confirm', nextCandidate)
  } catch (error) {
    if (!isCurrentRequest(generation, currentPicker)) return
    errorMessage.value = toErrorMessage(error, '地图中心校验失败，请重新尝试')
  } finally {
    if (isCurrentRequest(generation, currentPicker)) loading.value = false
  }
}

function isCurrentRequest(generation: number, currentPicker: AmapPointPicker): boolean {
  return !isUnmounted && generation === requestGeneration && picker === currentPicker
}

function toErrorMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message.trim() : ''
  if (message === '选点不在所选城市或区县内') return '选点不在所选城市或区县内'
  if (message === '请先选择所在城市和区县') return '请先选择所在城市和区县'
  if (message.includes('过期')) return '地图位置已变化，请重新确认'
  if (/超时|timeout/iu.test(message)) return '地图服务响应超时，请重新尝试'
  if (message.includes('逆地理')) return '位置解析失败，请重新尝试'
  if (message.includes('中心')) return '地图中心校验失败，请重新尝试'
  if (/SDK|初始化|尚未初始化|地图容器|地图服务|地图加载/u.test(message)) {
    return '地图暂时无法加载，请稍后重试'
  }
  return fallback
}

function toControlledCandidate(value: MapPointCandidate): MapPointCandidate {
  return {
    longitude: value.longitude,
    latitude: value.latitude,
    address: {
      province: value.address.province,
      provinceCode: value.address.provinceCode,
      city: value.address.city,
      cityCode: value.address.cityCode,
      cityAdcode: value.address.cityAdcode,
      district: value.address.district,
      districtCode: value.address.districtCode,
    },
  }
}
</script>

<style lang="scss" scoped>
.ym-map-point-picker {
  display: grid;
  gap: 12px;
  color: var(--ym-text-main);
}

.map-stage {
  position: relative;
  min-height: 260px;
  overflow: hidden;
  border: 1px solid var(--ym-border-faint);
  border-radius: 14px;
  background: var(--ym-bg-soft);
}

.map-native-container {
  position: absolute;
  inset: 0;
}

.map-disabled-overlay {
  position: absolute;
  inset: 0;
  z-index: 20;
  pointer-events: auto;
  touch-action: none;
  display: grid;
  place-items: end center;
  padding: 16px;
  color: var(--ym-text-sub);
  font-size: 12px;
  background: rgba(255, 253, 248, 0.16);
  box-sizing: border-box;
}

.map-disabled-overlay span {
  padding: 5px 10px;
  border-radius: 999px;
  background: rgba(255, 253, 248, 0.88);
}

.map-crosshair {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 2;
  width: 28px;
  height: 28px;
  pointer-events: none;
  transform: translate(-50%, -50%);
}

.map-crosshair::before,
.map-crosshair::after,
.map-crosshair span::before,
.map-crosshair span::after {
  position: absolute;
  display: block;
  content: '';
  background: var(--ym-primary);
  box-shadow: 0 0 0 1px var(--ym-paper);
}

.map-crosshair::before,
.map-crosshair::after {
  top: 13px;
  width: 9px;
  height: 2px;
}

.map-crosshair::before { left: 0; }
.map-crosshair::after { right: 0; }

.map-crosshair span::before,
.map-crosshair span::after {
  left: 13px;
  width: 2px;
  height: 9px;
}

.map-crosshair span::before { top: 0; }
.map-crosshair span::after { bottom: 0; }

.picker-controls {
  display: grid;
  grid-template-columns: repeat(4, minmax(44px, 1fr));
  gap: 8px;
}

.nudge-button,
.picker-button {
  min-height: 44px;
  border: 1px solid var(--ym-border-faint);
  font: inherit;
  cursor: pointer;
}

.nudge-button {
  min-width: 44px;
  min-height: 44px;
  color: var(--ym-primary);
  font-size: 18px;
  border-radius: 10px;
  background: var(--ym-bg-soft);
}

.nudge-button:focus-visible,
.picker-button:focus-visible {
  outline: 3px solid var(--ym-focus-ring);
  outline-offset: 2px;
}

.nudge-button:disabled,
.picker-button:disabled {
  cursor: not-allowed;
  opacity: 0.56;
}

.picker-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.picker-button {
  padding: 0 12px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 700;
}

.picker-button-secondary {
  color: var(--ym-primary);
  background: var(--ym-bg-soft);
}

.picker-button-primary {
  color: #fff;
  border-color: var(--ym-primary);
  background: var(--ym-primary);
}

.candidate-summary,
.picker-status {
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
}

.candidate-summary {
  color: var(--ym-text-sub);
}

.candidate-summary span {
  display: block;
  color: var(--ym-text-light);
  font-family: var(--mono);
  font-size: 11px;
}

.candidate-summary-empty,
.picker-status {
  color: var(--ym-text-light);
}

@media (max-width: 420px) {
  .picker-actions {
    grid-template-columns: 1fr;
  }
}
</style>
