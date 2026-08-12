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
  buildFoodMapProfilePayload,
  confirmLocatedPosition,
  createFoodMapProfileDraft,
  hasValidFoodMapOptions,
  profileLocationSummary,
  publicLocationPrivacyLabel,
  needsPrivacyConfirmation,
  resolveLocatedCityCode,
  setLocationPrecision,
} from './profile-runtime'
import type { CityCatalogItem, DistrictCatalogItem, FoodMapOptions, MyFoodMapProfile } from '@/types'
import type { LocatedAddress } from '@/platform/location'
import { findAddressByCityCode } from '@/components/ym-address-cascade/address-data'
import {
  commitConfirmedLocation,
  createLocationEditCoordinator,
  locationEditFingerprint,
} from '@/modules/food-map/location-edit'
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
const district: DistrictCatalogItem = {
  cityCode: '310100',
  cityName: '上海',
  districtCode: '310115',
  districtName: '浦东新区',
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

describe('food-map controlled location summary', () => {
  it('distinguishes a saved position from a confirmed unsaved candidate without address text', () => {
    const base = {
      city: '上海',
      district: '浦东新区',
      precision: 'PRECISE' as const,
      locationLng: '121.4737',
      locationLat: '31.2304',
      locationConfirmed: false,
    }

    expect(profileLocationSummary({ ...base, hasCandidate: false }))
      .toContain('已保存精确标记点')
    expect(profileLocationSummary({
      ...base, hasCandidate: true, locationConfirmed: true,
    })).toContain('本次精确标记点已确认 · 尚未保存')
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
    expect(buildFoodMapProfilePayload(enabling, { ...profile, visible: false }, options, [city], [district], false))
      .toEqual({ ok: false, error: '请确认蹭饭地图隐私说明' })

  })

  it('accepts only controlled cities and backend-provided statuses and tags', () => {
    const draft = createFoodMapProfileDraft(profile)
    setLocationPrecision(draft, 'CITY')
    draft.availabilityStatus = 'UNKNOWN' as never
    expect(buildFoodMapProfilePayload(draft, profile, options, [city], [district], true)).toEqual({
      ok: false,
      error: '请选择有效的约饭状态',
    })
    draft.availabilityStatus = 'OPEN_TO_MEET'
    draft.foodTags = ['UNKNOWN' as never]
    expect(buildFoodMapProfilePayload(draft, profile, options, [city], [district], true)).toEqual({
      ok: false,
      error: '请选择有效的地图标签',
    })
    draft.foodTags = []
    draft.cityCode = 'free-text-city'
    expect(buildFoodMapProfilePayload(draft, profile, options, [city], [district], true)).toEqual({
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
      [district],
      true,
    )).not.toThrow()
    expect(buildFoodMapProfilePayload(
      draft,
      profile,
      { ...options, availabilityStatuses: null, foodTags: null } as never,
      [city],
      [district],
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
      cityCode: '310100',
      districtCode: '310115',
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

  it('uses the shared real point picker and removes the simulated marker grid', () => {
    expect(profileTemplateSource).toContain('aria-label="选择区县"')
    expect(profileTemplateSource).toContain('<YmMapPointPicker')
    expect(profileTemplateSource).toContain('@confirm="handlePointConfirm"')
    expect(profileTemplateSource).not.toContain('markerOptions')
    expect(profileTemplateSource).not.toContain('selectControlledMarker')
    expect(profileTemplateSource).not.toContain('buildControlledLocationSelection')
    expect(profileTemplateSource).not.toContain('fmp-marker-grid')
  })

  it('revokes confirmation when the precise marker label changes', () => {
    expect(profileTemplateSource).toContain('@input="handlePreciseMarkerLabelInput"')
    expect(profileTemplateSource).toMatch(
      /function handlePreciseMarkerLabelInput\(\)[\s\S]*form\.locationConfirmed = false/u,
    )
    expect(profileTemplateSource).toContain('@click="locateOnceFromPage"')
  })

  it('keeps controlled district controls at the 44 CSS pixel H5 touch-target baseline', () => {
    expect(profileTemplateSource).toMatch(/\.fmp-district-option\s*\{[\s\S]*min-height: 88rpx;/u)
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
    listDistricts: vi.fn(async () => [district]),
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
  districts = [district],
  districtLoaded = true,
  activeDistrictCityCode = '310100',
}: {
  active?: boolean
  loadedProfile?: MyFoodMapProfile
  locate?: () => Promise<LocatedAddress>
  confirmExit?: boolean
  updateProfile?: () => Promise<MyFoodMapProfile>
  profileRequest?: Promise<MyFoodMapProfile>
  deferModal?: boolean
  getProfile?: () => Promise<unknown>
  districts?: DistrictCatalogItem[]
  districtLoaded?: boolean
  activeDistrictCityCode?: string | null
} = {}) {
  const dependencies = controllerDependencies({
    getProfile: vi.fn(getProfile || (async () => profileRequest ? await profileRequest : loadedProfile)),
    listDistricts: vi.fn(async () => districts),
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
  const locationCoordinator = createLocationEditCoordinator(
    () => locationEditFingerprint(form),
  )
  const districtLoadedState = ref(districtLoaded)
  const activeDistrictCityCodeState = ref(activeDistrictCityCode)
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
        districtCatalog: controller.districts,
        districtLoaded: districtLoadedState,
        activeDistrictCityCode: activeDistrictCityCodeState,
        locationCoordinator,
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
    locationCoordinator,
    districtLoaded: districtLoadedState,
    activeDistrictCityCode: activeDistrictCityCodeState,
    confirmDeferredModal: async () => {
      await modalSuccess?.({ confirm: true })
    },
  }
}

describe('food-map profile controlled district loading', () => {
  it.each(['DISTRICT', 'PRECISE'] as const)(
    'loads the current CITY profile district catalog when upgrading directly to %s',
    async (precision) => {
      const cityProfile = {
        ...profile,
        districtCode: null,
        locationLat: null,
        locationLng: null,
        locationText: null,
        locationPrecision: 'CITY' as const,
      }
      const dependencies = controllerDependencies({
        getProfile: vi.fn(async () => cityProfile),
      })
      const controller = createFoodMapProfileController(dependencies)
      const draft = createFoodMapProfileDraft(null)

      await expect(controller.load(draft)).resolves.toBe(true)
      expect(dependencies.listDistricts).not.toHaveBeenCalled()

      await expect(controller.ensureDistrictsForPrecision(draft.cityCode, precision))
        .resolves.toBe(true)

      expect(dependencies.listDistricts).toHaveBeenCalledOnce()
      expect(dependencies.listDistricts).toHaveBeenCalledWith('310100')
      expect(controller.districts.value).toEqual([district])
      expect(controller.activeDistrictCityCode.value).toBe('310100')
    },
  )

  it('keeps a failed direct upgrade retryable through the same current city', async () => {
    const cityProfile = {
      ...profile,
      districtCode: null,
      locationLat: null,
      locationLng: null,
      locationText: null,
      locationPrecision: 'CITY' as const,
    }
    const dependencies = controllerDependencies({
      getProfile: vi.fn(async () => cityProfile),
      listDistricts: vi.fn()
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValueOnce([district]),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)

    await expect(controller.ensureDistrictsForPrecision(draft.cityCode, 'DISTRICT'))
      .resolves.toBe(false)
    expect(controller.districtError.value).toBe('暂时无法加载区县目录，请稍后重试')
    expect(controller.districts.value).toEqual([])

    await expect(controller.ensureDistrictsForPrecision(draft.cityCode, 'DISTRICT'))
      .resolves.toBe(true)
    expect(dependencies.listDistricts).toHaveBeenCalledTimes(2)
    expect(controller.districts.value).toEqual([district])
  })

  it('drops a direct-upgrade district response that arrives after switching back to CITY', async () => {
    const pendingDistricts = deferred<unknown>()
    const cityProfile = {
      ...profile,
      districtCode: null,
      locationLat: null,
      locationLng: null,
      locationText: null,
      locationPrecision: 'CITY' as const,
    }
    const dependencies = controllerDependencies({
      getProfile: vi.fn(async () => cityProfile),
      listDistricts: vi.fn(() => pendingDistricts.promise),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)
    await controller.load(draft)

    const upgrade = controller.ensureDistrictsForPrecision(draft.cityCode, 'PRECISE')
    expect(controller.districtLoading.value).toBe(true)
    await expect(controller.ensureDistrictsForPrecision(draft.cityCode, 'CITY'))
      .resolves.toBe(true)
    expect(controller.districtLoading.value).toBe(false)

    pendingDistricts.resolve([district])
    await expect(upgrade).resolves.toBe(false)
    expect(controller.districts.value).toEqual([])
    expect(controller.activeDistrictCityCode.value).toBeNull()
    expect(controller.districtError.value).toBe('')
  })

  it('loads the saved city district catalog without fabricating a district choice', async () => {
    const dependencies = controllerDependencies()
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)

    await expect(controller.load(draft)).resolves.toBe(true)

    expect(dependencies.listDistricts).toHaveBeenCalledWith('310100')
    expect(controller.districts.value).toEqual([district])
    expect(draft.districtCode).toBe('310115')
  })

  it('keeps a saved PRECISE profile gated until its district dependency retries successfully', async () => {
    const dependencies = controllerDependencies({
      listDistricts: vi.fn()
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValueOnce([district]),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)

    await expect(controller.load(draft)).resolves.toBe(false)
    expect(controller.ready.value).toBe(false)
    expect(controller.error.value).toBe('暂时无法加载区县目录，请稍后重试')
    expect(draft).toEqual(createFoodMapProfileDraft(null))
    await expect(controller.save(draft, true)).resolves.toMatchObject({ ok: false })

    await expect(controller.load(draft)).resolves.toBe(true)
    expect(controller.ready.value).toBe(true)
    expect(draft.districtCode).toBe('310115')
  })

  it('rejects a saved non-CITY district missing from the current controlled directory', async () => {
    const dependencies = controllerDependencies({
      listDistricts: vi.fn(async () => [{
        ...district,
        districtCode: '310106',
        districtName: '静安区',
      }]),
    })
    const controller = createFoodMapProfileController(dependencies)
    const draft = createFoodMapProfileDraft(null)

    await expect(controller.load(draft)).resolves.toBe(false)
    expect(controller.ready.value).toBe(false)
    expect(controller.error.value).toBe('已保存区县不在当前开放目录中，请重新选择')
    expect(draft).toEqual(createFoodMapProfileDraft(null))
  })

  it('ignores an older district response and exposes strict parser errors', async () => {
    const first = deferred<unknown>()
    const dependencies = controllerDependencies({
      listDistricts: vi.fn()
        .mockImplementationOnce(() => first.promise)
        .mockResolvedValueOnce([district])
        .mockResolvedValueOnce([{ ...district, cityCode: '440100' }]),
    })
    const controller = createFoodMapProfileController(dependencies)

    const older = controller.loadDistricts('310100')
    await expect(controller.loadDistricts('310100')).resolves.toBe(true)
    first.resolve([])
    await expect(older).resolves.toBe(false)
    expect(controller.districts.value).toEqual([district])

    await expect(controller.loadDistricts('310100')).resolves.toBe(false)
    expect(controller.districts.value).toEqual([])
    expect(controller.districtError.value).toBe('区县目录数据无效，请稍后重试')

    await expect(controller.loadDistricts('invalid')).resolves.toBe(false)
    expect(controller.districtLoading.value).toBe(false)
    expect(controller.districts.value).toEqual([])
    expect(controller.districtError.value).toBe('城市编码无效，请重新选择城市')
  })
})

describe('food-map profile mounted page glue', () => {
  it('wires precision upgrades, retry, and loading gates to the controlled district lifecycle', () => {
    expect(profileTemplateSource).toContain('async function changePrecision(')
    expect(profileTemplateSource).toContain('ensureDistrictsForPrecision(form.cityCode, precision)')
    expect(profileTemplateSource).toContain('@click="retryDistrictsForPrecision"')
    expect(profileTemplateSource).toContain('重新加载区县')
    expect(profileTemplateSource).toContain(':disabled="locating || districtLoading"')
    expect(profileTemplateSource).toContain('&& !districtLoading.value')
  })

  it('uses one strict location-assistance gate for native, aria, keyboard and click behavior', () => {
    const locateButton = extractOpeningTags(profileTemplateSource, 'wd-button')
      .find(tag => tag.includes('@click="locateOnceFromPage"')) || ''

    expect(locateButton).toContain(':disabled="locationAssistanceDisabled"')
    expect(locateButton).toContain(':aria-disabled="locationAssistanceDisabled"')
    expect(locateButton).toContain(
      'activateControl($event, locateOnceFromPage, locationAssistanceDisabled)',
    )
    expect(profileTemplateSource).toMatch(
      /async function locateOnceFromPage\(\)[\s\S]*if \(locationAssistanceDisabled\.value\) return/u,
    )
    expect(profileTemplateSource).toMatch(
      /const pointPickerReady = computed\([\s\S]*districtLoaded\.value[\s\S]*activeDistrictCityCode\.value === form\.cityCode/u,
    )
  })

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

  it('does not call location when the selected non-CITY district is not controlled', async () => {
    const locate = vi.fn(async () => { throw new Error('must not run') })
    const page = mountProfilePageActions({ locate })
    await flushPromises()
    page.form.locationPrecision = 'DISTRICT'
    page.form.districtCode = '310106'

    await page.wrapper.get('[data-action="locate"]').trigger('click')
    await flushPromises()

    expect(locate).not.toHaveBeenCalled()
    expect(page.showToast).toHaveBeenCalledWith({
      title: '请先选择受支持的城市与区县',
      icon: 'none',
    })
  })

  it.each([
    ['the district catalog is not loaded', false, '310100'],
    ['another city catalog is active', true, '110100'],
  ])('does not call location when %s', async (_scenario, districtLoaded, activeDistrictCityCode) => {
    const locate = vi.fn(async () => ({
      source: 'amap' as const,
      longitude: 121.5,
      latitude: 31.2,
      formattedAddress: '上海市浦东新区',
      address: {
        province: '上海市', provinceCode: '310000', city: '上海市',
        cityCode: '310100', cityAdcode: '310100', district: '浦东新区', districtCode: '310115',
      },
    }))
    const page = mountProfilePageActions({ locate, districtLoaded, activeDistrictCityCode })
    await flushPromises()
    page.form.locationPrecision = 'DISTRICT'

    await page.actions.locateOnce()

    expect(locate).not.toHaveBeenCalled()
    expect(page.showToast).toHaveBeenCalledWith({
      title: '请先选择受支持的城市与区县',
      icon: 'none',
    })
  })

  it('finishes locating and revokes consent after a successful exact-district location', async () => {
    const locate = vi.fn(async () => ({
      source: 'amap' as const,
      longitude: 121.5,
      latitude: 31.2,
      formattedAddress: '上海市浦东新区',
      address: {
        province: '上海市', provinceCode: '310000', city: '上海市',
        cityCode: '310100', cityAdcode: '310100', district: '浦东新区', districtCode: '310115',
      },
    }))
    const page = mountProfilePageActions({
      locate,
    })
    await flushPromises()
    page.form.locationPrecision = 'DISTRICT'
    page.consentChecked.value = true

    await page.wrapper.get('[data-action="locate"]').trigger('click')
    await flushPromises()

    expect(locate).toHaveBeenCalledOnce()
    expect(page.actions.locating.value).toBe(false)
    expect(page.consentChecked.value).toBe(false)
    expect(page.form).toMatchObject({
      districtCode: '310115',
      locationLng: 121.5,
      locationLat: 31.2,
      locationConfirmed: false,
    })
  })

  it('rejects a supported district that differs from the district selected at request start', async () => {
    const otherDistrict: DistrictCatalogItem = {
      ...district,
      districtCode: '310106',
      districtName: '静安区',
    }
    const page = mountProfilePageActions({
      districts: [district, otherDistrict],
      locate: vi.fn(async () => ({
        source: 'amap' as const,
        longitude: 121.45,
        latitude: 31.23,
        formattedAddress: '上海市静安区',
        address: {
          province: '上海市', provinceCode: '310000', city: '上海市',
          cityCode: '310100', cityAdcode: '310100', district: '静安区', districtCode: '310106',
        },
      })),
    })
    await flushPromises()
    page.form.locationPrecision = 'DISTRICT'
    const before = { ...page.form, foodTags: [...page.form.foodTags] }

    await page.wrapper.get('[data-action="locate"]').trigger('click')
    await flushPromises()

    expect(page.form).toEqual(before)
    expect(page.actions.locating.value).toBe(false)
    expect(page.showToast).toHaveBeenCalledWith({
      title: '定位结果与所选城市或区县不一致，请重新选择',
      icon: 'none',
    })
  })

  it('revokes consent when explicitly confirming a located position', async () => {
    const page = mountProfilePageActions()
    await flushPromises()
    page.form.locationPrecision = 'DISTRICT'
    page.form.locationLng = 121.5
    page.form.locationLat = 31.2
    page.form.locationConfirmed = false
    page.consentChecked.value = true

    page.actions.confirmLocation()

    expect(page.form.locationConfirmed).toBe(true)
    expect(page.consentChecked.value).toBe(false)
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

    expect(page.form.locationLat).toBe(31.2)
    expect(page.form.locationLng).toBe(121.4)
    expect(page.form.locationConfirmed).toBe(false)
    expect(page.form.visible).toBe(false)
    expect(page.actions.locating.value).toBe(true)
    expect(page.showToast).not.toHaveBeenCalled()
  })

  it('drops a pending location after a newer map point is confirmed', async () => {
    const pending = deferred<LocatedAddress>()
    const page = mountProfilePageActions({ locate: () => pending.promise })
    await flushPromises()
    page.form.locationPrecision = 'PRECISE'
    page.form.markerLabel = '新确认点'
    await page.wrapper.get('[data-action="locate"]').trigger('click')

    expect(commitConfirmedLocation(page.form, {
      longitude: 121.61,
      latitude: 31.31,
      address: {
        province: '上海市',
        provinceCode: '310000',
        city: '上海市',
        cityCode: '310100',
        cityAdcode: '310100',
        district: '浦东新区',
        districtCode: '310115',
      },
    })).toEqual({ ok: true })
    page.locationCoordinator.invalidate()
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

    expect(page.form).toMatchObject({
      locationLng: 121.61,
      locationLat: 31.31,
      locationConfirmed: true,
    })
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
