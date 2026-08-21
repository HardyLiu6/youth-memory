import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

const lifecycle = vi.hoisted(() => ({ onShow: undefined as (() => void) | undefined }))
const runtime = vi.hoisted(() => ({ installAppearanceRuntime: vi.fn() }))

vi.mock('@dcloudio/uni-app', () => ({
  onLaunch: vi.fn(),
  onShow: vi.fn((callback: () => void) => { lifecycle.onShow = callback }),
  onHide: vi.fn(),
}))
vi.mock('./modules/settings/appearance-runtime', () => runtime)

import App from './App.vue'

describe('App appearance lifecycle', () => {
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    lifecycle.onShow = undefined
  })

  it('installs on the first show, replaces before a second show, and releases on unmount', () => {
    vi.useFakeTimers()
    const calls: string[] = []
    runtime.installAppearanceRuntime
      .mockImplementationOnce(() => {
        calls.push('install:first')
        return () => calls.push('dispose:first')
      })
      .mockImplementationOnce(() => {
        calls.push('install:second')
        return () => calls.push('dispose:second')
      })
    vi.stubGlobal('uni', { hideTabBar: vi.fn(), showTabBar: vi.fn() })
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0)
      return 1
    })

    const wrapper = mount(defineComponent({
      setup: App.setup,
      render: () => null,
    }))
    expect(lifecycle.onShow).toEqual(expect.any(Function))

    lifecycle.onShow?.()
    lifecycle.onShow?.()
    wrapper.unmount()

    expect(runtime.installAppearanceRuntime).toHaveBeenCalledTimes(2)
    expect(calls).toEqual([
      'install:first',
      'dispose:first',
      'install:second',
      'dispose:second',
    ])
  })
})
