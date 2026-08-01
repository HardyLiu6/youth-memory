import { describe, expect, it, vi } from 'vitest'
import { activateButtonOnKeyboard } from './keyboard-activation'

function keyboardEvent(key: string, ariaDisabled = false) {
  const click = vi.fn()
  const preventDefault = vi.fn()
  const target = {
    click,
    getAttribute: vi.fn((name: string) =>
      name === 'aria-disabled' && ariaDisabled ? 'true' : null),
    hasAttribute: vi.fn(() => false),
  }
  return {
    click,
    preventDefault,
    event: { key, currentTarget: target, preventDefault } as unknown as KeyboardEvent,
  }
}

describe('activateButtonOnKeyboard', () => {
  it.each(['Enter', ' '])('activates once for %s and prevents native duplicate activation', (key) => {
    const input = keyboardEvent(key)

    expect(activateButtonOnKeyboard(input.event)).toBe(true)

    expect(input.preventDefault).toHaveBeenCalledOnce()
    expect(input.click).toHaveBeenCalledOnce()
  })

  it('does not activate an aria-disabled control', () => {
    const input = keyboardEvent('Enter', true)

    expect(activateButtonOnKeyboard(input.event)).toBe(false)

    expect(input.preventDefault).toHaveBeenCalledOnce()
    expect(input.click).not.toHaveBeenCalled()
  })

  it('ignores unrelated keys without preventing them', () => {
    const input = keyboardEvent('Tab')

    expect(activateButtonOnKeyboard(input.event)).toBe(false)
    expect(input.preventDefault).not.toHaveBeenCalled()
    expect(input.click).not.toHaveBeenCalled()
  })
})
