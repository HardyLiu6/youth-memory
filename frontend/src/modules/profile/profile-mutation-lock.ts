import { readonly, ref } from 'vue'

/** 个人中心一次只允许一个会改变服务端资料的页面操作。 */
export function createProfileMutationLock() {
  const busy = ref(false)
  let owner = 0

  function tryAcquire(): (() => void) | null {
    if (busy.value) return null
    busy.value = true
    const token = ++owner
    return () => {
      if (owner !== token) return
      busy.value = false
    }
  }

  return { busy: readonly(busy), tryAcquire }
}

export type ProfileMutationLock = ReturnType<typeof createProfileMutationLock>
