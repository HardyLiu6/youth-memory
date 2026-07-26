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
  /** 后端受控的六位 cityCode；legacy slug 仅作为读取兼容输入。 */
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

const CANONICAL_CITY_CODE_BY_LEGACY_CODE: Record<string, string> = {
  beijing: '110100',
  shanghai: '310100',
  guangzhou: '440100',
  shenzhen: '440300',
  hangzhou: '330100',
  chengdu: '510100',
  xian: '610100',
  wuhan: '420100',
  nanjing: '320100',
  kunming: '530100',
}

const MUNICIPALITY_CITY_CODE_BY_PROVINCE: Record<string, string> = {
  '110000': '110100',
  '120000': '120100',
  '310000': '310100',
  '500000': '500100',
}

export const ADDRESS_CASCADE_OPTIONS: AddressProvinceOption[] = (pcaCode as RawAddressNode[]).map((province) => {
  const provinceAdcode = normalizeAdcode(province.code)
  const provinceLabel = normalizeProvinceLabel(province.name)
  const isMunicipality = MUNICIPALITIES.has(province.name)

  return {
    label: provinceLabel,
    code: provinceAdcode,
    cities: (province.children || []).map((city) => {
      const cityAdcode = isMunicipality
        ? MUNICIPALITY_CITY_CODE_BY_PROVINCE[provinceAdcode] || normalizeAdcode(city.code)
        : normalizeAdcode(city.code)
      const cityLabel = isMunicipality && isDirectAdminChild(city.name)
        ? provinceLabel
        : normalizeCityLabel(city.name)

      return {
        label: cityLabel,
        code: cityAdcode,
        adcode: cityAdcode,
        districts: (city.children || []).map((district) => ({
          label: district.name,
          code: normalizeAdcode(district.code),
        })),
      }
    }),
  }
})

/** 受控目录内的城市码解析为级联地址；目录外或缺失的城市码返回 null，调用方必须保持地址为空，不得回退演示默认值。 */
export function findAddressByCityCode(cityCode?: string, districtLabel?: string): AddressCascadeValue | null {
  const resolvedAdcode = cityCode
    ? CANONICAL_CITY_CODE_BY_LEGACY_CODE[cityCode]
      || MUNICIPALITY_CITY_CODE_BY_PROVINCE[cityCode]
      || cityCode
    : ''

  for (const province of ADDRESS_CASCADE_OPTIONS) {
    for (const city of province.cities) {
      if (city.code !== cityCode && city.adcode !== resolvedAdcode) continue

      const district = findControlledDistrict(city, districtLabel)

      return {
        ...buildAddressValue(province, city, district),
      }
    }
  }

  return null
}

function findControlledDistrict(
  city: AddressCityOption,
  districtLabel?: string,
): AddressDistrictOption | undefined {
  const locationText = districtLabel?.trim()
  if (!locationText) return city.districts[0]

  const exactDistrict = city.districts.find((item) => (
    item.label === locationText
    || item.code === locationText
  ))
  if (exactDistrict) return exactDistrict

  const containedDistrict = city.districts.find((item) => locationText.includes(item.label))
  const locationTokens = locationText.split(/[\s·,，、/]+/u).filter(Boolean)
  const aliasDistrict = containedDistrict
    ? undefined
    : city.districts.find((item) => {
        const alias = districtAlias(item.label)
        return alias.length >= 2 && locationTokens.includes(alias)
      })
  const matchedDistrict = containedDistrict || aliasDistrict
  const matchedText = containedDistrict?.label
    || (aliasDistrict ? districtAlias(aliasDistrict.label) : '')
  if (!matchedDistrict) return city.districts[0]

  const districtIndex = locationText.indexOf(matchedText)
  const namesAnotherCity = ADDRESS_CASCADE_OPTIONS.some((province) => (
    province.cities.some((candidate) => (
      candidate.code !== city.code
      && candidate.label !== city.label
      && locationText.indexOf(candidate.label) >= 0
      && locationText.indexOf(candidate.label) < districtIndex
    ))
  ))
  if (namesAnotherCity) return city.districts[0]

  return matchedDistrict
}

function districtAlias(label: string): string {
  return label.replace(/(?:自治县|新区|矿区|林区|区|县|市)$/u, '')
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
