<template>
  <!-- #ifdef H5 -->
  <view class="ym-address-selects">
    <select
      class="ym-address-select"
      aria-label="选择省份"
      :value="pickerValue[0]"
      @change="onH5ProvinceChange"
    >
      <option disabled value="">请选择省份</option>
      <option
        v-for="(province, provinceIndex) in ADDRESS_CASCADE_OPTIONS"
        :key="province.code"
        :value="provinceIndex"
      >
        {{ province.label }}
      </option>
    </select>
    <select
      class="ym-address-select"
      aria-label="选择城市"
      :value="pickerValue[1]"
      :disabled="!hasSelectedProvince"
      @change="onH5CityChange"
    >
      <option disabled value="">请选择城市</option>
      <option
        v-for="(city, cityIndex) in selectedProvince.cities"
        :key="city.code"
        :value="cityIndex"
      >
        {{ city.label }}
      </option>
    </select>
    <select
      class="ym-address-select"
      aria-label="选择区县"
      :value="pickerValue[2]"
      :disabled="!hasSelectedCity"
      @change="onH5DistrictChange"
    >
      <option disabled value="">请选择区县</option>
      <option
        v-for="(district, districtIndex) in selectedCity.districts"
        :key="district.code"
        :value="districtIndex"
      >
        {{ district.label }}
      </option>
    </select>
  </view>
  <!-- #endif -->

  <!-- #ifndef H5 -->
  <picker
    mode="multiSelector"
    :range="rangeColumns"
    :value="pickerValue"
    @columnchange="onColumnChange"
    @change="onChange"
  >
    <button
      type="button"
      class="ym-address-cascade"
      :aria-label="`选择居住地址，当前为 ${displayValue || '未选择'}`"
    >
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
    </button>
  </picker>
  <!-- #endif -->
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  ADDRESS_CASCADE_OPTIONS,
  type AddressCascadeValue,
} from './address-data'

const EMPTY_ADDRESS_VALUE: AddressCascadeValue = {
  province: '',
  provinceCode: '',
  city: '',
  cityCode: '',
  cityAdcode: '',
  district: '',
  districtCode: '',
}

const props = withDefaults(
  defineProps<{
    modelValue?: AddressCascadeValue
    authoritativeRevision?: number
  }>(),
  {
    modelValue: () => ({
      province: '',
      provinceCode: '',
      city: '',
      cityCode: '',
      cityAdcode: '',
      district: '',
      districtCode: '',
    }),
    authoritativeRevision: 0,
  },
)

const emit = defineEmits<{
  (event: 'update:modelValue', value: AddressCascadeValue): void
  (event: 'change', value: AddressCascadeValue): void
}>()

type AddressSelectionIndex = number | ''
type AddressSelectionIndexes = [
  AddressSelectionIndex,
  AddressSelectionIndex,
  AddressSelectionIndex,
]

const pickerValue = ref<AddressSelectionIndexes>(['', '', ''])
const hasSelectedProvince = computed(() => pickerValue.value[0] !== '')
const hasSelectedCity = computed(() => hasSelectedProvince.value && pickerValue.value[1] !== '')

const selectedProvince = computed(() => (
  pickerValue.value[0] === ''
    ? ADDRESS_CASCADE_OPTIONS[0]
    : ADDRESS_CASCADE_OPTIONS[pickerValue.value[0]] || ADDRESS_CASCADE_OPTIONS[0]
))
const selectedCity = computed(() => (
  pickerValue.value[1] === ''
    ? selectedProvince.value.cities[0]
    : selectedProvince.value.cities[pickerValue.value[1]] || selectedProvince.value.cities[0]
))

const rangeColumns = computed(() => [
  ADDRESS_CASCADE_OPTIONS.map((item) => item.label),
  selectedProvince.value.cities.map((item) => item.label),
  selectedCity.value.districts.map((item) => item.label),
])

const displayValue = computed(() => {
  const value = props.modelValue || EMPTY_ADDRESS_VALUE
  return [value.province, value.city, value.district].filter(Boolean).join(' / ')
})

watch(
  () => [props.modelValue, props.authoritativeRevision] as const,
  ([value]) => {
    pickerValue.value = resolveIndexes(value || EMPTY_ADDRESS_VALUE)
  },
  { immediate: true, deep: true },
)

