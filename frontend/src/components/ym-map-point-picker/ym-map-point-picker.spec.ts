import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import type { AddressCascadeValue } from '@/components/ym-address-cascade/address-data'
import type { MapPointCandidate } from '@/platform/map/point-picker-types'

const pickerMock = vi.hoisted(() => {
  type PickerMock = {
    init: ReturnType<typeof vi.fn>
    setExpectedAddress: ReturnType<typeof vi.fn>
    setInteractionEnabled: ReturnType<typeof vi.fn>
    onCenterChange: ReturnType<typeof vi.fn>
    nudge: ReturnType<typeof vi.fn>
    confirmCenter: ReturnType<typeof vi.fn>
    destroy: ReturnType<typeof vi.fn>
    notifyCenterChange: () => void
  }
  const instances: PickerMock[] = []
  let confirmCenter = vi.fn<() => Promise<MapPointCandidate>>()
  let initialize = vi.fn<() => Promise<void>>(async () => undefined)

  class AmapPointPicker {
    private centerChangeHandler: (() => void) | null = null
    readonly init = vi.fn(() => initialize())
    readonly setExpectedAddress = vi.fn()
    readonly setInteractionEnabled = vi.fn()
    readonly onCenterChange = vi.fn((handler: () => void) => {
      this.centerChangeHandler = handler
    })
    readonly nudge = vi.fn(() => {
      this.centerChangeHandler?.()
    })
    readonly confirmCenter = vi.fn(() => confirmCenter())
    readonly destroy = vi.fn()

    constructor() {
      instances.push(this as PickerMock)
    }

    notifyCenterChange() {
      this.centerChangeHandler?.()
    }
  }

  return {
    AmapPointPicker,
    instances,
    setConfirmCenter(next: ReturnType<typeof vi.fn>) {
      confirmCenter = next
    },
    setInitialize(next: ReturnType<typeof vi.fn>) {
      initialize = next
    },
    reset() {
      instances.splice(0)
      confirmCenter = vi.fn()
      initialize = vi.fn(async () => undefined)
    },
  }
})

vi.mock('@/platform/map/amap-point-picker', () => ({
  AmapPointPicker: pickerMock.AmapPointPicker,
}))

import YmMapPointPicker from './ym-map-point-picker.vue'

const expectedAddress = {
  cityCode: '310100',
  districtCode: '310115',
}

function candidate(overrides: Partial<MapPointCandidate> = {}): MapPointCandidate {
  return {
    longitude: 121.5,
    latitude: 31.2,
    address: {
      province: '上海',
      provinceCode: '310000',
      city: '上海',
      cityCode: '310100',
      cityAdcode: '310100',
      district: '浦东新区',
      districtCode: '310115',
    },
    ...overrides,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, reject, resolve }
}

async function mountPicker(props: Record<string, unknown> = {}) {
  const wrapper = mount(YmMapPointPicker, {
    props: {
      center: [121.5, 31.2],
      expectedAddress,
      ...props,
    },
  })
  await flushPromises()
  return wrapper
}

async function useCenter(wrapper: Awaited<ReturnType<typeof mountPicker>>) {
  await wrapper.get('button[aria-label="使用地图中心点"]').trigger('click')
  await flushPromises()
}

