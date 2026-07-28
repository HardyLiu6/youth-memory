import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'

vi.mock('@/components/ym-feedback-host/ym-feedback-host.vue', () => ({
  default: { name: 'YmFeedbackHostStub', render: () => null },
}))

import {
  DEFAULT_TOAST_DURATION,
  MAX_TOAST_STACK,
  dismissToast,
  feedbackState,
  resetFeedbackState,
  resolveYmConfirm,
  ymConfirm,
  ymShowModal,
  ymToast,
} from './use-feedback'

const rootDir = resolve(__dirname, '..', '..', '..')

function collectProductionSources(dir: string, bucket: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = resolve(dir, entry)
    if (statSync(full).isDirectory()) {
      collectProductionSources(full, bucket)
    } else if (/\.(vue|ts)$/.test(entry) && !entry.endsWith('.spec.ts') && !entry.endsWith('.d.ts')) {
      bucket.push(full)
    }
  }
  return bucket
}

describe('use-feedback toast queue', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetFeedbackState()
  })

  afterEach(() => {
    resetFeedbackState()
    vi.useRealTimers()
  })

  it('pushes a toast with default icon and auto-dismisses after the default duration', () => {
    ymToast({ title: '保存成功', icon: 'success' })
    ymToast({ title: '普通提示' })

    expect(feedbackState.toasts).toHaveLength(2)
    expect(feedbackState.toasts[0]).toMatchObject({ title: '保存成功', icon: 'success' })
    expect(feedbackState.toasts[1]).toMatchObject({ title: '普通提示', icon: 'none' })

    vi.advanceTimersByTime(DEFAULT_TOAST_DURATION)
    expect(feedbackState.toasts).toHaveLength(0)
  })

  it('caps the stack and drops the oldest toast beyond the limit', () => {
    for (let index = 0; index < MAX_TOAST_STACK + 2; index += 1) {
      ymToast({ title: `提示 ${index}` })
    }

    expect(feedbackState.toasts).toHaveLength(MAX_TOAST_STACK)
    expect(feedbackState.toasts[0].title).toBe('提示 2')
  })

  it('dismisses a toast explicitly by id', () => {
    const id = ymToast({ title: '可手动关闭' })
    dismissToast(id)
    expect(feedbackState.toasts).toHaveLength(0)
  })
})

describe('use-feedback confirm dialog', () => {
  beforeEach(() => resetFeedbackState())
  afterEach(() => resetFeedbackState())

  it('opens the dialog with defaults and resolves true on confirm', async () => {
    const pending = ymConfirm({ title: '退出登录', content: '确定退出当前账号吗？' })

    expect(feedbackState.dialog).toMatchObject({
      visible: true,
      title: '退出登录',
      confirmText: '确定',
      cancelText: '取消',
      tone: 'primary',
    })

    resolveYmConfirm(true)
    await expect(pending).resolves.toBe(true)
    expect(feedbackState.dialog.visible).toBe(false)
  })

  it('resolves false on cancel and keeps destructive copy with danger tone', async () => {
    const pending = ymConfirm({
      title: '第二次确认',
      content: '继续后将立即隐藏资料并退出当前账号。',
      confirmText: '确认删除',
      tone: 'danger',
    })

    expect(feedbackState.dialog.tone).toBe('danger')
    resolveYmConfirm(false)
    await expect(pending).resolves.toBe(false)
  })

  it('replaces a pending dialog by resolving it as cancelled', async () => {
    const first = ymConfirm({ title: '旧弹窗', content: '旧内容' })
    const second = ymConfirm({ title: '新弹窗', content: '新内容' })

    await expect(first).resolves.toBe(false)
    expect(feedbackState.dialog.title).toBe('新弹窗')

    resolveYmConfirm(true)
    await expect(second).resolves.toBe(true)
  })

  it('maps ymShowModal results to the uni-compatible success callback', async () => {
    const success = vi.fn()
    ymShowModal({ title: '退出蹭饭地图', content: '退出后不再出现。', confirmText: '确认退出', success })

    expect(feedbackState.dialog).toMatchObject({ visible: true, confirmText: '确认退出' })
    resolveYmConfirm(true)
    await Promise.resolve()
    await Promise.resolve()
    expect(success).toHaveBeenCalledWith({ confirm: true, cancel: false })

    success.mockClear()
    ymShowModal({ title: '退出登录', content: '确定退出当前账号吗？', success })
    resolveYmConfirm(false)
    await Promise.resolve()
    await Promise.resolve()
    expect(success).toHaveBeenCalledWith({ confirm: false, cancel: true })
  })
})

describe('customized feedback replaces platform defaults', () => {
  it('keeps production sources free of uni.showModal / uni.showToast', () => {
    const offenders: string[] = []
    for (const file of collectProductionSources(resolve(rootDir, 'src'))) {
      const source = readFileSync(file, 'utf8')
      if (source.includes('uni.showModal(') || source.includes('uni.showToast(')) {
        offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
  })

  it('ym-dialog follows the accessible dialog contract with design tokens', () => {
    const source = readFileSync(resolve(rootDir, 'src/components/ym-dialog/ym-dialog.vue'), 'utf8')

    expect(source).toContain('role="dialog"')
    expect(source).toContain('aria-modal="true"')
    expect(source).toContain(':aria-labelledby=')
    expect(source).toContain(':aria-describedby=')
    expect(source).toContain("event.key === 'Escape'")
    expect(source).toContain("event.key !== 'Tab'")
    expect(source).toContain('previouslyFocused')
    expect(source).toContain("props.tone === 'danger' ? cancelBtnRef.value : confirmBtnRef.value")
    expect(source).toContain('{ immediate: true }')
    expect(source).toContain('prefers-reduced-motion')
    expect(source).toContain('var(--ym-primary)')
    expect(source).toContain('var(--display)')
    expect(source).not.toContain('uni.showModal')
  })

  it('ym-toast follows the polite live-region contract with reduced-motion support', () => {
    const source = readFileSync(resolve(rootDir, 'src/components/ym-toast/ym-toast.vue'), 'utf8')

    expect(source).toContain('role="status"')
    expect(source).toContain('aria-live="polite"')
    expect(source).toContain('prefers-reduced-motion')
    expect(source).toContain('var(--tab-bar-height, 0px)')
    expect(source).not.toContain('uni.showToast')
  })

  it('wires the logout, account deletion and food-map exit flows through customized feedback', () => {
    const topnav = readFileSync(resolve(rootDir, 'src/components/ym-topnav/ym-topnav.vue'), 'utf8')
    expect(topnav).toContain('ymShowModal({')
    expect(topnav).toContain("title: '退出登录'")

    const settings = readFileSync(resolve(rootDir, 'src/pages/settings/index.vue'), 'utf8')
    expect(settings).toContain('ymConfirm({')
    expect(settings).toContain("tone: 'danger'")
    expect(settings).toContain('第二次确认')

    const foodMapProfile = readFileSync(resolve(rootDir, 'src/pages/food-map/profile.vue'), 'utf8')
    expect(foodMapProfile).toContain('showModal: ymShowModal')
    expect(foodMapProfile).toContain('showToast: ymToast')
  })
})