function resolveIndexes(value: AddressCascadeValue): AddressSelectionIndexes {
  const provinceIndex = ADDRESS_CASCADE_OPTIONS.findIndex(
    item => item.label === value.province || item.code === value.provinceCode,
  )
  if (provinceIndex < 0) return ['', '', '']

  const province = ADDRESS_CASCADE_OPTIONS[provinceIndex]
  const cityIndex = province.cities.findIndex((item) => (
    item.label === value.city
    || item.code === value.cityCode
    || item.adcode === value.cityAdcode
    || item.adcode === value.cityCode
  ))
  if (cityIndex < 0) return [provinceIndex, '', '']

  const city = province.cities[cityIndex]
  const districtIndex = city.districts.findIndex(
    item => item.label === value.district || item.code === value.districtCode,
  )
  if (districtIndex < 0) return [provinceIndex, cityIndex, '']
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
  const next: AddressSelectionIndexes = [
    pickerValue.value[0],
    pickerValue.value[1],
    pickerValue.value[2],
  ]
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
  const rawIndexes = event?.detail?.value
  const nextIndexes: AddressSelectionIndexes = Array.isArray(rawIndexes)
    ? [
        Number(rawIndexes[0]) || 0,
        Number(rawIndexes[1]) || 0,
        Number(rawIndexes[2]) || 0,
      ]
    : pickerValue.value
  commitAddressSelection(nextIndexes)
}

function onH5ProvinceChange(event: any) {
  const provinceIndex = readH5SelectedIndex(event)
  pickerValue.value = [provinceIndex, '', '']
}

function onH5CityChange(event: any) {
  const cityIndex = readH5SelectedIndex(event)
  pickerValue.value = [pickerValue.value[0], cityIndex, '']
}

function onH5DistrictChange(event: any) {
  const districtIndex = readH5SelectedIndex(event)
  commitAddressSelection([pickerValue.value[0], pickerValue.value[1], districtIndex])
}

function readH5SelectedIndex(event: any): AddressSelectionIndex {
  const rawValue = event?.currentTarget?.value ?? event?.target?.value
  if (rawValue === '') return ''
  const index = Number(rawValue)
  return Number.isInteger(index) && index >= 0 ? index : ''
}

function hasCompleteAddressSelection(
  indexes: AddressSelectionIndexes,
): indexes is [number, number, number] {
  return indexes.every(index => typeof index === 'number')
}

function commitAddressSelection(nextIndexes: AddressSelectionIndexes) {
  if (!hasCompleteAddressSelection(nextIndexes)) return
  pickerValue.value = nextIndexes
  const nextValue = buildValue(nextIndexes)
  emit('update:modelValue', nextValue)
  emit('change', nextValue)
}
</script>

<style lang="scss" scoped>
.ym-address-selects {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  width: 100%;
}

.ym-address-select {
  width: 100%;
  min-width: 0;
  min-height: 44px;
  padding: 0 10px;
  color: var(--ym-text-main);
  font-family: inherit;
  font-size: 13px;
  line-height: normal;
  border: 1px solid var(--ym-border-faint);
  border-radius: 10px;
  background: var(--ym-bg-soft);
  box-sizing: border-box;
  cursor: pointer;
}

.ym-address-select:focus-visible {
  outline: 3px solid var(--ym-focus-ring);
  outline-offset: 2px;
}

.ym-address-cascade {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--ym-border-faint);
  border-radius: 13px;
  background:
    radial-gradient(circle at 100% 0%, rgba(196, 111, 63, 0.08), transparent 42%),
    linear-gradient(145deg, rgba(255, 253, 248, 0.96), rgba(248, 242, 232, 0.82));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.6);
  color: inherit;
  font-family: inherit;
  line-height: normal;
  text-align: left;
  box-sizing: border-box;
  cursor: pointer;
  transition: border-color 0.18s, box-shadow 0.18s, transform 0.18s;
}

.ym-address-cascade::after {
  border: 0;
}

.ym-address-cascade:focus-visible {
  outline: 3px solid var(--ym-focus-ring);
  outline-offset: 2px;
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