describe('YmMapPointPicker', () => {
  beforeEach(() => {
    pickerMock.reset()
    document.body.innerHTML = ''
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('initializes a real native map container, passes the controlled address, and renders an inert fixed crosshair', async () => {
    pickerMock.setConfirmCenter(vi.fn(async () => candidate()))
    const wrapper = await mountPicker()
    const picker = pickerMock.instances[0]

    expect(picker.init).toHaveBeenCalledWith(expect.any(HTMLDivElement), [121.5, 31.2])
    expect(picker.setExpectedAddress).toHaveBeenCalledWith(expectedAddress)
    expect(wrapper.get('[data-testid="map-native-container"]').element.tagName).toBe('DIV')
    expect(wrapper.get('[data-testid="map-crosshair"]').attributes('aria-hidden')).toBe('true')
  })

  it('provides four labelled native buttons that nudge the adapter and revoke a candidate', async () => {
    pickerMock.setConfirmCenter(vi.fn(async () => candidate()))
    const wrapper = await mountPicker()
    await useCenter(wrapper)
    expect(wrapper.text()).toContain('浦东新区')

    const directions = [
      ['上移地图中心', 'up'],
      ['下移地图中心', 'down'],
      ['左移地图中心', 'left'],
      ['右移地图中心', 'right'],
    ] as const
    for (const [label, direction] of directions) {
      const button = wrapper.get(`button[aria-label="${label}"]`)
      expect(button.element.tagName).toBe('BUTTON')
      expect(button.attributes('type')).toBe('button')
      expect(button.attributes('tabindex')).toBe('0')
      await button.trigger('click')
      expect(pickerMock.instances[0].nudge).toHaveBeenLastCalledWith(direction)
    }
    expect(wrapper.text()).not.toContain('浦东新区')
    expect(wrapper.get('button[aria-label="使用地图中心点"]').attributes('tabindex')).toBe('0')
    expect(wrapper.get('button[aria-label="确认选点"]').attributes('tabindex')).toBe('0')
  })

  it('shows only the controlled address and pending state without exposing coordinates', async () => {
    pickerMock.setConfirmCenter(vi.fn(async () => ({
      ...candidate(),
      address: {
        ...candidate().address,
        formattedAddress: '世纪大道100号',
        street: '世纪大道',
        number: '100号',
      } as AddressCascadeValue,
    })))
    const wrapper = await mountPicker()

    await useCenter(wrapper)

    expect(wrapper.text()).toContain('上海 · 上海 · 浦东新区')
    expect(wrapper.text()).toContain('待确认')
    expect(wrapper.text()).not.toContain('121.500000')
    expect(wrapper.text()).not.toContain('31.200000')
    expect(wrapper.text()).not.toContain('世纪大道')
    expect(wrapper.text()).not.toContain('100号')
    await wrapper.get('button[aria-label="确认选点"]').trigger('click')
    await flushPromises()
    expect(JSON.stringify(wrapper.emitted('confirm'))).not.toContain('世纪大道')
    expect(JSON.stringify(wrapper.emitted('confirm'))).not.toContain('100号')
  })

  it('keeps the prior candidate when a lookup fails and announces the recoverable error', async () => {
    const confirmCenter = vi.fn()
      .mockResolvedValueOnce(candidate())
      .mockRejectedValueOnce(new Error('逆地理编码暂不可用'))
    pickerMock.setConfirmCenter(confirmCenter)
    const wrapper = await mountPicker()

    await useCenter(wrapper)
    await useCenter(wrapper)

    expect(wrapper.text()).toContain('浦东新区')
    expect(wrapper.get('[role="status"]').attributes('aria-live')).toBe('polite')
    expect(wrapper.get('[role="status"]').text()).toBe('位置解析失败，请重新尝试')
  })

  it('ignores a late older lookup instead of replacing a newer candidate or error state', async () => {
    const first = deferred<MapPointCandidate>()
    const confirmCenter = vi.fn()
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValueOnce(candidate({
        longitude: 121.6,
        address: { ...candidate().address, district: '较新候选点' },
      }))
    pickerMock.setConfirmCenter(confirmCenter)
    const wrapper = await mountPicker()

    const firstClick = wrapper.get('button[aria-label="使用地图中心点"]').trigger('click')
    await flushPromises()
    await useCenter(wrapper)
    first.resolve(candidate({
      longitude: 121.4,
      address: { ...candidate().address, district: '迟到候选点' },
    }))
    await firstClick
    await flushPromises()

    expect(wrapper.text()).toContain('较新候选点')
    expect(wrapper.text()).not.toContain('迟到候选点')
  })

  it('clears a candidate and invalidates an in-flight lookup when the expected address changes', async () => {
    const pending = deferred<MapPointCandidate>()
    pickerMock.setConfirmCenter(vi.fn(() => pending.promise))
    const wrapper = await mountPicker()

    const lookup = wrapper.get('button[aria-label="使用地图中心点"]').trigger('click')
    await flushPromises()
    await wrapper.setProps({ expectedAddress: { cityCode: '310100', districtCode: '310101' } })
    pending.resolve(candidate())
    await lookup
    await flushPromises()

    expect(pickerMock.instances[0].setExpectedAddress).toHaveBeenLastCalledWith({ cityCode: '310100', districtCode: '310101' })
    expect(wrapper.text()).not.toContain('浦东新区')
  })

  it('uses the latest expected address when an initialization resolves after the prop changes', async () => {
    const pendingInitialization = deferred<void>()
    pickerMock.setInitialize(vi.fn(() => pendingInitialization.promise))
    const wrapper = await mountPicker()
    const nextExpectedAddress = { cityCode: '310100', districtCode: '310101' }

    await wrapper.setProps({ expectedAddress: nextExpectedAddress })
    pendingInitialization.resolve()
    await flushPromises()

    expect(pickerMock.instances).toHaveLength(1)
    expect(pickerMock.instances[0].setExpectedAddress).toHaveBeenLastCalledWith(nextExpectedAddress)
  })

  it('uses the latest interaction state when initialization resolves after disabled changes', async () => {
    const pendingInitialization = deferred<void>()
    pickerMock.setInitialize(vi.fn(() => pendingInitialization.promise))
    const wrapper = await mountPicker()

    expect(pickerMock.instances[0].setInteractionEnabled).toHaveBeenLastCalledWith(true)
    await wrapper.setProps({ disabled: true })
    pendingInitialization.resolve()
    await flushPromises()

    expect(pickerMock.instances).toHaveLength(1)
    expect(pickerMock.instances[0].setInteractionEnabled).toHaveBeenLastCalledWith(false)
  })

  it.each(['click', 'moveend'] as const)(
    'revokes a candidate without emitting when the map reports a native %s center change',
    async () => {
      pickerMock.setConfirmCenter(vi.fn(async () => candidate()))
      const wrapper = await mountPicker()

      await useCenter(wrapper)
      expect(wrapper.text()).toContain('浦东新区')
      pickerMock.instances[0].notifyCenterChange()
      await nextTick()

      expect(wrapper.text()).not.toContain('浦东新区')
      expect(wrapper.emitted('confirm')).toBeUndefined()
    },
  )

  it('ignores a stale center-change notification from a replaced picker', async () => {
    pickerMock.setConfirmCenter(vi.fn(async () => candidate({ longitude: 121.6 })))
    const wrapper = await mountPicker()
    const stalePicker = pickerMock.instances[0]
    await wrapper.setProps({ center: [121.6, 31.3] })
    await flushPromises()
    await useCenter(wrapper)

    expect(stalePicker.onCenterChange).toHaveBeenCalledTimes(1)
    expect(pickerMock.instances[1].onCenterChange).toHaveBeenCalledTimes(1)
    stalePicker.notifyCenterChange()
    await nextTick()

    expect(wrapper.text()).toContain('浦东新区')
  })

  it('destroys and creates a fresh adapter when the map center changes', async () => {
    pickerMock.setConfirmCenter(vi.fn(async () => candidate()))
    const wrapper = await mountPicker()
    const first = pickerMock.instances[0]

    await wrapper.setProps({ center: [121.6, 31.3] })
    await flushPromises()

    expect(first.destroy).toHaveBeenCalledTimes(1)
    expect(pickerMock.instances).toHaveLength(2)
    expect(pickerMock.instances[1].init).toHaveBeenCalledWith(expect.any(HTMLDivElement), [121.6, 31.3])
  })

  it('reinitializes when a parent mutates the same reactive center tuple', async () => {
    pickerMock.setConfirmCenter(vi.fn(async () => candidate()))
    const center = ref<[number, number]>([121.5, 31.2])
    const Harness = defineComponent({
      setup() {
        return () => h(YmMapPointPicker, { center: center.value, expectedAddress })
      },
    })
    const wrapper = mount(Harness)
    await flushPromises()

    center.value[0] = 121.6
    center.value[1] = 31.3
    await nextTick()
    await flushPromises()

    expect(pickerMock.instances).toHaveLength(2)
    expect(pickerMock.instances[1].init).toHaveBeenCalledWith(expect.any(HTMLDivElement), [121.6, 31.3])
    wrapper.unmount()
  })

  it('shows a recoverable initialization error and can reinitialize after the center changes', async () => {
    pickerMock.setInitialize(vi.fn()
      .mockRejectedValueOnce(new Error('地图服务暂不可用'))
      .mockResolvedValueOnce(undefined))
    const wrapper = await mountPicker()

    expect(wrapper.get('[role="status"]').text()).toBe('地图暂时无法加载，请稍后重试')
    await wrapper.setProps({ center: [121.6, 31.3] })
    await flushPromises()

    expect(pickerMock.instances).toHaveLength(2)
    expect(wrapper.get('[role="status"]').text()).toBe('')
  })

  it('rechecks the current map center at final confirmation and emits only that fresh candidate', async () => {
    const confirmCenter = vi.fn()
      .mockResolvedValueOnce(candidate({ longitude: 121.5 }))
      .mockResolvedValueOnce(candidate({ longitude: 121.6 }))
    pickerMock.setConfirmCenter(confirmCenter)
    const wrapper = await mountPicker()

    await useCenter(wrapper)
    await wrapper.get('button[aria-label="确认选点"]').trigger('click')
    await flushPromises()

    expect(confirmCenter).toHaveBeenCalledTimes(2)
    expect(wrapper.emitted('confirm')).toEqual([[candidate({ longitude: 121.6 })]])
    expect(wrapper.text()).toContain('待确认')
    expect(wrapper.text()).not.toContain('121.600000')
  })

  it('does not emit and preserves the candidate when final confirmation fails', async () => {
    pickerMock.setConfirmCenter(vi.fn()
      .mockResolvedValueOnce(candidate())
      .mockRejectedValueOnce(new Error('当前中心点不可用')))
    const wrapper = await mountPicker()

    await useCenter(wrapper)
    await wrapper.get('button[aria-label="确认选点"]').trigger('click')
    await flushPromises()

    expect(wrapper.emitted('confirm')).toBeUndefined()
    expect(wrapper.text()).toContain('浦东新区')
    expect(wrapper.get('[role="status"]').text()).toBe('地图中心校验失败，请重新尝试')
  })

  it.each([
    ['选点不在所选城市或区县内', '选点不在所选城市或区县内'],
    ['请先选择所在城市和区县', '请先选择所在城市和区县'],
    ['选点结果已过期', '地图位置已变化，请重新确认'],
    ['AMap request timeout', '地图服务响应超时，请重新尝试'],
    ['SDK 加载失败', '地图暂时无法加载，请稍后重试'],
    ['逆地理编码失败', '位置解析失败，请重新尝试'],
    ['地图中心坐标无效', '地图中心校验失败，请重新尝试'],
  ])('maps the known error %s to controlled copy', async (rawMessage, expectedMessage) => {
    pickerMock.setConfirmCenter(vi.fn(async () => { throw new Error(rawMessage) }))
    const wrapper = await mountPicker()

    await useCenter(wrapper)

    expect(wrapper.get('[role="status"]').text()).toBe(expectedMessage)
  })

  it('never renders an unknown technical error message', async () => {
    const technicalError = 'GET https://map.example/121.500000,31.200000 technical-secret'
    pickerMock.setConfirmCenter(vi.fn(async () => { throw new Error(technicalError) }))
    const wrapper = await mountPicker()

    await useCenter(wrapper)

    expect(wrapper.get('[role="status"]').text()).toBe('地图中心校验失败，请重新尝试')
    expect(wrapper.text()).not.toContain('https://')
    expect(wrapper.text()).not.toContain('121.500000')
    expect(wrapper.text()).not.toContain('technical-secret')
  })

  it.each(['resolve', 'reject'] as const)(
    'does not update or emit when a pending final confirmation %ss after unmount',
    async (outcome) => {
      const pending = deferred<MapPointCandidate>()
      pickerMock.setConfirmCenter(vi.fn()
        .mockResolvedValueOnce(candidate())
        .mockImplementationOnce(() => pending.promise))
      const wrapper = await mountPicker()

      await useCenter(wrapper)
      const finalConfirmation = wrapper.get('button[aria-label="确认选点"]').trigger('click')
      await flushPromises()
      wrapper.unmount()
      if (outcome === 'resolve') pending.resolve(candidate({ longitude: 121.6 }))
      else pending.reject(new Error('迟到的校验失败'))
      await finalConfirmation
      await flushPromises()

      expect(wrapper.emitted('confirm')).toBeUndefined()
    },
  )

  it('ignores an old lookup rejection after a newer lookup has succeeded', async () => {
    const first = deferred<MapPointCandidate>()
    pickerMock.setConfirmCenter(vi.fn()
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValueOnce(candidate({ longitude: 121.6 })))
    const wrapper = await mountPicker()

    const oldLookup = wrapper.get('button[aria-label="使用地图中心点"]').trigger('click')
    await flushPromises()
    await useCenter(wrapper)
    first.reject(new Error('迟到的逆地理失败'))
    await oldLookup
    await flushPromises()

    expect(wrapper.text()).toContain('浦东新区')
    expect(wrapper.get('[role="status"]').text()).toBe('')
  })

  it('disables confirmation without a candidate and destroys the adapter on unmount', async () => {
    pickerMock.setConfirmCenter(vi.fn(async () => candidate()))
    const wrapper = await mountPicker({ disabled: true })

    expect(wrapper.get('button[aria-label="确认选点"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('button[aria-label="使用地图中心点"]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
    expect(pickerMock.instances[0].destroy).toHaveBeenCalledTimes(1)
  })

  it('disables every nudge button and does not call the adapter when disabled', async () => {
    const wrapper = await mountPicker({ disabled: true })

    for (const label of ['上移地图中心', '下移地图中心', '左移地图中心', '右移地图中心']) {
      const button = wrapper.get(`button[aria-label="${label}"]`)
      expect(button.attributes('disabled')).toBeDefined()
      await button.trigger('click')
    }
    expect(pickerMock.instances[0].nudge).not.toHaveBeenCalled()
  })

  it('blocks the map surface with an inert full-cover overlay when disabled', async () => {
    const wrapper = await mountPicker({ disabled: true })
    const overlay = wrapper.get('[data-testid="map-disabled-overlay"]')
    const nativeContainer = wrapper.get('[data-testid="map-native-container"]')
    const focusableChild = document.createElement('button')
    nativeContainer.element.appendChild(focusableChild)

    expect(overlay.attributes('aria-hidden')).toBe('true')
    expect(wrapper.get('.map-stage').element.contains(overlay.element)).toBe(true)
    expect(nativeContainer.element.hasAttribute('inert')).toBe(true)
    expect(nativeContainer.attributes('aria-disabled')).toBe('true')
    expect(focusableChild.closest('[inert]')).toBe(nativeContainer.element)
    expect(pickerMock.instances[0].setInteractionEnabled).toHaveBeenLastCalledWith(false)

    await wrapper.setProps({ disabled: false })

    expect(nativeContainer.element.hasAttribute('inert')).toBe(false)
    expect(nativeContainer.attributes('aria-disabled')).toBeUndefined()
    expect(pickerMock.instances[0].setInteractionEnabled).toHaveBeenLastCalledWith(true)
  })

  it('invalidates an in-flight final confirmation when disabled without clearing the prior candidate', async () => {
    const pending = deferred<MapPointCandidate>()
    pickerMock.setConfirmCenter(vi.fn()
      .mockResolvedValueOnce(candidate())
      .mockImplementationOnce(() => pending.promise))
    const wrapper = await mountPicker()

    await useCenter(wrapper)
    const finalConfirmation = wrapper.get('button[aria-label="确认选点"]').trigger('click')
    await flushPromises()
    await wrapper.setProps({ disabled: true })
    pending.resolve(candidate({ longitude: 121.6 }))
    await finalConfirmation
    await flushPromises()

    expect(wrapper.emitted('confirm')).toBeUndefined()
    expect(wrapper.text()).toContain('浦东新区')
    expect(wrapper.text()).not.toContain('121.500000')
    expect(wrapper.text()).not.toContain('121.600000')
  })

  it('keeps the touch target, focus treatment and crosshair styling explicit', () => {
    const source = readFileSync(resolve(__dirname, 'ym-map-point-picker.vue'), 'utf8')

    expect(source).toMatch(/\.nudge-button\s*\{[^}]*min-width:\s*44px[^}]*min-height:\s*44px/su)
    expect(source).toContain('.nudge-button:focus-visible')
    expect(source).toContain('.map-crosshair')
    expect(source).not.toContain('@keydown')
    expect(source).toMatch(/\.map-disabled-overlay\s*\{[^}]*position:\s*absolute[^}]*inset:\s*0[^}]*z-index:\s*\d+[^}]*pointer-events:\s*auto[^}]*touch-action:\s*none/su)
  })
})
