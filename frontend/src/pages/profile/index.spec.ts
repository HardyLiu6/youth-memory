import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const pageSource = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')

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

function openingTagForClass(tagName: string, className: string) {
  const openingTags = extractOpeningTags(pageSource, tagName)
  return openingTags.find(tag => (
    new RegExp(`\\sclass="[^"]*\\b${className}\\b[^"]*"`, 'u').test(tag)
  )) ?? ''
}

function openingTagForId(id: string) {
  return extractOpeningTags(pageSource).find(tag => (
    new RegExp(`\\bid="${id}"`, 'u').test(tag)
  )) ?? ''
}

function expectH5FocusableButton(
  openingTag: string,
  clickBinding: string,
  activationExpression: string,
) {
  expect(openingTag).toMatch(/^<button\b/u)
  expect(openingTag).toContain('type="button"')
  expect(openingTag).toContain('tabindex="0"')
  expect(openingTag).toContain(clickBinding)
  expect(openingTag).toContain(`@keydown.enter.prevent.stop="${activationExpression}"`)
  expect(openingTag).toContain(`@keydown.space.prevent.stop="${activationExpression}"`)
}

function hexToRgb(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16)
  return {
    red: (value >> 16) & 0xff,
    green: (value >> 8) & 0xff,
    blue: value & 0xff,
  }
}

