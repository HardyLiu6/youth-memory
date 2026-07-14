export type SessionInvalidationCode = 40100 | 40301

export interface SessionInvalidationEvent {
  code: SessionInvalidationCode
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
export function publishSessionInvalidation(code: SessionInvalidationCode): void {
  for (const listener of listeners) {
    listener({ code })
  }
}
