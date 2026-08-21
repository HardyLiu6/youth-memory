import { describe, expect, it, vi } from 'vitest'
import { createAppearanceLifecycle } from './appearance-lifecycle'

describe('appearance lifecycle', () => {
  it('replaces the previous runtime before the next foreground install and releases the final one', () => {
    const calls: string[] = []
    const firstDispose = vi.fn(() => calls.push('dispose:first'))
    const secondDispose = vi.fn(() => calls.push('dispose:second'))
    const install = vi.fn()
      .mockImplementationOnce(() => {
        calls.push('install:first')
        return firstDispose
      })
      .mockImplementationOnce(() => {
        calls.push('install:second')
        return secondDispose
      })
    const lifecycle = createAppearanceLifecycle({ install, hasDom: () => true })

    lifecycle.onShow()
    lifecycle.onShow()
    lifecycle.onUnmounted()

    expect(install).toHaveBeenCalledTimes(2)
    expect(firstDispose).toHaveBeenCalledOnce()
    expect(secondDispose).toHaveBeenCalledOnce()
    expect(calls).toEqual([
      'install:first',
      'dispose:first',
      'install:second',
      'dispose:second',
    ])
  })

  it('does not install without a DOM and makes repeated teardown idempotent', () => {
    const installWithoutDom = vi.fn()
    const withoutDom = createAppearanceLifecycle({ install: installWithoutDom, hasDom: () => false })

    withoutDom.onShow()
    withoutDom.onUnmounted()
    withoutDom.onUnmounted()

    expect(installWithoutDom).not.toHaveBeenCalled()

    const dispose = vi.fn()
    const withDom = createAppearanceLifecycle({ install: vi.fn(() => dispose), hasDom: () => true })
    withDom.onShow()
    withDom.onUnmounted()
    withDom.onUnmounted()

    expect(dispose).toHaveBeenCalledOnce()
  })
})
