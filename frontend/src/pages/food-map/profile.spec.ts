import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { computed, defineComponent, h, reactive, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import {
  CITY_LOCATION_CONSENT,
  PRECISE_LOCATION_CONSENT,
  PRECISE_LOCATION_DISCLOSURE,
  createFoodMapProfileController,
} from './profile-controller'
import {
  getSelectableControlA11yState,
  useFoodMapProfilePageActions,
} from './profile-page-actions'
import {
  applyLocatedPosition,
  buildControlledLocationSelection,
  buildFoodMapProfilePayload,
  confirmLocatedPosition,
  createFoodMapProfileDraft,
  hasValidFoodMapOptions,
  locationTextForPrecision,
  profileLocationSummary,
  publicLocationPrivacyLabel,
  needsPrivacyConfirmation,
  resolveLocatedCityCode,
  setLocationPrecision,
} from './profile-runtime'
import type { CityCatalogItem, FoodMapOptions, MyFoodMapProfile } from '@/types'
import type { LocatedAddress } from '@/platform/location'
import { findAddressByCityCode } from '@/components/ym-address-cascade/address-data'
import {
  CITY_CLOSE_ID,
  CITY_DIALOG_ID,
  CITY_TRIGGER_ID,
  cityOptionId,
  createCityPickerFocusController,
  createDialogFocusController,
  handleAccessibleActivation,
  handleDialogEscape,
  resolveH5FocusableElements,
} from './profile-accessibility'

const profileTemplateSource = readFileSync(resolve(__dirname, 'profile.vue'), 'utf8')

function extractOpeningTags(source: string, tagName?: string) {
  const startPattern = tagName
    ? new RegExp(`<${tagName}\\b`, 'gu')
    : /<[A-Za-z][\w-]*\b/gu
  const tags: string[] = []
  let match: RegExpExecArray | null

  while ((match = startPattern.exec(source)) !== null) {
    let quote: '"' | '\'' | null = null
    for (let index = match.index + match[0].length; index < source.length; index += 1) {
      const character = source[index]
      if (quote) {
        if (character === quote && source[index - 1] !== '\\') quote = null
        continue
      }
      if (character === '"' || character === '\'') {
        quote = character
        continue
      }
      if (character !== '>') continue

      tags.push(source.slice(match.index, index + 1))
      startPattern.lastIndex = index + 1
      break
    }
  }
  return tags
}

function openingTagForClass(source: string, tagName: string, className: string) {
  const openingTags = extractOpeningTags(source, tagName)
  return openingTags.find(tag => (
    new RegExp(`\\sclass="[^"]*\\b${className}\\b[^"]*"`, 'u').test(tag)
  )) ?? ''
}

const city: CityCatalogItem = {
  cityCode: '310100',
  cityName: '上海',
  provinceName: '上海市',
  provinceAdcode: '310000',
  cityAdcode: '310100',
  longitude: 121.47,
  latitude: 31.23,
}
const options: FoodMapOptions = {
  availabilityStatuses: ['OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY'],
  foodTags: [
    'COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ',
    'CANTEEN_MEMORY', 'CITY_WALK', 'WEEKEND_MEAL', 'OTHER',
  ],
  privacyPolicyVersion: 'map-v2',
  privacyPolicyText: '当前地图隐私说明',
}
const profile: MyFoodMapProfile = {
  cityCode: '310100',
  districtCode: '310115',
  locationLat: 31.2,
  locationLng: 121.4,
  locationText: '旧位置',
  locationPrecision: 'PRECISE',
  availabilityStatus: 'OPEN_TO_MEET',
  foodTags: ['COFFEE'],
  message: '周末可约',
  visible: true,
  moderationStatus: 'NORMAL',
  privacyPolicyVersion: 'map-v2',
  privacyConfirmedAt: '2026-07-01T00:00:00Z',
  updatedAt: '2026-07-01T00:00:00Z',
}

describe('food-map profile payload privacy', () => {
  it.each([
    ['DISTRICT', '', '上海 浦东新区 用户确认点'],
    ['PRECISE', '张江人工确认点', '上海 浦东新区 张江人工确认点'],
  ] as const)('builds a %s marker only from the controlled city, selected district and user label', (
    precision, preciseLabel, expectedText,
  ) => {
    expect(buildControlledLocationSelection({
      city,
      districtName: '浦东新区',
      precision,
      markerColumn: 2,
      markerRow: 0,
      preciseLabel,
    })).toEqual({
      cityCode: '310100',
      longitude: 121.49,
      latitude: 31.245,
      formattedAddress: expectedText,
    })
  })

  it('derives different valid coordinates from different user-selected grid points', () => {
    const west = buildControlledLocationSelection({
      city, districtName: '浦东新区', precision: 'DISTRICT', markerColumn: 0, markerRow: 1,
    })
    const east = buildControlledLocationSelection({
      city, districtName: '浦东新区', precision: 'DISTRICT', markerColumn: 2, markerRow: 1,
    })
    expect(west).toMatchObject({ longitude: 121.45, latitude: 31.23 })
    expect(east).toMatchObject({ longitude: 121.49, latitude: 31.23 })
    expect(west?.longitude).not.toBe(east?.longitude)
  })

  it('round-trips a precise marker through the controlled address cascade without changing district', () => {
    const selected = buildControlledLocationSelection({
      city,
      districtName: '浦东新区',
      precision: 'PRECISE',
      markerColumn: 1,
      markerRow: 1,
      preciseLabel: '张江人工确认点',
    })

    expect(selected).not.toBeNull()
    expect(findAddressByCityCode(selected?.cityCode, selected?.formattedAddress)).toMatchObject({
      city: '上海',
      district: '浦东新区',
      districtCode: '310115',
    })
  })

  it.each([
    {
      state: 'persisted district location',
      precision: 'DISTRICT' as const,
      hasCandidate: false,
      locationConfirmed: false,
      expected: ['上海', '浦东新区', '已保存', '区级'],
      forbidden: ['候选', '待确认', '精确标记点'],
    },
    {
      state: 'unconfirmed district candidate',
      precision: 'DISTRICT' as const,
      hasCandidate: true,
      locationConfirmed: false,
      expected: ['上海', '浦东新区', '本次候选', '待确认', '尚未保存'],
      forbidden: ['已保存区级位置'],
    },
    {
      state: 'confirmed district candidate',
      precision: 'DISTRICT' as const,
      hasCandidate: true,
      locationConfirmed: true,
      expected: ['上海', '浦东新区', '本次候选', '已确认', '尚未保存'],
      forbidden: ['已保存区级位置', '待确认'],
    },
    {
      state: 'persisted precise location',
      precision: 'PRECISE' as const,
      hasCandidate: false,
      locationConfirmed: false,
      expected: ['上海', '已保存', '精确标记点', '重新选点确认'],
      forbidden: ['本次候选', '待确认'],
    },
    {
      state: 'unconfirmed precise candidate',
      precision: 'PRECISE' as const,
      hasCandidate: true,
      locationConfirmed: false,
      expected: ['上海', '张江人工确认点', '本次候选', '待确认', '尚未保存'],
      forbidden: ['已保存精确标记点'],
    },
    {
      state: 'confirmed precise candidate',
      precision: 'PRECISE' as const,
      hasCandidate: true,
      locationConfirmed: true,
      expected: ['上海', '张江人工确认点', '本次候选', '已确认', '尚未保存'],
      forbidden: ['已保存精确标记点', '待确认'],
    },
  ])('distinguishes a $state from the persisted server location', ({
    precision,
    hasCandidate,
    locationConfirmed,
    expected,
    forbidden,
  }) => {
    const summary = profileLocationSummary({
      city: '上海',
      district: '浦东新区',
      precision,
      locationText: '上海 浦东新区 张江人工确认点',
      locationLng: '121.49',
      locationLat: '31.245',
      hasCandidate,
      locationConfirmed,
    })

    for (const fragment of expected) expect(summary).toContain(fragment)
    for (const fragment of forbidden) expect(summary).not.toContain(fragment)
  })

  it('describes CITY as city-only public data rather than a saved or candidate coordinate', () => {
    const summary = profileLocationSummary({
      city: '上海',
      district: '浦东新区',
      precision: 'CITY',
      locationText: '服务端不应公开的历史文本',
      locationLng: '121.49',
      locationLat: '31.245',
      hasCandidate: false,
      locationConfirmed: false,
    })

    expect(summary).toContain('上海')
    expect(summary).toContain('仅城市级')
    expect(summary).not.toMatch(/候选|已保存位置|浦东新区|121\.49|31\.245/u)
  })

  it.each(['DISTRICT', 'PRECISE'] as const)(
    'does not describe an empty persisted %s draft as a saved location',
    (precision) => {
      const summary = profileLocationSummary({
        city: '上海',
        district: '浦东新区',
        precision,
        locationText: '',
        locationLng: '',
        locationLat: '',
        hasCandidate: false,
        locationConfirmed: false,
      })

      expect(summary).toMatch(/待选择|待确认/u)
      expect(summary).not.toMatch(/已保存|本次候选/u)
    },
  )

  it.each([
    ['CITY', '城市级位置 · 不展示实时定位'],
    ['DISTRICT', '区级位置 · 不展示门牌号'],
    ['PRECISE', '精确标记点 · 由本人选择并公开'],
  ] as const)('labels %s truthfully in the public preview', (precision, expected) => {
    expect(publicLocationPrivacyLabel(precision)).toBe(expected)
  })

  it('resolves a located municipality back to the backend controlled city code', () => {
    expect(resolveLocatedCityCode({
      province: '上海',
      provinceCode: '310000',
      city: '上海',
      cityCode: 'shanghai',
      cityAdcode: '310000',
      district: '浦东新区',
      districtCode: '310115',
    }, [{ ...city, cityCode: '310100', cityAdcode: '310100', provinceAdcode: '310000' }]))
      .toBe('310100')
  })

  it('limits DISTRICT text to the district while PRECISE may keep the selected address', () => {
    const located = {
      formattedAddress: '上海市浦东新区张江路 100 号',
      address: {
        province: '上海', city: '上海', cityCode: 'shanghai', district: '浦东新区',
      },
    }
    expect(locationTextForPrecision('DISTRICT', located)).toBe('上海 浦东新区')
    expect(locationTextForPrecision('PRECISE', located)).toBe('上海市浦东新区张江路 100 号')
  })

  it('clears coordinates immediately and omits them from a CITY payload', () => {
    const draft = createFoodMapProfileDraft(profile)
    applyLocatedPosition(draft, {
      longitude: 121.5,
      latitude: 31.25,
      formattedAddress: '上海市浦东新区',
      cityCode: '310100',
    })
    confirmLocatedPosition(draft)

    setLocationPrecision(draft, 'CITY')
    const result = buildFoodMapProfilePayload(draft, profile, options, [city], true)

    expect(result).toEqual({
      ok: true,
      payload: expect.objectContaining({
        cityCode: '310100',
        locationPrecision: 'CITY',
        locationLat: undefined,
        locationLng: undefined,
        locationText: undefined,
        availabilityStatus: 'OPEN_TO_MEET',
        foodTags: ['COFFEE'],
        message: '周末可约',
        visible: true,
        privacyPolicyVersion: 'map-v2',
      }),
    })
  })

  it.each(['DISTRICT', 'PRECISE'] as const)(
    'blocks %s until this location is explicitly confirmed',
    (precision) => {
      const draft = createFoodMapProfileDraft(profile)
      setLocationPrecision(draft, precision)

      const result = buildFoodMapProfilePayload(draft, profile, options, [city], true)

      expect(result).toEqual({ ok: false, error: '请先选择并确认本次位置' })
    },
  )

  it('submits only the newly selected and confirmed location for precise modes', () => {
    const draft = createFoodMapProfileDraft(profile)
    setLocationPrecision(draft, 'DISTRICT')
    applyLocatedPosition(draft, {
      longitude: 121.507255,
      latitude: 31.245944,
      formattedAddress: '上海市浦东新区',
      cityCode: '310100',
    })
    confirmLocatedPosition(draft)

    const result = buildFoodMapProfilePayload(draft, profile, options, [city], true)

    expect(result).toEqual({
      ok: true,
      payload: expect.objectContaining({
        locationPrecision: 'DISTRICT',
        locationLat: 31.245944,
        locationLng: 121.507255,
        locationText: '上海市浦东新区',
      }),
    })
  })

  it('never reuses coordinates loaded from the server without a new confirmation', () => {
    const draft = createFoodMapProfileDraft(profile)
    expect(draft.locationLat).toBeUndefined()
    expect(draft.locationLng).toBeUndefined()
    expect(buildFoodMapProfilePayload(draft, profile, options, [city], true)).toEqual({
      ok: false,
      error: '请先选择并确认本次位置',
    })
  })

  it('rejects non-finite and out-of-range coordinates', () => {
    for (const [longitude, latitude] of [[Number.NaN, 31], [72, 31], [121, 55]]) {
      const draft = createFoodMapProfileDraft(profile)
      expect(applyLocatedPosition(draft, {
        longitude,
        latitude,
        formattedAddress: '无效位置',
        cityCode: '310100',
      })).toBe(false)
    }
  })
})

describe('food-map privacy confirmation rules', () => {
  it('accepts only complete unique backend option enums and nonblank privacy copy', () => {
    expect(hasValidFoodMapOptions(options)).toBe(true)
    for (const invalid of [
      { ...options, availabilityStatuses: [] },
      { ...options, availabilityStatuses: ['OPEN_TO_MEET', 'OPEN_TO_MEET'] },
      { ...options, availabilityStatuses: ['OPEN_TO_MEET', 'UNKNOWN'] },
      { ...options, foodTags: [] },
      { ...options, foodTags: ['COFFEE', 'COFFEE'] },
      { ...options, foodTags: ['COFFEE', 'UNKNOWN'] },
      { ...options, privacyPolicyVersion: '   ' },
      { ...options, privacyPolicyText: '' },
    ]) {
      expect(hasValidFoodMapOptions(invalid as never)).toBe(false)
    }
  })

  it('requires current consent for first creation, false-to-true, version drift and precision upgrade', () => {
    const first = createFoodMapProfileDraft(null)
    first.cityCode = '310100'
    first.visible = true
    expect(needsPrivacyConfirmation(null, first, options)).toBe(true)

    const enabling = createFoodMapProfileDraft({ ...profile, visible: false })
    enabling.visible = true
    expect(needsPrivacyConfirmation({ ...profile, visible: false }, enabling, options)).toBe(true)

    const drift = createFoodMapProfileDraft({ ...profile, privacyPolicyVersion: 'map-v1' })
    expect(needsPrivacyConfirmation({ ...profile, privacyPolicyVersion: 'map-v1' }, drift, options)).toBe(true)

    const upgrade = createFoodMapProfileDraft({ ...profile, locationPrecision: 'CITY' })
    setLocationPrecision(upgrade, 'PRECISE')
    expect(needsPrivacyConfirmation({ ...profile, locationPrecision: 'CITY' }, upgrade, options)).toBe(true)
  })

  it('blocks a required confirmation before building the complete update payload', () => {
    const enabling = createFoodMapProfileDraft({ ...profile, visible: false })
    enabling.visible = true
    expect(buildFoodMapProfilePayload(enabling, { ...profile, visible: false }, options, [city], false))
      .toEqual({ ok: false, error: '请确认蹭饭地图隐私说明' })

  })

  it('accepts only controlled cities and backend-provided statuses and tags', () => {
    const draft = createFoodMapProfileDraft(profile)
    setLocationPrecision(draft, 'CITY')
    draft.availabilityStatus = 'UNKNOWN' as never
    expect(buildFoodMapProfilePayload(draft, profile, options, [city], true)).toEqual({
      ok: false,
      error: '请选择有效的约饭状态',
    })
    draft.availabilityStatus = 'OPEN_TO_MEET'
    draft.foodTags = ['UNKNOWN' as never]
    expect(buildFoodMapProfilePayload(draft, profile, options, [city], true)).toEqual({
      ok: false,
      error: '请选择有效的地图标签',
    })
    draft.foodTags = []
    draft.cityCode = 'free-text-city'
    expect(buildFoodMapProfilePayload(draft, profile, options, [city], true)).toEqual({
      ok: false,
      error: '请选择受支持的城市',
    })
  })

  it('keeps malformed nullable option fields gated instead of throwing', () => {
    const draft = createFoodMapProfileDraft(profile)
    setLocationPrecision(draft, 'CITY')
    expect(() => buildFoodMapProfilePayload(
      draft,
      profile,
      { ...options, availabilityStatuses: null, foodTags: null } as never,
      [city],
      true,
    )).not.toThrow()
    expect(buildFoodMapProfilePayload(
      draft,
      profile,
      { ...options, availabilityStatuses: null, foodTags: null } as never,
      [city],
      true,
    )).toEqual({ ok: false, error: '请选择有效的约饭状态' })
  })
})

describe('food-map profile page states', () => {
  it('uses the exact CITY consent copy and reserves precise disclosure for precise modes', () => {
    expect(CITY_LOCATION_CONSENT).toBe('我已了解并同意仅展示城市级位置信息。')
    expect(PRECISE_LOCATION_CONSENT).toBe('我已阅读并确认本次地图隐私说明与位置精度。')
  })

  it('does not change visibility when a one-time location result is rejected', () => {
    const draft = createFoodMapProfileDraft({ ...profile, visible: false })
    const accepted = applyLocatedPosition(draft, {
      longitude: Number.NaN,
      latitude: 31,
      formattedAddress: '无效位置',
      cityCode: '310100',
    })
    expect(accepted).toBe(false)
    expect(draft.visible).toBe(false)
  })

  it('provides reusable accessible states for the production selectable controls', () => {
    expect(getSelectableControlA11yState('radio', true, '欢迎约饭')).toEqual({
      role: 'radio', 'aria-checked': 'true', 'aria-label': '欢迎约饭',
    })
    expect(getSelectableControlA11yState('checkbox', false, CITY_LOCATION_CONSENT)).toEqual({
      role: 'checkbox', 'aria-checked': 'false', 'aria-label': CITY_LOCATION_CONSENT,
    })
    expect(getSelectableControlA11yState('toggle', true, '咖啡')).toEqual({
      'aria-pressed': 'true', 'aria-label': '咖啡',
    })
  })

  it('wires every production uni-button root for explicit keyboard activation', () => {
    const activationControls = extractOpeningTags(profileTemplateSource)
      .filter(tag => tag.includes('activateControl('))

    expect(profileTemplateSource.match(/tabindex="0"/gu)?.length || 0).toBeGreaterThanOrEqual(7)
    expect(activationControls.length).toBeGreaterThanOrEqual(7)
    for (const control of activationControls) {
      expect(control).toContain('@keydown.enter.prevent.stop="activateControl(')
      expect(control).toContain('@keydown.space.prevent.stop="activateControl(')
    }
    expect(profileTemplateSource).toContain('role="switch"')
    expect(profileTemplateSource).toContain(':aria-disabled="!canSave"')
  })

  it('offers controlled district and marker selection without requiring browser geolocation', () => {
    const marker = openingTagForClass(profileTemplateSource, 'button', 'fmp-marker-option')

    expect(profileTemplateSource).toContain('aria-label="选择区县"')
    expect(profileTemplateSource).toContain('data-location-action="select-controlled-marker"')
    expect(profileTemplateSource).toContain('确认使用本次位置')
    expect(marker).toContain('type="button"')
    expect(marker).toContain('tabindex="0"')
    expect(marker).toContain('@click="selectControlledMarker(marker)"')
    expect(marker).toContain(
      '@keydown.enter.prevent.stop="activateControl($event, () => selectControlledMarker(marker))"',
    )
    expect(marker).toContain(
      '@keydown.space.prevent.stop="activateControl($event, () => selectControlledMarker(marker))"',
    )
    expect(marker).not.toContain('@tap=')
    expect(profileTemplateSource).toMatch(
      /function activateControl\([\s\S]*?handleAccessibleActivation\([\s\S]*?\{ disabled \},?\s*\)[\s\S]*?\n\}/u,
    )
    const activateControlBlock = profileTemplateSource.match(
      /function activateControl\([\s\S]*?\n\}/u,
    )?.[0] ?? ''
    expect(activateControlBlock).not.toContain('selfOnly')
  })

  it('invalidates a confirmed precise candidate after its label changes and clears manual highlight before location assist', () => {
    expect(profileTemplateSource).toContain('@input="handlePreciseMarkerLabelInput"')
    expect(profileTemplateSource).toMatch(/function handlePreciseMarkerLabelInput\(\)[\s\S]*setLocationPrecision\(form, 'PRECISE'\)[\s\S]*selectedMarkerId\.value = ''/u)
    expect(profileTemplateSource).toContain('@click="locateOnceFromPage"')
    expect(profileTemplateSource).toMatch(/async function locateOnceFromPage\(\)[\s\S]*selectedMarkerId\.value = ''[\s\S]*await locateOnceFromActions\(\)/u)
  })

  it('keeps district and marker controls at the 44 CSS pixel H5 touch-target baseline', () => {
    expect(profileTemplateSource).toMatch(/\.fmp-district-option\s*\{[\s\S]*min-height: 88rpx;/u)
    expect(profileTemplateSource).toMatch(/\.fmp-marker-option\s*\{[\s\S]*min-height: 88rpx;/u)
  })

  it('wires city popup focus entry, Escape close and focus restoration through one controller', () => {
    expect(profileTemplateSource).toContain('id="food-map-city-trigger"')
    expect(profileTemplateSource).toContain('id="food-map-city-close"')
    expect(profileTemplateSource).toContain('@keydown.esc.prevent="handleCityDialogEscape"')
    expect(profileTemplateSource).toContain('@close="closeCityPicker"')
    expect(profileTemplateSource).toContain('cityPickerFocus.open')
    expect(profileTemplateSource).toContain('cityPickerFocus.close')
  })

  it('constrains city dialog Tab and Shift+Tab through the same focus controller', () => {
    const dialog = openingTagForClass(profileTemplateSource, 'view', 'fmp-city-dialog')

    expect(CITY_DIALOG_ID).toBe('food-map-city-dialog')
    expect(dialog).toContain(`id="${CITY_DIALOG_ID}"`)
    expect(dialog).toContain('@keydown.tab="handleCityDialogTab"')
    expect(profileTemplateSource).toContain(
      'resolveFocusableElements: () => resolveH5FocusableElements(CITY_DIALOG_ID)',
    )
    expect(profileTemplateSource).toContain('resolveActiveElement: resolveH5ActiveElement')
    expect(profileTemplateSource).toContain('resolveShiftKey: h5ShiftKeyTracker.isShiftPressed')
    expect(profileTemplateSource).toMatch(
      /function handleCityDialogTab\([\s\S]*?cityPickerFocus\.handleTab\(event\)/u,
    )
    expect(profileTemplateSource).toContain('h5ShiftKeyTracker.dispose()')
  })
})

describe('food-map profile text contrast', () => {
  type Rgb = number[]

  const variablesSource = readFileSync(resolve(__dirname, '../../styles/variables.scss'), 'utf8')
  const globalSource = readFileSync(resolve(__dirname, '../../styles/global.scss'), 'utf8')

  function hexToRgb(hex: string): Rgb {
    const value = hex.replace('#', '')
    return [0, 2, 4].map(index => Number.parseInt(value.slice(index, index + 2), 16))
  }

  function scssColor(name: string): Rgb {
    const hex = variablesSource.match(new RegExp(`\\$${name}: (#[0-9a-fA-F]{6});`, 'u'))?.[1]
    expect(hex, `variables.scss 缺少 $${name}`).toBeTruthy()
    return hexToRgb(hex || '#000000')
  }

  function blendOver(top: Rgb, alpha: number, bottom: Rgb): Rgb {
    return top.map((channel, index) => alpha * channel + (1 - alpha) * bottom[index])
  }

  function relativeLuminance([red, green, blue]: Rgb): number {
    const linear = (channel: number) => {
      const scaled = channel / 255
      return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
  }

  function contrastRatio(foreground: Rgb, background: Rgb): number {
    const lighter = Math.max(relativeLuminance(foreground), relativeLuminance(background))
    const darker = Math.min(relativeLuminance(foreground), relativeLuminance(background))
    return (lighter + 0.05) / (darker + 0.05)
  }

  function parseRgbaStops(source: string) {
    return [...source.matchAll(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/gu)].map(match => ({
      color: [Number(match[1]), Number(match[2]), Number(match[3])],
      alpha: Number(match[4]),
    }))
  }

  function darkest(candidates: Rgb[]): Rgb {
    return candidates.reduce((worst, candidate) => (
      relativeLuminance(candidate) < relativeLuminance(worst) ? candidate : worst
    ))
  }

  function globalBackgroundLayers() {
    return parseRgbaStops(globalSource.match(/\$ym-global-bg:[\s\S]*?;/u)?.[0] || '')
  }

  /** 页面背景来自 global.scss $ym-global-bg 多层渐变：穷举每层是否覆盖，取最深合成。 */
  function worstPageBackground(): Rgb {
    const layers = globalBackgroundLayers()
    let candidates: Rgb[] = [darkest([scssColor('ym-bg'), scssColor('ym-bg-soft')])]
    for (let index = layers.length - 1; index >= 0; index -= 1) {
      const layer = layers[index]
      candidates = candidates.concat(
        candidates.map(candidate => blendOver(layer.color, layer.alpha, candidate)),
      )
    }
    return darkest(candidates)
  }

  const privacyStops = parseRgbaStops(profileTemplateSource.match(/\.fmp-privacy\s*\{[^}]*\}/u)?.[0] || '')
  const pageStyleBlock = profileTemplateSource.match(/\.fmp-page\s*\{[\s\S]*?\}/u)?.[0] || ''
  const textSub = pageStyleBlock.match(/--ym-text-sub:\s*(#[0-9a-f]{6});/u)?.[1] || ''
  const textLight = pageStyleBlock.match(/--ym-text-light:\s*(#[0-9a-f]{6});/u)?.[1] || ''

  it('overrides both auxiliary text variables in the page root scope', () => {
    expect(textSub).toBeTruthy()
    expect(textLight).toBeTruthy()
    expect(privacyStops.length).toBeGreaterThanOrEqual(1)
    expect(globalBackgroundLayers().length).toBeGreaterThanOrEqual(1)
  })

  it.each([
    ['the paper card background', () => scssColor('ym-paper')],
    ['the worst page gradient composite', () => worstPageBackground()],
    ['the selected option primary-light background', () => scssColor('ym-primary-light')],
    ['the worst privacy card gradient composite', () => darkest(
      privacyStops.map(stop => blendOver(stop.color, stop.alpha, worstPageBackground())),
    )],
    ['a white popup background', () => hexToRgb('#ffffff')],
  ])('keeps both auxiliary text colors at or above 4.5:1 on %s', (_name, resolveBackground) => {
    const background = resolveBackground()
    for (const foreground of [textSub, textLight]) {
      expect(contrastRatio(hexToRgb(foreground), background)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it.each([
    ['.fmp-state-desc', 'ym-text-sub'],
    ['.fmp-section-hint', 'ym-text-light'],
    ['.fmp-opt-desc', 'ym-text-sub'],
    ['.fmp-chip', 'ym-text-sub'],
    ['.fmp-count', 'ym-text-light'],
    ['.fmp-visible-desc', 'ym-text-sub'],
    ['.fmp-privacy-body', 'ym-text-sub'],
    ['.fmp-district-option', 'ym-text-sub'],
    ['.fmp-marker-option', 'ym-text-sub'],
  ])('renders %s with the deepened var(--%s)', (selector, variable) => {
    const pattern = new RegExp(
      `${selector.replace('.', '\\.')}[^{]*\\{[^}]*color: var\\(--${variable}\\)`,
      'u',
    )
    expect(profileTemplateSource).toMatch(pattern)
  })
})

describe('food-map profile keyboard and focus runtime', () => {
  it('activates once when uni normalizes target and currentTarget into equal but distinct objects', () => {
    const action = vi.fn()
    const target = { id: 'normalized-uni-button', dataset: { control: 'visibility' } }
    const currentTarget = { id: 'normalized-uni-button', dataset: { control: 'visibility' } }
    const event = {
      key: ' ',
      target,
      currentTarget,
      preventDefault: vi.fn(),
    }
    const activateControl = (
      normalizedEvent: typeof event,
      normalizedAction: () => void,
      disabled = false,
    ) => handleAccessibleActivation(normalizedEvent, normalizedAction, { disabled })

    expect(target).not.toBe(currentTarget)
    expect(target).toEqual(currentTarget)
    expect(activateControl(event, action)).toBe(true)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(action).toHaveBeenCalledTimes(1)
  })

  it.each(['Enter', ' '])('activates %j once and prevents its default keyboard behavior', (key) => {
    const action = vi.fn()
    const root = {}
    const event = { key, target: root, currentTarget: root, preventDefault: vi.fn() }

    expect(handleAccessibleActivation(event, action, { selfOnly: true })).toBe(true)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(action).toHaveBeenCalledTimes(1)
  })

  it('ignores non-activation keys even when they originate at the focusable root', () => {
    const action = vi.fn()
    const root = {}
    const event = {
      key: 'Escape',
      target: root,
      currentTarget: root,
      preventDefault: vi.fn(),
    }

    expect(handleAccessibleActivation(event, action, { selfOnly: true })).toBe(false)
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(action).not.toHaveBeenCalled()
  })

  it('does not toggle a disabled switch or a key event bubbled from its child control', () => {
    const action = vi.fn()
    const root = {}
    const child = {}
    const disabledEvent = { key: 'Enter', target: root, currentTarget: root, preventDefault: vi.fn() }
    const childEvent = { key: ' ', target: child, currentTarget: root, preventDefault: vi.fn() }

    expect(handleAccessibleActivation(disabledEvent, action, { disabled: true, selfOnly: true })).toBe(false)
    expect(handleAccessibleActivation(childEvent, action, { selfOnly: true })).toBe(false)
    expect(action).not.toHaveBeenCalled()
  })

  it.each([
    ['Tab from the last control', false, 1, 0],
    ['Shift+Tab from the first control', true, 0, 1],
  ] as const)('wraps %s using the actual active element when uni normalizes event.target', (
    _case,
    shiftKey,
    activeIndex,
    destinationIndex,
  ) => {
    const controls = [
      { id: 'dialog-first', focus: vi.fn() },
      { id: 'dialog-last', focus: vi.fn() },
    ]
    const controller = createDialogFocusController({
      setOpen: () => {},
      nextTick: async () => {},
      resolveElement: () => null,
      resolveFocusableElements: () => controls,
      resolveActiveElement: () => controls[activeIndex],
      entryId: 'dialog-first',
      triggerId: 'dialog-trigger',
    })
    const event = {
      key: 'Tab',
      shiftKey,
      target: { id: controls[activeIndex].id },
      currentTarget: { id: 'dialog' },
      preventDefault: vi.fn(),
    }

    controller.handleTab(event)

    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(controls[destinationIndex].focus).toHaveBeenCalledTimes(1)
    expect(controls[activeIndex].focus).not.toHaveBeenCalled()
  })

  it('wraps to the last control when uni omits shiftKey and the dependency resolves Shift as pressed', () => {
    const first = { id: 'dialog-first', focus: vi.fn() }
    const last = { id: 'dialog-last', focus: vi.fn() }
    const controller = createDialogFocusController({
      setOpen: () => {},
      nextTick: async () => {},
      resolveElement: () => null,
      resolveFocusableElements: () => [first, last],
      resolveActiveElement: () => first,
      resolveShiftKey: () => true,
      entryId: 'dialog-first',
      triggerId: 'dialog-trigger',
    })
    const event = {
      key: 'Tab',
      target: { id: first.id },
      currentTarget: { id: 'dialog' },
      preventDefault: vi.fn(),
    }

    controller.handleTab(event)

    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(last.focus).toHaveBeenCalledTimes(1)
    expect(first.focus).not.toHaveBeenCalled()
  })

  it('focuses the selected city on open, closes on request and restores the trigger focus', async () => {
    const focused: string[] = []
    let open = false
    const elements = new Map([
      [CITY_TRIGGER_ID, { focus: () => focused.push(CITY_TRIGGER_ID) }],
      [CITY_CLOSE_ID, { focus: () => focused.push(CITY_CLOSE_ID) }],
      [cityOptionId('310100'), { focus: () => focused.push(cityOptionId('310100')) }],
    ])
    const focus = createCityPickerFocusController({
      setOpen: (value) => { open = value },
      nextTick: async () => {},
      resolveElement: (id) => elements.get(id) || null,
    })

    await focus.open('310100')
    expect(open).toBe(true)
    expect(focused).toEqual([cityOptionId('310100')])

    await focus.close()
    expect(open).toBe(false)
    expect(focused).toEqual([cityOptionId('310100'), CITY_TRIGGER_ID])
  })

  it('routes Escape through close and restores trigger focus', async () => {
    const triggerFocus = vi.fn()
    let open = true
    const focus = createCityPickerFocusController({
      setOpen: (value) => { open = value },
      nextTick: async () => {},
      resolveElement: (id) => id === CITY_TRIGGER_ID ? { focus: triggerFocus } : null,
    })
    const event = { key: 'Escape', preventDefault: vi.fn() }

    await expect(handleDialogEscape(event, focus.close)).resolves.toBe(true)

    expect(open).toBe(false)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(triggerFocus).toHaveBeenCalledTimes(1)
  })

  it('falls back to focusing the close control when the selected city is unavailable', async () => {
    const closeFocus = vi.fn()
    const focus = createCityPickerFocusController({
      setOpen: vi.fn(),
      nextTick: async () => {},
      resolveElement: (id) => id === CITY_CLOSE_ID ? { focus: closeFocus } : null,
    })

    await focus.open('missing')

    expect(closeFocus).toHaveBeenCalledTimes(1)
  })

  it('contains Tab focus at both ends of the city dialog without handling other keys', () => {
    const first = { focus: vi.fn() }
    const middle = { focus: vi.fn() }
    const last = { focus: vi.fn() }
    const focus = createCityPickerFocusController({
      setOpen: vi.fn(),
      nextTick: async () => {},
      resolveElement: () => null,
      resolveFocusableElements: () => [first, middle, last],
    })
    const forward = { key: 'Tab', target: last, preventDefault: vi.fn() }
    const backward = {
      key: 'Tab',
      shiftKey: true,
      target: first,
      preventDefault: vi.fn(),
    }
    const inside = { key: 'Tab', target: middle, preventDefault: vi.fn() }
    const otherKey = { key: 'Escape', target: last, preventDefault: vi.fn() }

    expect(focus.handleTab(forward)).toBe(true)
    expect(forward.preventDefault).toHaveBeenCalledOnce()
    expect(first.focus).toHaveBeenCalledOnce()

    expect(focus.handleTab(backward)).toBe(true)
    expect(backward.preventDefault).toHaveBeenCalledOnce()
    expect(last.focus).toHaveBeenCalledOnce()

    expect(focus.handleTab(inside)).toBe(false)
    expect(inside.preventDefault).not.toHaveBeenCalled()
    expect(focus.handleTab(otherKey)).toBe(false)
    expect(otherKey.preventDefault).not.toHaveBeenCalled()
    expect(middle.focus).not.toHaveBeenCalled()
  })

  it('wraps the city dialog with the tracked active element and Shift state when uni normalizes the event', () => {
    const first = { focus: vi.fn() }
    const last = { focus: vi.fn() }
    const focus = createCityPickerFocusController({
      setOpen: vi.fn(),
      nextTick: async () => {},
      resolveElement: () => null,
      resolveFocusableElements: () => [first, last],
      resolveActiveElement: () => first,
      resolveShiftKey: () => true,
    })
    const event = {
      key: 'Tab',
      target: { id: 'normalized-city-dialog' },
      currentTarget: { id: 'normalized-city-dialog' },
      preventDefault: vi.fn(),
    }

    expect(focus.handleTab(event)).toBe(true)
    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(last.focus).toHaveBeenCalledOnce()
    expect(first.focus).not.toHaveBeenCalled()
  })

  it('leaves city dialog Tab to the browser when no focusable controls resolve', () => {
    const focus = createCityPickerFocusController({
      setOpen: vi.fn(),
      nextTick: async () => {},
      resolveElement: () => null,
    })
    const event = { key: 'Tab', target: {}, preventDefault: vi.fn() }

    expect(focus.handleTab(event)).toBe(false)
    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  it('moves focus into a generic dialog and restores its trigger on close', async () => {
    const focused: string[] = []
    let open = false
    const focus = createDialogFocusController({
      setOpen: value => { open = value },
      nextTick: async () => {},
      entryId: 'dialog-close',
      triggerId: 'dialog-trigger',
      resolveElement: id => ({ focus: () => focused.push(id) }),
    })

    await focus.open()
    expect(open).toBe(true)
    expect(focused).toEqual(['dialog-close'])

    await focus.close()
    expect(open).toBe(false)
    expect(focused).toEqual(['dialog-close', 'dialog-trigger'])
  })

  it('restores an override trigger for the current open and keeps the default for the next open', async () => {
    const focused: string[] = []
    const focus = createDialogFocusController({
      setOpen: vi.fn(),
      nextTick: async () => {},
      entryId: 'dialog-close',
      triggerId: 'default-trigger',
      resolveElement: id => ({ focus: () => focused.push(id) }),
    })

    await focus.open('secondary-trigger')
    await focus.close()
    await focus.open()
    await focus.close()

    expect(focused).toEqual([
      'dialog-close',
      'secondary-trigger',
      'dialog-close',
      'default-trigger',
    ])
  })

  it('routes a generic dialog Escape through its controller close and restores the trigger', async () => {
    const triggerFocus = vi.fn()
    const setOpen = vi.fn()
    const focus = createDialogFocusController({
      setOpen,
      nextTick: async () => {},
      entryId: 'dialog-close',
      triggerId: 'dialog-trigger',
      resolveElement: id => id === 'dialog-trigger' ? { focus: triggerFocus } : null,
    })
    const event = { key: 'Escape', preventDefault: vi.fn() }

    await expect(handleDialogEscape(event, focus.close)).resolves.toBe(true)

    expect(setOpen).toHaveBeenCalledWith(false)
    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(triggerFocus).toHaveBeenCalledOnce()
  })

  it('contains Tab focus at both ends of a generic dialog without handling other keys', () => {
    const first = { focus: vi.fn() }
    const middle = { focus: vi.fn() }
    const last = { focus: vi.fn() }
    const focus = createDialogFocusController({
      setOpen: vi.fn(),
      nextTick: async () => {},
      entryId: 'dialog-close',
      triggerId: 'dialog-trigger',
      resolveElement: () => null,
      resolveFocusableElements: () => [first, middle, last],
    })
    const forward = { key: 'Tab', target: last, preventDefault: vi.fn() }
    const backward = {
      key: 'Tab',
      shiftKey: true,
      target: first,
      preventDefault: vi.fn(),
    }
    const inside = { key: 'Tab', target: middle, preventDefault: vi.fn() }
    const otherKey = { key: 'Enter', target: last, preventDefault: vi.fn() }

    expect(focus.handleTab(forward)).toBe(true)
    expect(forward.preventDefault).toHaveBeenCalledOnce()
    expect(first.focus).toHaveBeenCalledOnce()

    expect(focus.handleTab(backward)).toBe(true)
    expect(backward.preventDefault).toHaveBeenCalledOnce()
    expect(last.focus).toHaveBeenCalledOnce()

    expect(focus.handleTab(inside)).toBe(false)
    expect(inside.preventDefault).not.toHaveBeenCalled()
    expect(focus.handleTab(otherKey)).toBe(false)
    expect(otherKey.preventDefault).not.toHaveBeenCalled()
    expect(middle.focus).not.toHaveBeenCalled()
  })

  it('returns only explicitly visible and enabled H5 focus targets', () => {
    const root = document.createElement('div')
    root.id = 'focus-filter-root'
    const visibleButton = document.createElement('button')
    const visibleInput = document.createElement('input')
    const visibleUniButton = document.createElement('uni-button')
    visibleUniButton.setAttribute('tabindex', '0')
    const disabledButton = document.createElement('button')
    disabledButton.disabled = true
    const disabledUniButton = document.createElement('uni-button')
    disabledUniButton.setAttribute('tabindex', '0')
    disabledUniButton.setAttribute('disabled', '')
    const ariaDisabledUniButton = document.createElement('uni-button')
    ariaDisabledUniButton.setAttribute('tabindex', '0')
    ariaDisabledUniButton.setAttribute('aria-disabled', 'true')
    const hiddenUniButton = document.createElement('uni-button')
    hiddenUniButton.setAttribute('tabindex', '0')
    hiddenUniButton.setAttribute('hidden', '')
    const ariaHiddenButton = document.createElement('button')
    ariaHiddenButton.setAttribute('aria-hidden', 'true')
    const hiddenInput = document.createElement('input')
    hiddenInput.type = 'hidden'
    const displayNoneButton = document.createElement('button')
    displayNoneButton.style.display = 'none'
    const visibilityHiddenButton = document.createElement('button')
    visibilityHiddenButton.style.visibility = 'hidden'
    const hiddenAncestor = document.createElement('div')
    hiddenAncestor.setAttribute('aria-hidden', 'true')
    const hiddenDescendant = document.createElement('button')
    hiddenAncestor.append(hiddenDescendant)
    root.append(
      visibleButton,
      visibleInput,
      visibleUniButton,
      disabledButton,
      disabledUniButton,
      ariaDisabledUniButton,
      hiddenUniButton,
      ariaHiddenButton,
      hiddenInput,
      displayNoneButton,
      visibilityHiddenButton,
      hiddenAncestor,
    )
    document.body.append(root)

    try {
      expect(resolveH5FocusableElements(root.id)).toEqual([
        visibleButton,
        visibleInput,
        visibleUniButton,
      ])
    } finally {
      root.remove()
    }
  })
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

function controllerDependencies(overrides: Record<string, unknown> = {}) {
  return {
    getProfile: vi.fn(async () => profile),
    getOptions: vi.fn(async () => options),
    listCities: vi.fn(async () => [city]),
    updateProfile: vi.fn(async () => profile),
    updateVisibility: vi.fn(async () => ({ ...profile, visible: false })),
    ...overrides,
  }
}

describe('food-map profile production controller', () => {
  it('keeps all dependencies gated after failure and makes a real retry ready', async () => {
    const dependencies = controllerDependencies({
      getProfile: vi.fn()
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValueOnce(profile),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)

    await expect(controller.load(draft)).resolves.toBe(false)
    expect(controller.ready.value).toBe(false)
    expect(controller.error.value).toBe('暂时无法加载蹭饭资料，请稍后重试')

    await expect(controller.load(draft)).resolves.toBe(true)
    expect(controller.ready.value).toBe(true)
    expect(draft.cityCode).toBe('310100')
  })

  it('keeps an empty controlled city catalog gated with an explicit retryable error', async () => {
    const dependencies = controllerDependencies({
      listCities: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([city]),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)

    await expect(controller.load(draft)).resolves.toBe(false)

    expect(controller.ready.value).toBe(false)
    expect(controller.cities.value).toEqual([])
    expect(controller.error.value).toBe('暂未开放城市')

    await expect(controller.load(draft)).resolves.toBe(true)
    expect(controller.ready.value).toBe(true)
    expect(controller.error.value).toBe('')
  })

  it('ignores a first batch that finishes after retry and never overwrites the newer edit', async () => {
    const oldProfile = deferred<MyFoodMapProfile>()
    const oldOptions = deferred<FoodMapOptions>()
    const oldCities = deferred<CityCatalogItem[]>()
    const dependencies = controllerDependencies({
      getProfile: vi.fn().mockReturnValueOnce(oldProfile.promise).mockResolvedValueOnce({ ...profile, message: '新批次' }),
      getOptions: vi.fn().mockReturnValueOnce(oldOptions.promise).mockResolvedValueOnce(options),
      listCities: vi.fn().mockReturnValueOnce(oldCities.promise).mockResolvedValueOnce([city]),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)

    const first = controller.load(draft)
    await controller.load(draft)
    draft.message = '用户在新批次后的编辑'
    oldProfile.resolve({ ...profile, message: '迟到旧批次' })
    oldOptions.resolve(options)
    oldCities.resolve([city])
    await first

    expect(controller.profile.value?.message).toBe('新批次')
    expect(draft.message).toBe('用户在新批次后的编辑')
  })

  it('invalidates a pending load on dispose without writing controller refs or draft', async () => {
    const pendingProfile = deferred<MyFoodMapProfile>()
    const pendingOptions = deferred<FoodMapOptions>()
    const pendingCities = deferred<CityCatalogItem[]>()
    const dependencies = controllerDependencies({
      getProfile: vi.fn(() => pendingProfile.promise),
      getOptions: vi.fn(() => pendingOptions.promise),
      listCities: vi.fn(() => pendingCities.promise),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    const loading = controller.load(draft)

    controller.dispose()
    pendingProfile.resolve(profile)
    pendingOptions.resolve(options)
    pendingCities.resolve([city])
    await loading

    expect(controller.profile.value).toBeNull()
    expect(controller.options.value).toBeNull()
    expect(controller.cities.value).toEqual([])
    expect(controller.error.value).toBe('')
    expect(draft).toEqual(createFoodMapProfileDraft(null))
  })

  it('does not send PUT when current privacy confirmation is required but absent', async () => {
    const dependencies = controllerDependencies({
      getProfile: vi.fn(async () => ({ ...profile, visible: false, locationPrecision: 'CITY' })),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.visible = true

    const result = await controller.save(draft, false)

    expect(result).toEqual({ ok: false, error: '请确认蹭饭地图隐私说明' })
    expect(dependencies.updateProfile).not.toHaveBeenCalled()
    expect(dependencies.updateVisibility).not.toHaveBeenCalled()
  })

  it('closes through visibility PATCH and keeps stored precision, position and moderation response', async () => {
    const hidden = { ...profile, visible: false, moderationStatus: 'HIDDEN' as const }
    const dependencies = controllerDependencies({
      getProfile: vi.fn().mockResolvedValueOnce(profile).mockResolvedValueOnce(hidden),
      updateVisibility: vi.fn(async () => hidden),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.visible = false

    const result = await controller.save(draft, false)

    expect(result.ok).toBe(true)
    expect(dependencies.updateVisibility).toHaveBeenCalledWith(false)
    expect(dependencies.updateProfile).not.toHaveBeenCalled()
    expect(controller.profile.value).toMatchObject({
      visible: false,
      locationPrecision: 'PRECISE',
      locationLat: 31.2,
      locationLng: 121.4,
      moderationStatus: 'HIDDEN',
    })
    expect(draft.locationPrecision).toBe('PRECISE')
  })

  it('keeps other draft edits unsaved when visibility PATCH only closes the stored profile', async () => {
    const dependencies = controllerDependencies({
      getProfile: vi.fn()
        .mockResolvedValueOnce(profile)
        .mockResolvedValueOnce({ ...profile, visible: false }),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.message = '关闭后仍待保存的新留言'
    draft.visible = false

    const result = await controller.save(draft, false)

    expect(result).toEqual({ ok: true, dirty: true })
    expect(controller.profile.value?.message).toBe('周末可约')
    expect(controller.profile.value?.visible).toBe(false)
    expect(draft.message).toBe('关闭后仍待保存的新留言')
  })

  it('uses the authoritative refresh as baseline without overwriting edits made during the request', async () => {
    const pending = deferred<MyFoodMapProfile>()
    const cityProfile = { ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null }
    const dependencies = controllerDependencies({
      getProfile: vi.fn()
        .mockResolvedValueOnce(cityProfile)
        .mockResolvedValueOnce({ ...cityProfile, message: '提交快照' }),
      updateProfile: vi.fn(() => pending.promise),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.message = '提交快照'

    const saving = controller.save(draft, true)
    draft.message = '请求期间的新编辑'
    pending.resolve({ ...cityProfile, message: '提交快照' })

    await expect(saving).resolves.toEqual({ ok: true, dirty: true })
    expect(controller.profile.value?.message).toBe('提交快照')
    expect(draft.message).toBe('请求期间的新编辑')
  })

  it('keeps the draft and baseline after save failure and deduplicates a pending save', async () => {
    const pending = deferred<MyFoodMapProfile>()
    const cityProfile = { ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null }
    const dependencies = controllerDependencies({
      getProfile: vi.fn(async () => cityProfile),
      updateProfile: vi.fn(() => pending.promise),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.message = '保留的草稿'

    const first = controller.save(draft, true)
    await expect(controller.save(draft, true)).resolves.toEqual({ ok: false, error: '正在保存，请稍候' })
    expect(dependencies.updateProfile).toHaveBeenCalledTimes(1)
    pending.reject(new Error('network'))
    await expect(first).resolves.toEqual({ ok: false, error: '保存资料失败，请稍后重试' })
    expect(draft.message).toBe('保留的草稿')
    expect(controller.profile.value?.message).toBe('周末可约')
  })

  it('serializes a pending mutation through load and reconciles success authoritatively', async () => {
    const pendingMutation = deferred<MyFoodMapProfile>()
    const cityProfile = {
      ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null,
    }
    const reconciled = { ...cityProfile, message: '服务端权威结果' }
    const dependencies = controllerDependencies({
      getProfile: vi.fn()
        .mockResolvedValueOnce(cityProfile)
        .mockResolvedValueOnce(reconciled),
      updateProfile: vi.fn(() => pendingMutation.promise),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.message = '保存 A'
    const saveA = controller.save(draft, true)

    await expect(controller.load(draft)).resolves.toBe(false)
    draft.message = '请求期间用户新编辑'
    await expect(controller.save(draft, true)).resolves.toEqual({
      ok: false, error: '正在保存，请稍候',
    })
    expect(dependencies.updateProfile).toHaveBeenCalledTimes(1)
    expect(dependencies.getProfile).toHaveBeenCalledTimes(1)
    expect(controller.saving.value).toBe(true)

    pendingMutation.resolve({ ...cityProfile, message: '非权威 mutation response' })
    await expect(saveA).resolves.toEqual({ ok: true, dirty: true })

    expect(dependencies.getProfile).toHaveBeenCalledTimes(2)
    expect(controller.profile.value).toEqual(reconciled)
    expect(draft.message).toBe('请求期间用户新编辑')
    expect(controller.saving.value).toBe(false)
  })

  it('reconciles a rejected mutation without allowing a second PUT or overwriting edits', async () => {
    const pendingMutation = deferred<MyFoodMapProfile>()
    const cityProfile = {
      ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null,
    }
    const reconciled = { ...cityProfile, message: '服务端可能已写入 A' }
    const dependencies = controllerDependencies({
      getProfile: vi.fn()
        .mockResolvedValueOnce(cityProfile)
        .mockResolvedValueOnce(reconciled),
      updateProfile: vi.fn(() => pendingMutation.promise),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.message = '保存 A'
    const saveA = controller.save(draft, true)

    await expect(controller.load(draft)).resolves.toBe(false)
    draft.message = '未保存的 B'
    await expect(controller.save(draft, true)).resolves.toEqual({
      ok: false, error: '正在保存，请稍候',
    })
    pendingMutation.reject(new Error('network outcome unknown'))
    await expect(saveA).resolves.toEqual({ ok: false, error: '保存资料失败，请稍后重试' })

    expect(dependencies.updateProfile).toHaveBeenCalledTimes(1)
    expect(dependencies.getProfile).toHaveBeenCalledTimes(2)
    expect(controller.profile.value).toEqual(reconciled)
    expect(draft.message).toBe('未保存的 B')
    expect(controller.saving.value).toBe(false)
  })

  it.each([
    ['rejected', new Error('GET failed')],
    ['malformed', { unexpected: true }],
  ])('releases the mutation lock when authoritative GET is %s and allows a retry load', async (_, failedGet) => {
    const cityProfile = {
      ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null,
    }
    const refreshed = { ...cityProfile, message: '重试后权威资料' }
    const getProfile = vi.fn()
      .mockResolvedValueOnce(cityProfile)
      .mockImplementationOnce(() => failedGet instanceof Error
        ? Promise.reject(failedGet)
        : Promise.resolve(failedGet))
      .mockResolvedValueOnce(refreshed)
    const dependencies = controllerDependencies({ getProfile })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)
    draft.message = '已提交的草稿'

    await expect(controller.save(draft, true)).resolves.toEqual({
      ok: false, error: '资料已提交，但暂时无法刷新，请稍后重试',
    })
    expect(controller.profile.value).toEqual(cityProfile)
    expect(draft.message).toBe('已提交的草稿')
    expect(controller.saving.value).toBe(false)
    expect(controller.error.value).toBe('资料已提交，但暂时无法刷新，请稍后重试')

    await expect(controller.load(draft)).resolves.toBe(true)
    expect(controller.profile.value).toEqual(refreshed)
    expect(controller.error.value).toBe('')
  })

  it('shows the exact additional disclosure only for DISTRICT and PRECISE', () => {
    expect(PRECISE_LOCATION_DISCLOSURE).toBe(
      '开启精确地址后，已验证同学可以在地图上看到你选定的位置点。系统不会持续获取你的实时定位；当前位置辅助仅在你主动点击时用于本次填充，可随时关闭或调整精度。',
    )
  })
})

function mountProfilePageActions({
  active = true,
  loadedProfile = profile,
  locate = vi.fn(async () => { throw new Error('location denied') }),
  confirmExit = true,
  updateProfile,
  profileRequest,
  deferModal = false,
  getProfile,
}: {
  active?: boolean
  loadedProfile?: MyFoodMapProfile
  locate?: () => Promise<LocatedAddress>
  confirmExit?: boolean
  updateProfile?: () => Promise<MyFoodMapProfile>
  profileRequest?: Promise<MyFoodMapProfile>
  deferModal?: boolean
  getProfile?: () => Promise<unknown>
} = {}) {
  const dependencies = controllerDependencies({
    getProfile: vi.fn(getProfile || (async () => profileRequest ? await profileRequest : loadedProfile)),
    ...(updateProfile ? { updateProfile: vi.fn(updateProfile) } : {}),
    updateVisibility: vi.fn(async () => ({ ...loadedProfile, visible: false })),
  })
  const controller = createFoodMapProfileController(dependencies)
  const form = reactive(createFoodMapProfileDraft(null))
  const consentChecked = ref(false)
  const canSave = computed(() => controller.ready.value
    && !controller.loading.value
    && !controller.saving.value)
  const initializePageAccess = vi.fn(async (loader: () => void | Promise<void>) => {
    if (!active) return false
    await loader()
    return true
  })
  const showToast = vi.fn()
  let modalSuccess: ((result: { confirm: boolean }) => void | Promise<void>) | null = null
  const showModal = vi.fn((modal: { success: (result: { confirm: boolean }) => void | Promise<void> }) => {
    if (deferModal) {
      modalSuccess = modal.success
      return
    }
    void modal.success({ confirm: confirmExit })
  })

  let actions!: ReturnType<typeof useFoodMapProfilePageActions>
  const wrapper = mount(defineComponent({
    setup() {
      actions = useFoodMapProfilePageActions({
        controller,
        form,
        consentChecked,
        canSave,
        cityCatalog: controller.cities,
        initializePageAccess,
        locateCurrentAddress: locate,
        formatLocationError: () => '定位失败，请手动选择地址',
        showToast,
        showModal,
      })
      return () => h('div', [
        h('button', { 'data-action': 'locate', onClick: actions.locateOnce }, '定位'),
        h('button', { 'data-action': 'save', onClick: actions.onSave }, '保存'),
        h('button', { 'data-action': 'exit', onClick: actions.onExit }, '退出'),
        h('button', {
          'data-action': 'consent',
          ...getSelectableControlA11yState(
            'checkbox', consentChecked.value, CITY_LOCATION_CONSENT,
          ),
        }, CITY_LOCATION_CONSENT),
      ])
    },
  }))

  return {
    wrapper,
    dependencies,
    controller,
    form,
    consentChecked,
    initializePageAccess,
    showToast,
    actions,
    confirmDeferredModal: async () => {
      await modalSuccess?.({ confirm: true })
    },
  }
}

describe('food-map profile mounted page glue', () => {
  it('does not request options, cities or profile when ACTIVE access is denied', async () => {
    const page = mountProfilePageActions({ active: false })
    await flushPromises()

    expect(page.initializePageAccess).toHaveBeenCalledTimes(1)
    expect(page.dependencies.getProfile).not.toHaveBeenCalled()
    expect(page.dependencies.getOptions).not.toHaveBeenCalled()
    expect(page.dependencies.listCities).not.toHaveBeenCalled()
  })

  it('mounts the same checkbox accessibility contract used by the production page', async () => {
    const page = mountProfilePageActions()
    await flushPromises()

    const consent = page.wrapper.get('[data-action="consent"]')
    expect(consent.element.tagName).toBe('BUTTON')
    expect(consent.attributes()).toMatchObject({
      role: 'checkbox',
      'aria-checked': 'false',
      'aria-label': CITY_LOCATION_CONSENT,
    })
  })

  it('keeps visibility and confirmation unchanged when one-time location fails', async () => {
    const page = mountProfilePageActions({
      loadedProfile: { ...profile, visible: false },
    })
    await flushPromises()
    page.form.locationPrecision = 'PRECISE'
    const before = {
      visible: page.form.visible,
      locationConfirmed: page.form.locationConfirmed,
    }

    await page.wrapper.get('[data-action="locate"]').trigger('click')
    await flushPromises()

    expect({
      visible: page.form.visible,
      locationConfirmed: page.form.locationConfirmed,
    }).toEqual(before)
  })

  it('confirms exit through visibility PATCH instead of profile PUT', async () => {
    const page = mountProfilePageActions()
    await flushPromises()

    await page.wrapper.get('[data-action="exit"]').trigger('click')
    await flushPromises()

    expect(page.dependencies.updateVisibility).toHaveBeenCalledWith(false)
    expect(page.dependencies.updateProfile).not.toHaveBeenCalled()
  })

  it('does not PUT when the mounted page refuses missing privacy confirmation', async () => {
    const cityProfile = {
      ...profile,
      visible: false,
      locationPrecision: 'CITY' as const,
      locationLat: null,
      locationLng: null,
    }
    const page = mountProfilePageActions({ loadedProfile: cityProfile })
    await flushPromises()
    page.form.visible = true

    await page.wrapper.get('[data-action="save"]').trigger('click')
    await flushPromises()

    expect(page.dependencies.updateProfile).not.toHaveBeenCalled()
    expect(page.showToast).toHaveBeenCalledWith({
      title: '请确认蹭饭地图隐私说明',
      icon: 'none',
    })
  })

  it('reports authoritative GET failure without showing a false save success toast', async () => {
    const cityProfile = {
      ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null,
    }
    const getProfile = vi.fn()
      .mockResolvedValueOnce(cityProfile)
      .mockRejectedValueOnce(new Error('GET failed'))
    const page = mountProfilePageActions({ getProfile })
    await flushPromises()

    await page.wrapper.get('[data-action="save"]').trigger('click')
    await flushPromises()

    expect(page.showToast).toHaveBeenCalledWith({
      title: '资料已提交，但暂时无法刷新，请稍后重试',
      icon: 'none',
    })
    expect(page.showToast).not.toHaveBeenCalledWith({ title: '保存成功', icon: 'success' })
  })

  it('does not write page state when a pending initial load resolves after unmount', async () => {
    const pending = deferred<MyFoodMapProfile>()
    const page = mountProfilePageActions({ profileRequest: pending.promise })
    const initialDraft = { ...page.form, foodTags: [...page.form.foodTags] }

    page.wrapper.unmount()
    pending.resolve(profile)
    await flushPromises()

    expect(page.form).toEqual(initialDraft)
    expect(page.consentChecked.value).toBe(false)
    expect(page.showToast).not.toHaveBeenCalled()
    expect(page.controller.profile.value).toBeNull()
  })

  it('does not report a pending initial load rejection after unmount', async () => {
    const pending = deferred<MyFoodMapProfile>()
    const page = mountProfilePageActions({ profileRequest: pending.promise })

    page.wrapper.unmount()
    pending.reject(new Error('network'))
    await flushPromises()

    expect(page.controller.error.value).toBe('')
    expect(page.showToast).not.toHaveBeenCalled()
    expect(page.form).toEqual(createFoodMapProfileDraft(null))
  })

  it('does not apply or finish a pending location after unmount', async () => {
    const pending = deferred<LocatedAddress>()
    const page = mountProfilePageActions({
      locate: () => pending.promise,
      loadedProfile: { ...profile, visible: false },
    })
    await flushPromises()
    page.form.locationPrecision = 'PRECISE'
    await page.wrapper.get('[data-action="locate"]').trigger('click')
    expect(page.actions.locating.value).toBe(true)

    page.wrapper.unmount()
    pending.resolve({
      source: 'amap',
      longitude: 121.5,
      latitude: 31.2,
      formattedAddress: '上海市浦东新区',
      address: {
        province: '上海市', provinceCode: '310000', city: '上海市',
        cityCode: '310100', cityAdcode: '310100', district: '浦东新区', districtCode: '310115',
      },
    })
    await flushPromises()

    expect(page.form.locationText).toBeUndefined()
    expect(page.form.locationConfirmed).toBe(false)
    expect(page.form.visible).toBe(false)
    expect(page.actions.locating.value).toBe(true)
    expect(page.showToast).not.toHaveBeenCalled()
  })

  it('does not toast or release locating when a pending location rejects after unmount', async () => {
    const pending = deferred<LocatedAddress>()
    const page = mountProfilePageActions({ locate: () => pending.promise })
    await flushPromises()
    page.form.locationPrecision = 'PRECISE'
    await page.wrapper.get('[data-action="locate"]').trigger('click')

    page.wrapper.unmount()
    pending.reject(new Error('permission denied'))
    await flushPromises()

    expect(page.actions.locating.value).toBe(true)
    expect(page.showToast).not.toHaveBeenCalled()
  })

  it('does not toast or rewrite consent when a pending save settles after unmount', async () => {
    const pending = deferred<MyFoodMapProfile>()
    const cityProfile = {
      ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null,
    }
    const page = mountProfilePageActions({
      loadedProfile: cityProfile,
      updateProfile: () => pending.promise,
    })
    await flushPromises()
    page.consentChecked.value = true
    await page.wrapper.get('[data-action="save"]').trigger('click')

    page.wrapper.unmount()
    pending.resolve({ ...cityProfile, message: '已写服务端' })
    await flushPromises()

    expect(page.consentChecked.value).toBe(true)
    expect(page.showToast).not.toHaveBeenCalled()
    expect(page.controller.profile.value).toEqual(cityProfile)
    expect(page.dependencies.getProfile).toHaveBeenCalledTimes(1)
  })

  it('does not reconcile or report a pending save rejection after unmount', async () => {
    const pending = deferred<MyFoodMapProfile>()
    const cityProfile = {
      ...profile, locationPrecision: 'CITY' as const, locationLat: null, locationLng: null,
    }
    const page = mountProfilePageActions({
      loadedProfile: cityProfile,
      updateProfile: () => pending.promise,
    })
    await flushPromises()
    await page.wrapper.get('[data-action="save"]').trigger('click')

    page.wrapper.unmount()
    pending.reject(new Error('network'))
    await flushPromises()

    expect(page.showToast).not.toHaveBeenCalled()
    expect(page.controller.error.value).toBe('')
    expect(page.dependencies.getProfile).toHaveBeenCalledTimes(1)
  })

  it('ignores a deferred exit modal callback after unmount', async () => {
    const page = mountProfilePageActions({ deferModal: true })
    await flushPromises()
    await page.wrapper.get('[data-action="exit"]').trigger('click')

    page.wrapper.unmount()
    await page.confirmDeferredModal()
    await flushPromises()

    expect(page.form.visible).toBe(true)
    expect(page.dependencies.updateVisibility).not.toHaveBeenCalled()
    expect(page.dependencies.updateProfile).not.toHaveBeenCalled()
  })
})
