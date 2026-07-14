export type SessionInvalidationCode = 40100 | 40301

export interface SessionInvalidationEvent {
  code: SessionInvalidationCode
  /** 发起失效响应请求时实际携带的令牌，仅在当前内存事件循环中传递。 */
  token: string
}

type SessionInvalidationListener = (event: SessionInvalidationEvent) => void

const listeners = new Set<SessionInvalidationListener>()

/** 订阅传输层确认的会话失效事件，并返回精确的取消订阅函数。 */
export function subscribeSessionInvalidation(
  listener: SessionInvalidationListener,
): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 由传输层发布，不依赖 Pinia 或页面导航。 */
export function publishSessionInvalidation(event: SessionInvalidationEvent): void {
  for (const listener of listeners) {
    listener(event)
  }
}