function relativeLuminance(hex: string) {
  const { red, green, blue } = hexToRgb(hex)
  const channels = [red, green, blue].map((channel) => {
    const normalized = channel / 255
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

function contrastRatio(foreground: string, background: string) {
  const lighter = Math.max(relativeLuminance(foreground), relativeLuminance(background))
  const darker = Math.min(relativeLuminance(foreground), relativeLuminance(background))
  return (lighter + 0.05) / (darker + 0.05)
}

/** 将半透明前景色按 alpha 叠加到不透明底色上，得到用户实际看到的等效背景色。 */
function blendHex(foreground: string, alpha: number, background: string) {
  const fg = hexToRgb(foreground)
  const bg = hexToRgb(background)
  const channel = (f: number, b: number) => Math.round(f * alpha + b * (1 - alpha))
  const value = (channel(fg.red, bg.red) << 16)
    | (channel(fg.green, bg.green) << 8)
    | channel(fg.blue, bg.blue)
  return `#${value.toString(16).padStart(6, '0')}`
}

function styleRule(selector: string) {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  // 锚定行首，避免命中脚本区同名属性访问（如 submissionSnapshot.dirty）
  return pageSource.match(new RegExp(`\\n${escapedSelector}[^{}]*\\{([^{}]*)\\}`, 'u'))?.[1] ?? ''
}

function colorToken(name: string) {
  return pageSource.match(new RegExp(`--ym-${name}:\\s*(#[0-9a-f]{6})`, 'iu'))?.[1] ?? ''
}

function focusVisibleRule(selector: string) {
  const selectorIndex = pageSource.indexOf(`${selector}:focus-visible`)
  if (selectorIndex < 0) return ''

  const openingBraceIndex = pageSource.indexOf('{', selectorIndex)
  if (openingBraceIndex < 0) return ''

  const closingBraceIndex = pageSource.indexOf('}', openingBraceIndex)
  if (closingBraceIndex < 0) return ''

  return pageSource.slice(openingBraceIndex + 1, closingBraceIndex)
}

function sourceBetween(start: string, end: string) {
  const startIndex = pageSource.indexOf(start)
  const endIndex = pageSource.indexOf(end, startIndex + start.length)
  if (startIndex < 0 || endIndex < 0) return ''
  return pageSource.slice(startIndex, endIndex)
}

function functionBlock(name: string) {
  const start = pageSource.indexOf(`function ${name}(`)
  if (start < 0) return ''
  const nextFunction = pageSource.indexOf('\nfunction ', start + name.length + 10)
  return pageSource.slice(start, nextFunction < 0 ? pageSource.length : nextFunction)
}

describe('profile center design implementation', () => {
  it('rebuilds the real profile center around the double-column editor design', () => {
    expect(pageSource).toContain('class="profile-center-shell"')
    expect(pageSource).toContain('class="sidebar"')
    expect(pageSource).toContain(':data-nav="item.key"')
    expect(pageSource).toContain("key: 'card' as PaneKey")
    expect(pageSource).toContain("key: 'foodmap' as PaneKey")
    expect(pageSource).toContain('本机名片预览')
    expect(pageSource).toContain('蹭饭资料')
    expect(pageSource).toContain('联系方式')
    expect(pageSource).toContain('系统设置')
  })

  it('links the reserved system settings item to the standalone settings page', () => {
    const settingsEntry = openingTagForClass('button', 'settings-entry')

    expect(pageSource).toContain("from '@/utils/navigation'")
    expect(pageSource).toContain('navigateToSettings')
    expect(settingsEntry).toContain('class="nav-item settings-entry"')
    expectH5FocusableButton(
      settingsEntry,
      '@click="openSettings"',
      'activateProfileControl($event, openSettings)',
    )
    expect(settingsEntry).not.toContain('@tap=')
    expect(pageSource).toContain('function openSettings()')
    expect(pageSource).not.toContain('nav-item disabled')
    expect(pageSource).not.toContain('即将独立设计')
  })

  it('uses H5 focusable button semantics for every desktop sidebar module', () => {
    const moduleEntry = openingTagForClass('button', 'nav-item')

    expect(moduleEntry).toContain('v-for="item in navItems"')
    expect(moduleEntry).toContain('class="nav-item"')
    expect(moduleEntry).toContain('activePane === item.key')
    expect(moduleEntry).toMatch(/:aria-(?:current|pressed)=/u)
    expectH5FocusableButton(
      moduleEntry,
      '@click="setPane(item.key)"',
      'activateProfileControl($event, () => setPane(item.key))',
    )
    expect(moduleEntry).not.toContain('@tap=')
  })

  it('offers a topbar dashboard shortcut to avoid profile/settings loops', () => {
    expect(pageSource).toContain('navigateToDashboard')
    expect(pageSource).toContain('@tap="goDashboard"')
    expect(pageSource).toContain('<text>回主页</text>')
    expect(pageSource).toContain('function goDashboard()')
    expect(pageSource).toContain('navigateToDashboard()')
  })

  it('keeps the mobile profile navigation operable after text-only resize reflow', () => {
    expect(pageSource).toContain('role="button"')
    expect(pageSource).toContain(':aria-pressed="activePane === item.key"')
    expect(pageSource).toContain('@keydown.enter.prevent="setPane(item.key)"')
    expect(pageSource).toContain('@keydown.space.prevent="setPane(item.key)"')
    expect(pageSource).toMatch(/@media \(max-width: 860px\)[\s\S]*\.topbar \{[\s\S]*height: auto;[\s\S]*min-height: 50px;[\s\S]*flex-wrap: wrap;/u)
    expect(pageSource).toMatch(/\.mn-item \{[\s\S]*min-height: 44px;/u)
    expect(pageSource).toContain('.mn-item:focus-visible')
  })

  it('uses the personal homepage design as the public preview surface', () => {
    expect(pageSource).toContain('class="preview-overlay show"')
    expect(pageSource).toContain('这是同学看到的公开主页')
    expect(pageSource).toContain('class="profile-stage preview-stage"')
    expect(pageSource).toContain('class="public-hero"')
    expect(pageSource).toContain('class="public-tabs"')
  })

  it('derives the preview hero real-name badge from the same show flag as the other surfaces', () => {
    const previewBadge = openingTagForClass('text', 'real-name-badge')

    expect(previewBadge).toContain('v-if="form.showRealName && form.realName"')
    expect(pageSource).not.toContain('<text class="real-name-badge">')
  })

  it('uses shared navigation, scroll, and address components for profile editing', () => {
    expect(pageSource).toContain("import YmScrollPanel from '@/components/ym-scroll-panel/ym-scroll-panel.vue'")
    expect(pageSource).toContain("import YmAddressCascade from '@/components/ym-address-cascade/ym-address-cascade.vue'")
    expect(pageSource).toContain('<YmScrollPanel class="pane-scroll">')
    expect(pageSource).toContain('<YmAddressCascade')
    expect(pageSource).toContain(':model-value="addressValue"')
    expect(pageSource).toContain(':authoritative-revision="addressSelectionGuard.revision.value"')
    expect(pageSource).toContain('@update:model-value="onAddressChange"')
    expect(pageSource).toContain('locateCurrentAddress')
    expect(pageSource).toContain('@click="useCurrentLocation"')
    expect(pageSource).toContain('使用当前位置')
    expect(pageSource).toContain('location-assist-note')
    expect(pageSource).toContain('navigateBackOrReturnToProfileEntry')
    expect(pageSource).toContain('consumeProfileEntryTab')
    expect(pageSource).not.toContain('cascade-select')
    expect(pageSource).not.toContain('onProvincePick')
    expect(pageSource).not.toContain('onCityPick')
  })

  it('keeps engineering and fallback wording out of the user-facing center page', () => {
    expect(pageSource).not.toContain('后端接通')
    expect(pageSource).not.toContain('演示模式')
    expect(pageSource).not.toContain('mock')
    expect(pageSource).not.toContain('debug')
    expect(pageSource).not.toContain('Tweaks')
    expect(pageSource).not.toContain('设计要点')
    expect(pageSource).not.toContain('高德底图加载后替换示意图')
    expect(pageSource).not.toContain('tweaksHidden')
  })

  it('starts food-map editing from neutral server-shaped values', () => {
    expect(pageSource).toMatch(/const foodForm = reactive\(\{[\s\S]*?province: '',[\s\S]*?cityCode: '',[\s\S]*?tags: \[\] as FoodTag\[\],[\s\S]*?message: '',[\s\S]*?visible: false,/u)
    expect(pageSource).not.toContain('DEFAULT_ADDRESS_VALUE')
    expect(pageSource).not.toContain('新到上海，周末常在浦东')
  })

  it('keeps the address empty instead of fabricating one when the server city code is outside the controlled directory', () => {
    const apply = functionBlock('applyFoodMapProfile')

    expect(apply).toContain('const address = findAddressByAdcode(patch.districtCode || cityCode)')
    expect(apply).toContain("province: address?.province ?? ''")
    expect(apply).toContain("cityCode: address?.cityCode ?? ''")
    expect(apply).toContain("district: patch.districtCode ? address?.district ?? '' : ''")
    expect(apply).toContain("districtCode: patch.districtCode ? address?.districtCode ?? '' : ''")
    // 只有解析成功才走 applyAddress；解析失败时统一走空地址回填分支
    expect(apply).toContain('if (addressPatch.cityCode) applyAddress(addressPatch, false)')
    expect(apply).not.toContain('if (patch.cityCode) applyAddress')
  })

  it('uses the controlled district catalog and shared picker for manual location selection', () => {
    expect(pageSource).toContain('const selectedControlledCity = computed')
    expect(pageSource).toContain('const selectedControlledDistrict = computed')
    expect(pageSource).toContain('<YmMapPointPicker')
    expect(pageSource).toContain('@confirm="confirmPickedPoint"')
    expect(pageSource).not.toContain('buildControlledLocationSelection')
    expect(pageSource).not.toContain('const markerOptions = [')
    expect(pageSource).not.toContain('selectControlledMarker')
    expect(pageSource).toContain('createLocationEditCoordinator')
    expect(pageSource).toContain('resolveLocationPickerCenter')
    expect(pageSource).toContain('拖动地图或点击地图选择中心点')
    expect(pageSource).not.toContain('基于受控城市中心')
    expect(pageSource).toContain('districtCode: foodForm.addressDistrictCode')
    expect(pageSource).toContain('changeLocationPrecision(')
    expect(pageSource).toContain('foodForm.addressDistrictCode,')
    expect(pageSource).toContain('profileLocationCoordinator.dispose()')
    expect(pageSource).toContain('foodMapDependencies.dispose()')
    expect(pageSource).toContain("if (foodForm.locationPrecision !== 'CITY')")
    expect(pageSource).toContain('foodForm.locationConfirmed = false')
    const locate = sourceBetween(
      'async function useCurrentLocation()',
      'function onFoodMessageInput',
    )
    const requestIndex = locate.indexOf('await requestCurrentLocationForSelection(')
    const clearIndex = locate.indexOf('applyLocatedPositionForSelection(nextLocation, {')
    expect(requestIndex).toBeGreaterThan(-1)
    expect(clearIndex).toBeGreaterThan(requestIndex)
    expect(pageSource).not.toContain('const placeOptions')
    expect(pageSource).not.toContain('复旦大学（邯郸校区）')
    expect(pageSource).not.toContain('121.4737 +')
  })

  it('preflights a controlled non-CITY selection before invoking current location', () => {
    const locate = functionBlock('useCurrentLocation')
    const locateButton = openingTagForClass('button', 'locate-btn')
    expect(locateButton).toContain(':disabled="!canUseCurrentLocation"')
    expect(locateButton).toContain(':aria-disabled="!canUseCurrentLocation"')
    expect(locateButton).toContain('activateProfileControl($event, useCurrentLocation, !canUseCurrentLocation)')
    expect(pageSource).toContain('foodMapMod.districtCatalogLoaded.value')
    expect(pageSource).toContain('foodMapMod.activeDistrictCityCode.value === foodForm.cityCode')
    const guardIndex = locate.indexOf("locationAssistMessage.value = '请先选择受支持的城市与区县'")
    const requestIndex = locate.indexOf('requestCurrentLocationForSelection(')
    expect(guardIndex).toBeGreaterThan(-1)
    expect(guardIndex).toBeLessThan(requestIndex)
    expect(locate).toContain('requestCurrentLocationForSelection(')
    expect(locate.indexOf('requestCurrentLocationForSelection('))
      .toBeLessThan(locate.indexOf('const located = locationRequest.value'))
  })

  it('preserves the complete saved or candidate location until one location request succeeds', () => {
    const locate = sourceBetween(
      'async function useCurrentLocation()',
      'function onFoodMessageInput',
    )
    const requestIndex = locate.indexOf('const locationRequest = await requestCurrentLocationForSelection(')
    const successValidationIndex = locate.indexOf('if (!located.address')
    const addressValidationIndex = locate.indexOf('if (!supportedDistrict)')
    const replacementIndex = locate.indexOf('applyLocatedPositionForSelection(nextLocation, {')
    const catchIndex = locate.indexOf('} catch (error) {')
    const catchBlock = locate.slice(catchIndex)

    expect(locate).toContain('const expectedSelection = {')
    expect(locate).toContain('districtCode: foodForm.addressDistrictCode')
    expect(locate).toContain('located.address.districtCode !== expectedSelection.districtCode')
    expect(requestIndex).toBeGreaterThan(-1)
    expect(successValidationIndex).toBeGreaterThan(requestIndex)
    expect(addressValidationIndex).toBeGreaterThan(successValidationIndex)
    expect(replacementIndex).toBeGreaterThan(addressValidationIndex)
    expect(catchIndex).toBeGreaterThan(replacementIndex)
    expect(locate.slice(0, requestIndex)).not.toMatch(
      /resetLocationSelection|clearLocationCandidateVisuals|pickedPoint\.|selectedMarkerId\.value|foodForm\.(?:locationText|lng|lat|locationConfirmed)\s*=/u,
    )
    expect(catchBlock).not.toMatch(
      /resetLocationSelection|clearLocationCandidateVisuals|pickedPoint\.|selectedMarkerId\.value|foodForm\.(?:locationText|lng|lat|locationConfirmed)\s*=/u,
    )
    expect(locate.slice(replacementIndex)).toMatch(/foodForm\.lng\s*=\s*String\(nextLocation\.locationLng\)/u)
    expect(locate.slice(replacementIndex)).toMatch(/foodForm\.lat\s*=\s*String\(nextLocation\.locationLat\)/u)
    expect(locate.slice(replacementIndex)).toMatch(/foodForm\.locationConfirmed\s*=\s*false/u)
  })

  it('wires the controlled location dialog to one focus-trap controller for every close path', () => {
    const trigger = openingTagForId('profile-map-picker-trigger')
    const dialog = openingTagForId('profile-map-picker-dialog')
    const close = openingTagForId('profile-map-picker-close')
    const controller = pageSource.match(
      /const mapPickerFocus = createDialogFocusController\(\{[\s\S]*?\n\}\)/u,
    )?.[0] ?? ''

    expect(trigger).toMatch(/^<button\b/u)
    expect(trigger).toContain('type="button"')
    expect(trigger).toContain('@click="openMapPicker"')
    expect(dialog).toContain('role="dialog"')
    expect(dialog).toContain('aria-modal="true"')
    expect(dialog).toContain('@keydown.tab="handleMapDialogTab"')
    expect(dialog).toContain('@keydown.esc.prevent="handleMapDialogEscape"')
    expect(close).toMatch(/^<button\b/u)
    expect(close).toContain('type="button"')
    expect(close).toContain('@click="closeMapPicker"')
    expect(openingTagForClass('view', 'map-modal')).toContain('@click.self="closeMapPicker"')
    expect(controller).toContain('resolveFocusableElements:')
    expect(controller).toContain('entryId: PROFILE_MAP_PICKER_CLOSE_ID')
    expect(controller).toContain('triggerId: PROFILE_MAP_PICKER_TRIGGER_ID')
    expect(pageSource).toMatch(/async function openMapPicker\(\)[\s\S]*await mapPickerFocus\.open\(\)/u)
    expect(pageSource).toMatch(/function closeMapPicker\(\)[\s\S]*return mapPickerFocus\.close\(\)/u)
    expect(pageSource).toMatch(/function handleMapDialogTab\(event: AccessibleKeyboardEvent\)[\s\S]*mapPickerFocus\.handleTab\(event\)/u)
    expect(pageSource).toMatch(/function handleMapDialogEscape\(event: AccessibleKeyboardEvent\)[\s\S]*handleDialogEscape\(event, closeMapPicker\)/u)
  })

  it('makes the public preview a trapped modal and restores focus after close, mask click and Escape', () => {
    const trigger = openingTagForId('profile-preview-trigger')
    const dialog = openingTagForId('profile-preview-dialog')
    const close = openingTagForId('profile-preview-close')
    const controller = pageSource.match(
      /const previewFocus = createDialogFocusController\(\{[\s\S]*?\n\}\)/u,
    )?.[0] ?? ''

    expect(trigger).toMatch(/^<button\b/u)
    expect(trigger).toContain('type="button"')
    expect(trigger).toContain('@click="openPreview()"')
    expect(dialog).toContain('role="dialog"')
    expect(dialog).toContain('aria-modal="true"')
    expect(dialog).toContain('@keydown.tab="handlePreviewDialogTab"')
    expect(dialog).toContain('@keydown.esc.prevent="handlePreviewDialogEscape"')
    expect(openingTagForClass('view', 'preview-overlay')).toContain('@click.self="closePreview"')
    expect(close).toMatch(/^<button\b/u)
    expect(close).toContain('type="button"')
    expect(close).toContain('@click="closePreview"')
    expect(controller).toContain('resolveFocusableElements:')
    expect(controller).toContain('entryId: PROFILE_PREVIEW_CLOSE_ID')
    expect(controller).toContain('triggerId: PROFILE_PREVIEW_TRIGGER_ID')
    expect(pageSource).toMatch(
      /function openPreview\(triggerId\?: string\)[\s\S]*return previewFocus\.open\(triggerId\)/u,
    )
    expect(pageSource).toMatch(/function closePreview\(\)[\s\S]*return previewFocus\.close\(\)/u)
    expect(pageSource).toMatch(/function handlePreviewDialogTab\(event: AccessibleKeyboardEvent\)[\s\S]*previewFocus\.handleTab\(event\)/u)
    expect(pageSource).toMatch(/function handlePreviewDialogEscape\(event: AccessibleKeyboardEvent\)[\s\S]*handleDialogEscape\(event, closePreview\)/u)
  })

  it('opens the same public preview from a second H5 focusable button and restores that actual trigger', () => {
    const cardTrigger = openingTagForId('profile-card-preview-trigger')

    expect(cardTrigger).toContain('card-preview-trigger')
    expectH5FocusableButton(
      cardTrigger,
      '@click="openPreview(\'profile-card-preview-trigger\')"',
      'activateProfileControl($event, () => openPreview(\'profile-card-preview-trigger\'))',
    )
    expect(cardTrigger).not.toContain('@tap')
    expect(pageSource.match(/id="profile-card-preview-trigger"/gu)).toHaveLength(1)
    expect(pageSource).toMatch(
      /function openPreview\(triggerId\?: string\)[\s\S]*return previewFocus\.open\(triggerId\)/u,
    )
  })

  it('keeps the complete compiled-H5 button path explicitly focusable and keyboard operable', () => {
    const desktopNav = openingTagForClass('button', 'nav-item')
    const settings = openingTagForClass('button', 'settings-entry')
    const topPreview = openingTagForId('profile-preview-trigger')
    const precision = openingTagForClass('button', 'seg-btn')
    const mapTrigger = openingTagForId('profile-map-picker-trigger')
    const locate = openingTagForClass('button', 'locate-btn')
    const availability = openingTagForClass('button', 'opt-card')
    const tag = openingTagForClass('button', 'tag-opt')
    const visibility = openingTagForClass('button', 'food-map-visibility-switch')
    const consent = openingTagForClass('button', 'food-map-consent-checkbox')
    const save = openingTagForClass('button', 'profile-save-button')
    const previewClose = openingTagForId('profile-preview-close')
    const mapClose = openingTagForId('profile-map-picker-close')
    const cardPreview = openingTagForId('profile-card-preview-trigger')

    const controls = [
      [desktopNav, '@click="setPane(item.key)"', 'activateProfileControl($event, () => setPane(item.key))'],
      [settings, '@click="openSettings"', 'activateProfileControl($event, openSettings)'],
      [topPreview, '@click="openPreview()"', 'activateProfileControl($event, () => openPreview())'],
      [save, '@click.stop="saveAll"', 'activateProfileControl($event, saveAll, saveController.saving.value || !foodMapDependencies.canSave.value || !profilePageLoad.canSave.value)'],
      [precision, '@click="setPrecision(p.value)"', 'activateProfileControl($event, () => setPrecision(p.value))'],
      [mapTrigger, '@click="openMapPicker"', 'activateProfileControl($event, openMapPicker, foodForm.locationPrecision === \'CITY\')'],
      [locate, '@click="useCurrentLocation"', 'activateProfileControl($event, useCurrentLocation, !canUseCurrentLocation)'],
      [availability, '@click="setAvailabilityStatus(s.value)"', 'activateProfileControl($event, () => setAvailabilityStatus(s.value))'],
      [tag, '@click="toggleTag(tag.value)"', 'activateProfileControl($event, () => toggleTag(tag.value))'],
      [visibility, '@click="toggleFoodMapVisibility"', 'activateProfileControl($event, toggleFoodMapVisibility)'],
      [consent, '@click="toggleFoodMapConsent"', 'activateProfileControl($event, toggleFoodMapConsent)'],
      [previewClose, '@click="closePreview"', 'activateProfileControl($event, closePreview)'],
      [mapClose, '@click="closeMapPicker"', 'activateProfileControl($event, closeMapPicker)'],
      [cardPreview, '@click="openPreview(\'profile-card-preview-trigger\')"', 'activateProfileControl($event, () => openPreview(\'profile-card-preview-trigger\'))'],
    ] as const

    expect(controls).toHaveLength(14)
    for (const [control, clickBinding, activationExpression] of controls) {
      expectH5FocusableButton(control, clickBinding, activationExpression)
    }

    expect(precision).toContain(':aria-pressed="foodForm.locationPrecision === p.value"')
    expect(availability).toContain(':aria-pressed="foodForm.status === s.value"')
    expect(tag).toContain(':aria-pressed="foodForm.tags.includes(tag.value)"')
    expect(visibility).toContain('role="switch"')
    expect(visibility).toContain(':aria-checked="foodForm.visible"')
    expect(consent).toContain('role="checkbox"')
    expect(consent).toContain(':aria-checked="foodForm.consent"')
    expect(save).not.toContain('@tap')
  })

  it('suppresses Enter and Space at every key binding and lets the wrapper handle normalized uni events once', () => {
    const imports = pageSource.match(
      /import\s*\{([^}]*)\}\s*from '@\/pages\/food-map\/profile-accessibility'/u,
    )?.[1] ?? ''
    const helper = functionBlock('activateProfileControl')

    expect(imports).toContain('handleAccessibleActivation')
    expect(helper.match(/handleAccessibleActivation\(/gu)).toHaveLength(1)
    expect(helper).toContain('{ disabled }')
    expect(helper).not.toContain('selfOnly')
    expect(helper).not.toMatch(/if\s*\(\s*event\.key/u)
    expect(helper.match(/action\(\)/gu)?.length ?? 0).toBeLessThanOrEqual(1)
    expect(
      pageSource.match(/@keydown\.enter\.prevent\.stop="activateProfileControl/gu)?.length ?? 0,
    ).toBe(14)
    expect(
      pageSource.match(/@keydown\.space\.prevent\.stop="activateProfileControl/gu)?.length ?? 0,
    ).toBe(14)
    expect(pageSource).not.toContain('@keydown.enter="activateProfileControl')
    expect(pageSource).not.toContain('@keydown.space="activateProfileControl')
  })

  it('derives the public preview location precision from the current form', () => {
    const runtimeImports = pageSource.match(
      /import\s*\{([^}]*)\}\s*from '@\/pages\/food-map\/profile-runtime'/u,
    )?.[1] ?? ''
    expect(runtimeImports).toContain('publicLocationPrivacyLabel')
    expect(pageSource).toMatch(/const previewLocationPrivacyLabel = computed\(\(\) => publicLocationPrivacyLabel\(foodForm\.locationPrecision\)\)/u)
    expect(pageSource).toContain('{{ previewLocationPrivacyLabel }}')
    expect(pageSource).not.toMatch(/<text class="ts">(?:城市级位置|区级位置|精确标记点)[^<]*<\/text>/u)
  })

  it('renders food-map details in preview only while they are actually public', () => {
    const preview = sourceBetween(
      '<view v-if="previewOpen"',
      '<view v-if="mapPickerOpen"',
    )
    const publicDetails = preview.match(
      /<view\s+v-if="foodMapVisibilityState\.publiclyVisible"\s+class="food-map-preview-public"[\s\S]*?<\/view>\s*<view\s+v-else/u,
    )?.[0] ?? ''
    const privateStatus = preview.match(
      /<view\s+v-else\s+class="food-map-preview-status"[\s\S]*?<\/view>/u,
    )?.[0] ?? ''

    expect(publicDetails).toContain('{{ previewLocationPrivacyLabel }}')
    expect(publicDetails).toContain('{{ availabilityLabel }}')
    expect(publicDetails).toContain('{{ foodForm.message }}')
    expect(publicDetails).toContain('v-for="tag in foodTagLabels"')
    expect(privateStatus).toContain('{{ foodMapVisibilityState.label }}')
    expect(privateStatus).toContain('{{ foodMapVisibilityState.description }}')
    expect(privateStatus).toContain('当前没有公开蹭饭详情')
    expect(privateStatus).not.toContain('previewLocationPrivacyLabel')
    expect(privateStatus).not.toContain('availabilityLabel')
    expect(privateStatus).not.toContain('foodForm.message')
    expect(privateStatus).not.toContain('foodTagLabels')
  })

  it('uses explicit preview states for private, pending-open and governance-hidden profiles', () => {
    const privateStatus = pageSource.match(
      /<view\s+v-else\s+class="food-map-preview-status"[\s\S]*?<\/view>/u,
    )?.[0] ?? ''

    expect(privateStatus).toContain(':data-pending="foodMapVisibilityState.pending"')
    expect(privateStatus).toContain(
      ':data-visible-after-save="foodMapVisibilityState.visibleAfterSave"',
    )
    expect(privateStatus).toContain('{{ foodMapVisibilityState.label }}')
    expect(privateStatus).toContain('{{ foodMapVisibilityState.description }}')
  })

  it('passes explicit confirmation state into the controlled location summary', () => {
    const summaryCall = pageSource.match(
      /profileLocationSummary\(\{[\s\S]*?\n\}\)/u,
    )?.[0] ?? ''
    expect(summaryCall).toContain('locationConfirmed: foodForm.locationConfirmed')
    expect(summaryCall).toContain('hasCandidate: foodForm.locationPrecision')
    expect(summaryCall).not.toContain('locationText')
  })

  it('keeps normal profile text readable on both page surfaces', () => {
    const normalTextTokens = ['text-main', 'text-sub', 'text-light']
    const surfaces = ['paper', 'bg']

    for (const textToken of normalTextTokens) {
      const foreground = colorToken(textToken)
      expect(foreground, `--ym-${textToken} must be a six-digit solid color`).toMatch(/^#[0-9a-f]{6}$/iu)
      for (const surface of surfaces) {
        const background = colorToken(surface)
        expect(
          contrastRatio(foreground, background),
          `--ym-${textToken} on --ym-${surface}`,
        ).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('keeps accent-toned text readable on its real tinted surfaces', () => {
    const filmText = colorToken('film-text')
    const greenText = colorToken('campus-green-text')
    expect(filmText, '--ym-film-text must be a six-digit solid color').toMatch(/^#[0-9a-f]{6}$/iu)
    expect(greenText, '--ym-campus-green-text must be a six-digit solid color').toMatch(/^#[0-9a-f]{6}$/iu)

    // 文字选择器必须使用文本变体，而不是原始强调色
    for (const [selector, token] of [
      ['.tb-btn.ghost', '--ym-campus-green-text'],
      ['.locate-btn', '--ym-campus-green-text'],
      ['.vis-hint.on', '--ym-campus-green-text'],
      ['.ci-vis.on', '--ym-campus-green-text'],
      ['.location-assist-note.success', '--ym-campus-green-text'],
      ['.bc-chip.status', '--ym-campus-green-text'],
      ['.dirty', '--ym-film-text'],
      ['.ft-val', '--ym-film-text'],
      ['.stamp-open', '--ym-film-text'],
      ['.tag-opt.on', '--ym-film-text'],
      ['.tag ', '--ym-film-text'],
      ['.bc-chip.city', '--ym-film-text'],
    ] as const) {
      expect(styleRule(selector), `${selector} 的文字颜色应使用 ${token}`)
        .toContain(`color: var(${token})`)
    }
    // 装饰点仍使用原强调色，不受文本变体影响
    expect(styleRule('.dirty .d')).toContain('background: var(--ym-film)')

    // 按每个组合的真实背景（半透明底色叠加所在面板）实测对比度 ≥ 4.5:1
    const paper = colorToken('paper')
    const bgSoft = colorToken('bg-soft')
    const film = '#c46f3f'
    const green = '#5b7d5b'
    const greenChip = '#6f8b68'
    const topbarUnder = blendHex('#f8f5ef', 0.72, '#ece3d3')
    const cardBase = blendHex('#f8f2e8', 0.94, paper)
    const combos: Array<[string, string, string]> = [
      ['.tb-btn.ghost on bg-soft', greenText, bgSoft],
      ['.locate-btn on green tint', greenText, blendHex(green, 0.08, paper)],
      ['.vis-hint.on on paper', greenText, paper],
      ['.ci-vis.on on bg-soft', greenText, bgSoft],
      ['.location-assist-note.success on green tint', greenText, blendHex(green, 0.07, paper)],
      ['.bc-chip.status on card', greenText, blendHex(greenChip, 0.08, cardBase)],
      ['.dirty on topbar tint', filmText, blendHex(film, 0.09, topbarUnder)],
      ['.ft-val on bg-soft', filmText, bgSoft],
      ['.stamp-open on paper', filmText, paper],
      ['.tag-opt.on / .tag on film tint', filmText, blendHex(film, 0.1, paper)],
      ['.bc-chip.city on card', filmText, blendHex(film, 0.07, cardBase)],
    ]
    for (const [combo, foreground, background] of combos) {
      expect(contrastRatio(foreground, background), combo).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('uses one solid high-contrast focus ring for the complete food-map keyboard path', () => {
    const focusRing = colorToken('focus-ring')
    expect(focusRing, '--ym-focus-ring must be a six-digit solid color').toMatch(/^#[0-9a-f]{6}$/iu)
    expect(contrastRatio(focusRing, colorToken('paper'))).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(focusRing, colorToken('bg'))).toBeGreaterThanOrEqual(3)

    for (const selector of [
      '.seg-btn',
      '.opt-card',
      '.tag-opt',
      '.food-map-visibility-switch',
      '.food-map-consent-checkbox',
      '.profile-save-button',
      '.foodmap-retry-btn',
      '.foodmap-global-retry',
      '.nav-item',
      '.settings-entry',
      '.mp-btn',
      '.card-preview-trigger',
      '.avatar-upload-button',
      '.ph-close',
      '.mm-close',
    ]) {
      const rule = focusVisibleRule(selector)
      expect(rule, `${selector} needs an explicit focus-visible rule`)
        .toContain('outline: 3px solid var(--ym-focus-ring)')
      expect(rule).toMatch(/outline-offset:\s*[2-9]px/u)
    }
  })

  it('limits food map profile tags to five in copy and behavior', () => {
    expect(pageSource).toContain('const MAX_FOOD_TAGS = 5')
    expect(pageSource).toContain('标签（最多选 5 个）')
    expect(pageSource).toContain('foodForm.tags.length < MAX_FOOD_TAGS')
    expect(pageSource).toContain('最多选择 5 个标签')
    expect(pageSource).not.toContain('最多选 8 个')
    expect(pageSource).not.toContain('最多选择 8 个标签')
  })

  it('uses recognizable contact method icons instead of misleading custom marks', () => {
    expect(pageSource).toContain('data-icon="wechat-bubbles"')
    expect(pageSource).toContain('data-icon="qq-brand-logo"')
    expect(pageSource).toContain('data-icon="phone-handset"')
    expect(pageSource).toContain('data-icon="email-envelope"')
    expect(pageSource).toContain('data-icon="weibo-brand-logo"')
    expect(pageSource).toContain('data-icon="redbook-brand-logo"')
    expect(pageSource).toContain('data-icon="douyin-note"')
    expect(pageSource).toContain('data-icon="other-more"')

    expect(pageSource).not.toContain('M8 11c-2.2 0-4-1.8-4-4s1.8-4 4-4')
    expect(pageSource).not.toContain('M12 3c-2.8 0-5 2.2-5 5.5V12')
    expect(pageSource).not.toContain('M8.6 13.5l6.8 4M15.4 6.5l-6.8 4')
    expect(pageSource).not.toContain('data-icon="qq-wordmark"')
    expect(pageSource).not.toContain('data-icon="weibo-wordmark"')
    expect(pageSource).not.toContain('data-icon="redbook-book"')
  })

  it('loads every backend contact type into the matching profile editor kind', () => {
    expect(pageSource).toContain("from '@/modules/profile/profile-contract'")
    expect(pageSource).toContain('createSavedContactDraft(contact)')
    expect(pageSource).toContain('getContactTypeLabel(contact.type)')
  })

  it('starts with neutral profile and contact values and preserves server nulls as empty fields', () => {
    expect(pageSource).toContain("nickname: ''")
    expect(pageSource).toContain("realName: ''")
    expect(pageSource).toContain('graduationYear: null')
    expect(pageSource).toContain('currentCityCode: null')
    expect(pageSource).toContain('currentStatus: null')
    expect(pageSource).toContain('const contacts = reactive<ContactDraft[]>([])')
    expect(pageSource).toContain("form.nickname = profile.nickname ?? ''")
    expect(pageSource).toContain('form.graduationYear = profile.graduationYear')
    expect(pageSource).toContain("const graduationYearInput = computed(() => form.graduationYear?.toString() ?? '')")
    expect(pageSource).toContain(':value="graduationYearInput"')
    expect(pageSource).not.toContain('String(form.graduationYear)')
    expect(pageSource).not.toContain('林同学')
    expect(pageSource).not.toContain('lin_real_2026')
    expect(pageSource).not.toContain('lin@example.com')
  })

  it('never treats server contact masks as editable plaintext', () => {
    expect(pageSource).toContain('{{ contact.maskedValue }}')
    expect(pageSource).toContain("contact.value ? '已重新填写' : '已保存'")
    expect(pageSource).toContain('修改或调整公开状态时，请重新填写所有要保留的联系方式')
    expect(pageSource).not.toContain("createContact(type, contact.maskedValue || ''")
  })

  it('removes unverifiable archive numbers and view counts', () => {
    expect(pageSource).not.toContain('档案编号')
    expect(pageSource).not.toContain('已被查看')
    expect(pageSource).not.toContain('archiveNo')
    expect(pageSource).not.toContain('viewCount')
  })

  it('wires the real save action through the tested profile-page coordinator', () => {
    expect(pageSource).toContain('createProfilePageSaveController')
    expect(pageSource).toContain('return executeProfilePageSave({')
    expect(pageSource).toContain('const saveController = createProfilePageSaveController(executeSaveAll)')
    expect(pageSource).toContain(':disabled="saveController.saving.value || !foodMapDependencies.canSave.value || !profilePageLoad.canSave.value"')
    expect(pageSource).toContain(':aria-disabled="saveController.saving.value || !foodMapDependencies.canSave.value || !profilePageLoad.canSave.value"')
    expect(pageSource).toContain(':aria-busy="saveController.saving.value || profilePageLoad.loading.value || foodMapDependencies.loading.value"')
    expect(pageSource).toContain(':class="{ loading: saveController.saving.value || profilePageLoad.loading.value || foodMapDependencies.loading.value }"')
    expect(pageSource).toContain("profilePageLoad.loading.value || foodMapDependencies.loading.value ? '加载中…'")
    expect(pageSource).toContain('@click.stop="saveAll"')
    expect(pageSource).not.toContain('@tap.stop="saveAll"')
    expect(pageSource).toContain('const submissionSnapshot = {')
    expect(pageSource).toContain('dirty: { ...currentDirtySnapshot.value }')
    expect(pageSource).toContain('const foodMapDraft: FoodMapProfileDraft = {')
    expect(pageSource).toContain('foodTags: [...foodForm.tags]')
    expect(pageSource).toContain("submissionSnapshot.foodMapSave.action === 'update'")
    expect(pageSource).toContain('isSubmissionCurrent: () => countDirtyFields(')
    expect(pageSource).toContain("'本次内容已保存，新的修改尚未保存'")
    expect(pageSource).toContain('foodMapMod.loadCityCatalog()')
    expect(pageSource).toContain('resolveLocatedCityCode(value, foodMapMod.cityCatalog.value)')
    expect(pageSource).toContain('当前城市暂未开放，请重新选择')
    expect(pageSource).toContain('cityCode: controlledFoodMapCityCode,')
  })

  it('persists local card style only after a successful save and never while establishing load baselines', () => {
    expect(pageSource).toContain("const CARD_STYLE_STORAGE_KEY = 'ym_profile_card_style_v1'")

    const persist = functionBlock('persistCardStyle')
    expect(pageSource).toContain('set: value => uni.setStorageSync(CARD_STYLE_STORAGE_KEY, value)')
    expect(persist).toContain('cardStyleStorage.persist(currentCardStyle())')
    const currentStyle = functionBlock('currentCardStyle')
    expect(currentStyle).toContain('accent: cardAccent.value')
    expect(currentStyle).toContain('avatarShape: avatarShape.value')
    expect(currentStyle).toContain('background: cardBackground.value')
    expect(currentStyle).toContain('show: { ...showCard }')

    const establish = functionBlock('establishDirtyBaseline')
    expect(establish).toContain('dirtyBaseline.value = normalizeFoodMapTransientFields')
    expect(establish).not.toContain('persistCardStyle()')
    expect(functionBlock('establishProfileDirtyBaseline')).not.toContain('persistCardStyle()')

    // 只有完整保存成功的 resetBaseline 回调才写本机样式，且写入发生在建立新基线之前。
    const resetAfterSave = pageSource.match(
      /resetBaseline:\s*\(\)\s*=>\s*\{[\s\S]*?\n\s*\},/u,
    )?.[0] ?? ''
    const persistIndex = resetAfterSave.indexOf('persistCardStyle()')
    const baselineIndex = resetAfterSave.indexOf('establishDirtyBaseline()')
    expect(persistIndex).toBeGreaterThan(-1)
    expect(baselineIndex).toBeGreaterThan(persistIndex)
    // 部分保存（仅关闭展示）不重置名片基线，也不得持久化名片样式
    const resetAfterHideBlock = pageSource.match(
      /resetBaselineAfterHide:\s*\(\)\s*=>\s*\{[\s\S]*?\n\s*\},/u,
    )?.[0] ?? ''
    expect(resetAfterHideBlock).not.toContain('persistCardStyle')

    // 挂载回填时先恢复本地样式，再建立基线，恢复值不得计入未保存修改
    const pageLoad = sourceBetween(
      'const profilePageLoad = createProfilePageLoadController({',
      'function retryFoodMapDependencies',
    )
    const restoreIndex = pageLoad.indexOf('restoreCardStyle,')
    const resetIndex = pageLoad.indexOf('resetDirtyBaseline: establishDirtyBaseline,')
    expect(restoreIndex).toBeGreaterThan(-1)
    expect(resetIndex).toBeGreaterThan(restoreIndex)
    expect(pageLoad).toContain('resetProfileDirtyBaseline: establishProfileDirtyBaseline,')
    expect(pageLoad).not.toContain('persistCardStyle()')
  })

  it('validates restored card style values and falls back to defaults for illegal storage data', () => {
    const restore = functionBlock('restoreCardStyle')
    expect(pageSource).toContain('get: () => uni.getStorageSync(CARD_STYLE_STORAGE_KEY)')
    expect(restore).toContain('cardStyleStorage.restore(currentCardStyle())')
    expect(restore).toContain('cardAccent.value = style.accent')
    expect(restore).toContain('cardBackground.value = style.background')
    expect(restore).toContain('avatarShape.value = style.avatarShape')
    expect(restore).toContain('Object.assign(showCard, style.show)')

    // 校验必须收敛到受控选项列表，未通过校验的字段保留组件默认值
    expect(pageSource).toContain('createLocalCardStyleStorage')
    expect(pageSource).not.toContain("value === 'custom'")
  })

  it('states the device-only card boundary and removes fake future-facing controls', () => {
    expect(pageSource).toContain('本机名片预览')
    expect(pageSource).toContain('样式暂存于当前设备，不影响公开主页')
    expect(pageSource).not.toContain('同学看到的名片')
    expect(pageSource).not.toContain('上传背景')
    expect(pageSource).not.toContain('chooseBackground')
    expect(pageSource).not.toContain('更多名片组件（规划中）')
    expect(pageSource).not.toContain('extend-slot')
    expect(pageSource).not.toContain('data-bg="custom"')
    expect(pageSource).not.toContain('.bg-custom')
    expect(pageSource).not.toContain('同步到公开主页与个人名片')
    expect(pageSource).toContain('本机名片预览仅用于当前设备预览，展示开关不会改变公开主页')
    expect(pageSource).toContain('完善基本资料与联系方式可提升完整度')
  })

  it('keeps every available local background as a native keyboard-operable button', () => {
    const swatch = openingTagForClass('button', 'bg-swatch')

    expect(swatch).toMatch(/^<button\b/u)
    expect(swatch).toContain('type="button"')
    expect(swatch).toContain(':aria-label="`使用${bg.label}名片纹样`"')
    expect(swatch).toContain(':aria-pressed="cardBackground === bg.value"')
    expect(swatch).toContain('@click="setBackground(bg.value)"')
    expect(swatch).not.toContain('@tap=')
    expect(focusVisibleRule('.bg-swatch')).toContain('outline: 3px solid var(--ym-focus-ring)')
  })

  it('keeps local card style outside profile and food-map API payloads', () => {
    const save = functionBlock('executeSaveAll')
    const submission = sourceBetween('const submissionSnapshot = {', 'const normalizedSubmissionDirty')

    expect(submission).toContain('profileForm: { ...form }')
    expect(submission).not.toContain('cardBackground')
    expect(submission).not.toContain('cardAccent')
    expect(submission).not.toContain('avatarShape')
    expect(save).toContain('profileForm: submissionSnapshot.profileForm')
    expect(save).not.toContain('background: cardBackground.value')
  })

  it('routes food-map saving through the shared dependency and privacy gate', () => {
    expect(pageSource).toContain('prepareProfilePageFoodMapSave(')
    expect(pageSource).toContain('foodMapMod.loadOptions()')
    expect(pageSource).toContain('foodMapDependenciesReady')
    expect(pageSource).toContain('locationConfirmed: false')
    expect(pageSource).toContain('foodForm.locationConfirmed = nextLocation.locationConfirmed')
    expect(pageSource).toContain('foodMapMod.options.value')
    expect(pageSource).toContain('foodMapMod.hideMyProfile')
    expect(pageSource).not.toContain("privacyPolicyVersion: 'v2'")
    const resetBaselineBlock = pageSource.match(/resetBaseline:\s*\(\)\s*=>\s*\{[\s\S]*?establishDirtyBaseline\(\)[\s\S]*?\},/u)?.[0] || ''
    expect(resetBaselineBlock).toContain('foodForm.locationConfirmed = false')
    expect(resetBaselineBlock).not.toContain("foodForm.lng = ''")
    expect(resetBaselineBlock).not.toContain("foodForm.lat = ''")
  })

  it('commits only visibility after PATCH hide without clearing the unsaved location candidate', () => {
    const resetAfterHideBlock = pageSource.match(
      /resetBaselineAfterHide:\s*\(\)\s*=>\s*\{[\s\S]*?\n\s*\},/u,
    )?.[0] ?? ''

    expect(resetAfterHideBlock).toContain('mergeDirtyBaselineAfterFoodMapHide(')
    expect(resetAfterHideBlock).not.toContain('clearLocationCandidateVisuals')
    expect(resetAfterHideBlock).not.toContain('resetLocationSelection')
    expect(resetAfterHideBlock).not.toContain('foodForm.locationConfirmed = false')
    expect(resetAfterHideBlock).not.toContain('pickedPoint.')
    expect(resetAfterHideBlock).not.toContain('selectedMarkerId.value')
  })

  it('shows the required disclosure before saving district or precise locations', () => {
    expect(pageSource).toContain('PRECISE_LOCATION_DISCLOSURE')
    expect(pageSource).toContain("foodForm.locationPrecision !== 'CITY'")
    expect(pageSource).toContain('{{ PRECISE_LOCATION_DISCLOSURE }}')
    expect(pageSource).toContain('class="precision-disclosure"')
  })

  it('does not fabricate module readiness or authorization stamps', () => {
    expect(pageSource).not.toContain('item.ready')
    expect(pageSource).not.toContain('class="nav-dot"')
    expect(pageSource).not.toMatch(/\bstamp:\s*['"`](?:欢迎约饭|已授权)['"`]/u)
    expect(pageSource).not.toMatch(/\bready:\s*(?:true|false)/u)
    expect(pageSource).toContain('hasDirtyFieldsForPrefixes')
    expect(pageSource).toContain('persistedFoodMapVisibilityState')
    expect(pageSource).toContain("if (foodMapModuleDirty.value) return '有修改'")
  })

  it('does not present an administrator-hidden map profile as publicly visible', () => {
    expect(pageSource).toContain("foodMapMod.myProfile.value?.moderationStatus === 'HIDDEN'")
    expect(pageSource).toContain('foodMapVisibilityState.description')
    expect(pageSource).toContain('治理隐藏')
  })

  it('gates saving behind retryable food-map dependency state', () => {
    expect(pageSource).toContain(':disabled="saveController.saving.value || !foodMapDependencies.canSave.value || !profilePageLoad.canSave.value"')
    expect(pageSource).toContain('foodMapDependencies.loading.value')
    expect(pageSource).toContain('foodMapDependencies.error.value')
    expect(pageSource).toContain('@click="retryFoodMapDependencies"')
    expect(pageSource).not.toContain('@tap="retryFoodMapDependencies"')
    expect(pageSource).toContain('function retryFoodMapDependencies()')
    expect(pageSource).toContain('mergeDirtyBaselineAfterFoodMapReload')
    expect(pageSource).toContain('foodForm.lat = patch.locationLat')
    expect(pageSource).toContain('foodForm.lng = patch.locationLng')
  })

  it('also gates saving and renders retry feedback for the authoritative profile load', () => {
    expect(pageSource).toContain('!profilePageLoad.canSave.value')
    expect(pageSource).toContain('profilePageLoad.error.value')
    expect(pageSource).toContain('@click="retryProfilePageLoad"')
    expect(pageSource).toContain('个人资料加载失败，请重试')
  })

  it('keeps dependency loading and retry feedback visible outside the selected pane', () => {
    expect(pageSource).toContain('class="foodmap-global-status"')
    expect(pageSource).toContain('role="status"')
    expect(pageSource).toContain('aria-live="polite"')
    expect(pageSource).toContain('class="foodmap-global-status error"')
    expect(pageSource).toContain('role="alert"')
    expect(pageSource).toContain('aria-live="assertive"')
    expect(pageSource).toContain('个人资料加载失败，请重试')
    expect(pageSource).toContain("profilePageLoad.error.value ? '个人资料未就绪'")
    expect(pageSource).toMatch(/<\/nav>[\s\S]*class="foodmap-global-status"[\s\S]*class="profile-center-shell"/u)
  })

  it('uploads one compressed avatar without treating its temporary path as unsaved profile data', () => {
    expect(pageSource).toContain('chooseAndReplaceAvatar')
    expect(pageSource).toContain('replaceAvatar: (filePath) => profileMod.replaceAvatar(filePath)')
    expect(pageSource).toContain('const avatarUrl = profileMod.avatarUrl')
    expect(pageSource).not.toContain('form.avatarUrl = res.tempFilePaths')
    expect(pageSource).not.toContain("'form.avatarUrl': form.avatarUrl")
    expect(pageSource).toContain('onShow(() =>')
    expect(pageSource).toContain('profileMod.resolveAvatar(profileMod.profile.value.avatarAssetId)')
  })

  it('binds a distinct server avatar visibility switch to dirty state, save payload, and reload', () => {
    expect(pageSource).toContain('对同学展示头像')
    expect(pageSource).toContain('function toggleAvatarVisibility()')
    expect(pageSource).toContain('form.showAvatar = !form.showAvatar')
    expect(pageSource).toContain('@click="toggleAvatarVisibility"')
    expect(pageSource).toContain("'form.showAvatar': form.showAvatar")
    expect(pageSource).toContain('profileForm: { ...form }')
    expect(pageSource).toContain('form.showAvatar = profile.showAvatar')
    expect(pageSource).toContain('只有你主动开启后，其他已验证同学才可查看；关闭后立即隐藏')
    expect(pageSource.match(/只有你主动开启后，其他已验证同学才可查看；关闭后立即隐藏/g)).toHaveLength(1)
    expect(pageSource).toContain(':class="{ on: form.showAvatar }"')
    expect(pageSource).toContain(':aria-checked="form.showAvatar"')
    expect(pageSource).toContain('tabindex="0"')
    expect(pageSource).toContain('@keydown.enter.prevent.stop="toggleAvatarVisibility"')
    expect(pageSource).toContain('@keydown.space.prevent.stop="toggleAvatarVisibility"')
    expect(pageSource).not.toContain('showCard.avatar = form.showAvatar')
  })

  it('declares the explicit uni-app H5 keyboard contract for avatar upload', () => {
    expect(pageSource).toContain('<button')
    expect(pageSource).toContain('class="bc-act-btn avatar-upload-button"')
    expect(pageSource).toContain('aria-label="上传或替换头像"')
    expect(pageSource).toContain('role="button"')
    expect(pageSource).toMatch(/<button\s+type="button"\s+class="bc-act-btn avatar-upload-button"\s+tabindex="0"/u)
    expect(pageSource).toContain(':aria-disabled="avatarActionBusy"')
    expect(pageSource).toContain(':aria-busy="avatarActionBusy"')
    expect(pageSource).toContain('@click="chooseAvatar"')
    expect(pageSource).toContain('@keydown.enter.prevent.stop="chooseAvatar"')
    expect(pageSource).toContain('@keydown.space.prevent.stop="chooseAvatar"')
    expect(pageSource).toContain('if (avatarActionBusy.value) return')
    expect(pageSource).toContain('avatarSelectionActive.value = true')
    expect(pageSource).toContain('avatarSelectionActive.value = false')
    expect(pageSource).toContain('.avatar-upload-button:focus-visible')
    expect(pageSource).toContain('width: 44px; height: 44px;')
    expect(pageSource).toContain('.avatar-visibility-switch { width: 44px; height: 44px;')
  })

  it('keeps precise location text input at the 44px touch baseline', () => {
    const inputRule = pageSource.match(
      /\.precise-marker-label input\s*\{([^}]*)\}/u,
    )?.[1] ?? ''
    const inputHeight = Number(
      inputRule.match(/(?:min-)?height:\s*(\d+)px/u)?.[1] ?? 0,
    )

    expect(inputHeight).toBeGreaterThanOrEqual(44)
  })
})
