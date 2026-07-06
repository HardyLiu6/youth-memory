import pcaCode from './china-pca-code.json'

interface RawAddressNode {
  code: string
  name: string
  children?: RawAddressNode[]
}

export interface AddressDistrictOption {
  label: string
  code: string
}

export interface AddressCityOption {
  /** 项目内部 cityCode。已存在的城市继续使用 shanghai/beijing 这类 slug。 */
  code: string
  /** 标准行政区划 adcode，便于后续和后端城市目录对齐。 */
  adcode: string
  label: string
  districts: AddressDistrictOption[]
}

export interface AddressProvinceOption {
  label: string
  code: string
  cities: AddressCityOption[]
}

export interface AddressCascadeValue {
  province: string
  provinceCode?: string
  city: string
  cityCode: string
  cityAdcode?: string
  district: string
  districtCode?: string
}

const MUNICIPALITIES = new Set(['北京市', '上海市', '天津市', '重庆市'])

const LEGACY_CITY_CODE_BY_ADCODE: Record<string, string> = {
  '110000': 'beijing',
  '310000': 'shanghai',
  '440100': 'guangzhou',
  '440300': 'shenzhen',
  '330100': 'hangzhou',
  '510100': 'chengdu',
  '610100': 'xian',
  '420100': 'wuhan',
  '320100': 'nanjing',
  '530100': 'kunming',
}

const CITY_ADCODE_BY_LEGACY_CODE = Object.fromEntries(
  Object.entries(LEGACY_CITY_CODE_BY_ADCODE).map(([adcode, code]) => [code, adcode]),
) as Record<string, string>

export const DEFAULT_ADDRESS_VALUE: AddressCascadeValue = {
  province: '上海',
  provinceCode: '310000',
  city: '上海',
  cityCode: 'shanghai',
  cityAdcode: '310000',
  district: '浦东新区',
  districtCode: '310115',
}

export const ADDRESS_CASCADE_OPTIONS: AddressProvinceOption[] = (pcaCode as RawAddressNode[]).map((province) => {
  const provinceAdcode = normalizeAdcode(province.code)
  const provinceLabel = normalizeProvinceLabel(province.name)
  const isMunicipality = MUNICIPALITIES.has(province.name)

  return {
    label: provinceLabel,
    code: provinceAdcode,
    cities: (province.children || []).map((city) => {
      const cityAdcode = isMunicipality ? provinceAdcode : normalizeAdcode(city.code)
      const cityLabel = isMunicipality && isDirectAdminChild(city.name)
        ? provinceLabel
        : normalizeCityLabel(city.name)

      return {
        label: cityLabel,
        code: LEGACY_CITY_CODE_BY_ADCODE[cityAdcode] || cityAdcode,
        adcode: cityAdcode,
        districts: (city.children || []).map((district) => ({
          label: district.name,
          code: normalizeAdcode(district.code),
        })),
      }
    }),
  }
})

export function findAddressByCityCode(cityCode?: string, districtLabel?: string): AddressCascadeValue {
  const resolvedAdcode = cityCode ? CITY_ADCODE_BY_LEGACY_CODE[cityCode] || cityCode : ''

  for (const province of ADDRESS_CASCADE_OPTIONS) {
    for (const city of province.cities) {
      if (city.code !== cityCode && city.adcode !== resolvedAdcode) continue

      const district = city.districts.find((item) => (
        item.label === districtLabel
        || item.code === districtLabel
      )) || city.districts[0]

      return {
        ...buildAddressValue(province, city, district),
      }
    }
  }

  return { ...DEFAULT_ADDRESS_VALUE }
}

export function findAddressByAdcode(adcode?: string): AddressCascadeValue | null {
  const normalized = adcode ? normalizeAdcode(adcode) : ''
  if (!normalized) return null

  for (const province of ADDRESS_CASCADE_OPTIONS) {
    for (const city of province.cities) {
      const district = city.districts.find((item) => item.code === normalized)
      if (district) return buildAddressValue(province, city, district)
      if (city.adcode === normalized || city.code === normalized) {
        return buildAddressValue(province, city, city.districts[0])
      }
    }
    if (province.code === normalized && province.cities[0]) {
      return buildAddressValue(province, province.cities[0], province.cities[0].districts[0])
    }
  }

  return null
}

export function findAddressByLabels(provinceLabel?: string, cityLabel?: string, districtLabel?: string): AddressCascadeValue | null {
  const normalizedProvince = provinceLabel ? normalizeProvinceLabel(provinceLabel) : ''
  const normalizedCity = cityLabel ? normalizeCityLabel(cityLabel) : ''
  const normalizedDistrict = districtLabel || ''

  for (const province of ADDRESS_CASCADE_OPTIONS) {
    if (normalizedProvince && province.label !== normalizedProvince) continue

    for (const city of province.cities) {
      const cityMatches = !normalizedCity || city.label === normalizedCity || city.label === normalizedProvince
      if (!cityMatches) continue

      const district = city.districts.find((item) => item.label === normalizedDistrict)
        || city.districts[0]
      return buildAddressValue(province, city, district)
    }
  }

  return null
}

function buildAddressValue(
  province: AddressProvinceOption,
  city: AddressCityOption,
  district?: AddressDistrictOption,
): AddressCascadeValue {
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

function normalizeAdcode(code: string): string {
  if (code.length === 2) return `${code}0000`
  if (code.length === 4) return `${code}00`
  return code
}

function normalizeProvinceLabel(name: string): string {
  return name.replace(/(壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区|省|市)$/u, '')
}

function normalizeCityLabel(name: string): string {
  return name.replace(/(自治州|地区|市|盟)$/u, '')
}

function isDirectAdminChild(name: string): boolean {
  return name === '市辖区' || name === '县'
}
