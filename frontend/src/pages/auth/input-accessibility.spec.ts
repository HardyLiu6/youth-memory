import { describe, expect, it } from 'vitest'
import { syncNativeInputAccessibility } from './input-accessibility'

describe('uni-app H5 auth input accessibility bridge', () => {
  it('labels the actual focusable native input and associates the current error', () => {
    const host = document.createElement('uni-input')
    const nativeInput = document.createElement('input')
    host.append(nativeInput)

    expect(syncNativeInputAccessibility(host, {
      label: '登录邮箱',
      invalid: true,
      describedBy: 'login-email-error',
    })).toBe(true)
    expect(nativeInput.getAttribute('aria-label')).toBe('登录邮箱')
    expect(nativeInput.getAttribute('aria-invalid')).toBe('true')
    expect(nativeInput.getAttribute('aria-describedby')).toBe('login-email-error')
  })

  it('removes stale error association and safely tolerates non-H5 hosts', () => {
    const host = document.createElement('uni-input')
    const nativeInput = document.createElement('input')
    nativeInput.setAttribute('aria-describedby', 'old-error')
    host.append(nativeInput)

    expect(syncNativeInputAccessibility(host, {
      label: '密码',
      invalid: false,
    })).toBe(true)
    expect(nativeInput.getAttribute('aria-invalid')).toBe('false')
    expect(nativeInput.hasAttribute('aria-describedby')).toBe(false)
    expect(syncNativeInputAccessibility(document.createElement('div'), {
      label: '无控件',
      invalid: false,
    })).toBe(false)
  })
})
