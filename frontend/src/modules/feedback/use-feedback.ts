import { reactive } from 'vue'

/**
 * 全局定制化反馈层（确认弹窗 + 轻提示）。
 * 统一替代 uni.showModal / uni.showToast 的平台默认样式，
 * 视觉与无障碍行为由 ym-dialog / ym-toast 承载，业务只调用本模块 API。
 */

export type YmToastIcon = 'none' | 'success'

export interface YmToastOptions {
  title: string
  icon?: YmToastIcon
  /** 展示时长（毫秒），默认 2000 */
  duration?: number
}

export interface YmToastItem {
  id: number
  title: string
  icon: YmToastIcon
}

export type YmDialogTone = 'primary' | 'danger'

export interface YmConfirmOptions {
  title: string
  content: string
  confirmText?: string
  cancelText?: string
  /** danger 用于删除等破坏性操作，确认键使用警示色 */
  tone?: YmDialogTone
}

export interface YmDialogState {
  visible: boolean
  title: string
  content: string
  confirmText: string
  cancelText: string
  tone: YmDialogTone
}

export const DEFAULT_TOAST_DURATION = 2000
export const MAX_TOAST_STACK = 3

export const feedbackState = reactive({
  toasts: [] as YmToastItem[],
  dialog: {
    visible: false,
    title: '',
    content: '',
    confirmText: '确定',
    cancelText: '取消',
    tone: 'primary',
  } as YmDialogState,
})

let toastSequence = 0
let pendingConfirmResolve: ((confirmed: boolean) => void) | null = null
let hostMountPromise: Promise<unknown> | null = null

/** H5 下懒挂载全局反馈宿主；SSR / 单测 node 环境安全跳过。 */
export function ensureFeedbackHost(): void {
  if (hostMountPromise || typeof document === 'undefined') return
  const container = document.createElement('div')
  container.id = 'ym-feedback-host-root'
  document.body.appendChild(container)
  hostMountPromise = import('@/components/ym-feedback-host/ym-feedback-host.vue')
    .then(async (mod) => {
      const { createApp } = await import('vue')
      createApp(mod.default).mount(container)
    })
    .catch(() => {
      hostMountPromise = null
      container.remove()
    })
}

/** 弹出一条定制化轻提示，超上限时丢弃最旧的一条。 */
export function ymToast(options: YmToastOptions): number {
  ensureFeedbackHost()
  const item: YmToastItem = {
    id: ++toastSequence,
    title: options.title,
    icon: options.icon ?? 'none',
  }
  feedbackState.toasts.push(item)
  if (feedbackState.toasts.length > MAX_TOAST_STACK) {
    feedbackState.toasts.splice(0, feedbackState.toasts.length - MAX_TOAST_STACK)
  }
  setTimeout(() => dismissToast(item.id), options.duration ?? DEFAULT_TOAST_DURATION)
  return item.id
}

export function dismissToast(id: number): void {
  const index = feedbackState.toasts.findIndex(toast => toast.id === id)
  if (index >= 0) feedbackState.toasts.splice(index, 1)
}

/** 打开定制化确认弹窗；同一时刻仅一个弹窗，新弹窗会以“取消”取代未决弹窗。 */
export function ymConfirm(options: YmConfirmOptions): Promise<boolean> {
  ensureFeedbackHost()
  if (pendingConfirmResolve) {
    const previous = pendingConfirmResolve
    pendingConfirmResolve = null
    previous(false)
  }
  Object.assign(feedbackState.dialog, {
    visible: true,
    title: options.title,
    content: options.content,
    confirmText: options.confirmText ?? '确定',
    cancelText: options.cancelText ?? '取消',
    tone: options.tone ?? 'primary',
  })
  return new Promise<boolean>((resolve) => {
    pendingConfirmResolve = resolve
  })
}

/** 由 ym-dialog 的确认 / 取消 / 遮罩 / Escape 统一收口。 */
export function resolveYmConfirm(confirmed: boolean): void {
  feedbackState.dialog.visible = false
  const resolve = pendingConfirmResolve
  pendingConfirmResolve = null
  resolve?.(confirmed)
}

/** uni.showModal 兼容签名，供既有依赖注入点零改动替换。 */
export interface YmShowModalOptions {
  title: string
  content: string
  showCancel?: boolean
  confirmText?: string
  cancelText?: string
  tone?: YmDialogTone
  success?: (result: { confirm: boolean; cancel: boolean }) => void | Promise<void>
  fail?: (error: unknown) => void
  complete?: () => void
}

export function ymShowModal(options: YmShowModalOptions): void {
  ymConfirm({
    title: options.title,
    content: options.content,
    confirmText: options.confirmText,
    cancelText: options.cancelText,
    tone: options.tone,
  })
    .then(confirmed => options.success?.({ confirm: confirmed, cancel: !confirmed }))
    .catch((error) => {
      options.fail?.(error instanceof Error ? error : new Error(String(error)))
    })
    .finally(() => options.complete?.())
}

/** 测试辅助：清空全部反馈状态与未决 Promise。 */
export function resetFeedbackState(): void {
  feedbackState.toasts.splice(0, feedbackState.toasts.length)
  resolveYmConfirm(false)
  toastSequence = 0
}
