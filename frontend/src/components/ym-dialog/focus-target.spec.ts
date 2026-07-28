import { describe, expect, it } from 'vitest'
import { resolveFocusableElement } from './focus-target'

describe('resolveFocusableElement', () => {
  it('accepts a native H5 element', () => {
    const button = document.createElement('button')

    expect(resolveFocusableElement(button)).toBe(button)
  })

  it('unwraps a uni-app component proxy through $el', () => {
    const host = document.createElement('uni-button')

    expect(resolveFocusableElement({ $el: host })).toBe(host)
  })

  it('fails closed for missing or non-element targets', () => {
    expect(resolveFocusableElement(null)).toBeNull()
    expect(resolveFocusableElement({ $el: {} })).toBeNull()
  })
})
