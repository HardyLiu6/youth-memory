import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AddressCascadeValue } from '@/components/ym-address-cascade/address-data'
import type { MapPointCandidate } from '@/platform/map/point-picker-types'

const pickerMock = vi.hoisted(() => {
  type PickerMock = {
    init: ReturnType<typeof vi.fn>
    setExpectedAddress: ReturnType<typeof vi.fn>
    nudge: ReturnType<typeof vi.fn>
    confirmCenter: ReturnType<typeof vi.fn>
    destroy: ReturnType<typeof vi.fn>
  }
  const instances: PickerMock[] = []
  let confirmCenter = vi.fn<() => Promise<MapPointCandidate>>()
  let initialize = vi.fn<() => Promise<void>>(async () => undefined)

  class AmapPointPicker {
    readonly init = vi.fn(() => initialize())
    readonly setExpectedAddress = vi.fn()
    readonly nudge = vi.fn()
    readonly confirmCenter = vi.fn(() => confirmCenter())
    readonly destroy = vi.fn()

    constructor() {
      instances.push(this as PickerMock)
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

  it('provides four labelled keyboard buttons that nudge the adapter and revoke a candidate', async () => {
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
      await wrapper.get(`button[aria-label="${label}"]`).trigger('keydown.enter')
      expect(pickerMock.instances[0].nudge).toHaveBeenLastCalledWith(direction)
    }
    expect(wrapper.text()).not.toContain('浦东新区')
  })

  it('shows only the controlled address and coordinate candidate summary', async () => {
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
    expect(wrapper.text()).toContain('121.500000, 31.200000')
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
    expect(wrapper.get('[role="status"]').text()).toContain('逆地理编码暂不可用')
  })

  it('ignores a late older lookup instead of replacing a newer candidate or error state', async () => {
    const first = deferred<MapPointCandidate>()
    const confirmCenter = vi.fn()
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValueOnce(candidate({ longitude: 121.6 }))
    pickerMock.setConfirmCenter(confirmCenter)
    const wrapper = await mountPicker()

    const firstClick = wrapper.get('button[aria-label="使用地图中心点"]').trigger('click')
    await flushPromises()
    await useCenter(wrapper)
    first.resolve(candidate({ longitude: 121.4 }))
    await firstClick
    await flushPromises()

    expect(wrapper.text()).toContain('121.600000')
    expect(wrapper.text()).not.toContain('121.400000')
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

  it('shows a recoverable initialization error and can reinitialize after the center changes', async () => {
    pickerMock.setInitialize(vi.fn()
      .mockRejectedValueOnce(new Error('地图服务暂不可用'))
      .mockResolvedValueOnce(undefined))
    const wrapper = await mountPicker()

    expect(wrapper.get('[role="status"]').text()).toContain('地图服务暂不可用')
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
    expect(wrapper.text()).toContain('121.600000')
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
    expect(wrapper.get('[role="status"]').text()).toContain('当前中心点不可用')
  })

  it('disables confirmation without a candidate and destroys the adapter on unmount', async () => {
    pickerMock.setConfirmCenter(vi.fn(async () => candidate()))
    const wrapper = await mountPicker({ disabled: true })

    expect(wrapper.get('button[aria-label="确认选点"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('button[aria-label="使用地图中心点"]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
    expect(pickerMock.instances[0].destroy).toHaveBeenCalledTimes(1)
  })

  it('keeps the touch target, focus treatment and crosshair styling explicit', () => {
    const source = readFileSync(resolve(__dirname, 'ym-map-point-picker.vue'), 'utf8')

    expect(source).toMatch(/\.nudge-button\s*\{[^}]*min-width:\s*44px[^}]*min-height:\s*44px/su)
    expect(source).toContain('.nudge-button:focus-visible')
    expect(source).toContain('.map-crosshair')
  })
})
