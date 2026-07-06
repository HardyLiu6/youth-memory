<template>
  <picker
    mode="multiSelector"
    :range="rangeColumns"
    :value="pickerValue"
    @columnchange="onColumnChange"
    @change="onChange"
  >
    <view class="ym-address-cascade">
      <view class="addr-ic">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
      </view>
      <view class="addr-main">
        <text class="addr-value">{{ displayValue }}</text>
        <text class="addr-meta">省 / 市 / 区县级联选择</text>
      </view>
      <view class="addr-action">切换</view>
    </view>
  </picker>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  ADDRESS_CASCADE_OPTIONS,
  DEFAULT_ADDRESS_VALUE,
  type AddressCascadeValue,
} from './address-data'

const props = withDefaults(
  defineProps<{
    modelValue?: AddressCascadeValue
  }>(),
  {
    modelValue: () => ({ ...DEFAULT_ADDRESS_VALUE }),
  },
)

const emit = defineEmits<{
  (event: 'update:modelValue', value: AddressCascadeValue): void
  (event: 'change', value: AddressCascadeValue): void
}>()

const pickerValue = ref([0, 0, 0])

const selectedProvince = computed(() => ADDRESS_CASCADE_OPTIONS[pickerValue.value[0]] || ADDRESS_CASCADE_OPTIONS[0])
const selectedCity = computed(() => selectedProvince.value.cities[pickerValue.value[1]] || selectedProvince.value.cities[0])
const selectedDistrict = computed(() => selectedCity.value.districts[pickerValue.value[2]] || selectedCity.value.districts[0])

const rangeColumns = computed(() => [
  ADDRESS_CASCADE_OPTIONS.map((item) => item.label),
  selectedProvince.value.cities.map((item) => item.label),
  selectedCity.value.districts.map((item) => item.label),
])

const displayValue = computed(() => {
  const value = props.modelValue || DEFAULT_ADDRESS_VALUE
  return [value.province, value.city, value.district].filter(Boolean).join(' / ')
})

watch(
  () => props.modelValue,
  (value) => {
    pickerValue.value = resolveIndexes(value || DEFAULT_ADDRESS_VALUE)
  },
  { immediate: true, deep: true },
)

function resolveIndexes(value: AddressCascadeValue) {
  const provinceIndex = Math.max(0, ADDRESS_CASCADE_OPTIONS.findIndex((item) => item.label === value.province || item.code === value.provinceCode))
  const province = ADDRESS_CASCADE_OPTIONS[provinceIndex] || ADDRESS_CASCADE_OPTIONS[0]
  const cityIndex = Math.max(0, province.cities.findIndex((item) => (
    item.label === value.city
    || item.code === value.cityCode
    || item.adcode === value.cityAdcode
    || item.adcode === value.cityCode
  )))
  const city = province.cities[cityIndex] || province.cities[0]
  const districtIndex = Math.max(0, city.districts.findIndex((item) => item.label === value.district || item.code === value.districtCode))
  return [provinceIndex, cityIndex, districtIndex]
}

function buildValue(indexes: number[]): AddressCascadeValue {
  const province = ADDRESS_CASCADE_OPTIONS[indexes[0]] || ADDRESS_CASCADE_OPTIONS[0]
  const city = province.cities[indexes[1]] || province.cities[0]
  const district = city.districts[indexes[2]] || city.districts[0]
  return {
    province: province.label,
    provinceCode: province.code,
    city: city.label,
    cityCode: city.code,
    cityAdcode: city.adcode,
    district: district?.label || '',
    districtCode: district?.code,
  }
}

function onColumnChange(event: any) {
  const column = Number(event?.detail?.column || 0)
  const value = Number(event?.detail?.value || 0)
  const next = [...pickerValue.value]
  next[column] = value
  if (column === 0) {
    next[1] = 0
    next[2] = 0
  }
  if (column === 1) {
    next[2] = 0
  }
  pickerValue.value = next
}

function onChange(event: any) {
  const nextIndexes = Array.isArray(event?.detail?.value) ? event.detail.value.map((item: number | string) => Number(item) || 0) : pickerValue.value
  pickerValue.value = nextIndexes
  const nextValue = buildValue(nextIndexes)
  emit('update:modelValue', nextValue)
  emit('change', nextValue)
}
</script>

<style lang="scss" scoped>
.ym-address-cascade {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  padding: 10px 12px;
  border: 1px solid var(--ym-border-faint);
  border-radius: 13px;
  background:
    radial-gradient(circle at 100% 0%, rgba(196, 111, 63, 0.08), transparent 42%),
    linear-gradient(145deg, rgba(255, 253, 248, 0.96), rgba(248, 242, 232, 0.82));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.6);
  cursor: pointer;
  transition: border-color 0.18s, box-shadow 0.18s, transform 0.18s;
}

.ym-address-cascade:active {
  transform: translateY(1px);
}

.addr-ic {
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--ym-film);
  border: 1px solid rgba(196, 111, 63, 0.18);
  border-radius: 10px;
  background: rgba(196, 111, 63, 0.08);
}

.addr-main {
  flex: 1;
  min-width: 0;
}

.addr-value {
  display: block;
  overflow: hidden;
  color: var(--ym-text-main);
  font-size: 13px;
  font-weight: 650;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.addr-meta {
  display: block;
  margin-top: 3px;
  color: var(--ym-text-light);
  font-family: var(--mono);
  font-size: 9.5px;
  letter-spacing: 0.05em;
}

.addr-action {
  flex-shrink: 0;
  padding: 5px 10px;
  color: var(--ym-primary);
  font-size: 11px;
  font-weight: 700;
  border: 1px dashed rgba(139, 94, 60, 0.32);
  border-radius: 999px;
  background: rgba(244, 232, 216, 0.65);
}
</style>
