import { ref } from 'vue'
import { userApi } from '@/api'
import { useAuthStore } from '@/stores/auth'

interface AccountLifecycleOptions {
  confirm: (step: 1 | 2) => Promise<boolean>
  reLaunch: typeof uni.reLaunch
}

export function useAccountLifecycle(options: AccountLifecycleOptions) {
  const authStore = useAuthStore()
  const deleting = ref(false)
  const error = ref('')

  async function requestDeletion(): Promise<boolean> {
    if (deleting.value) return false
    deleting.value = true
    error.value = ''
    try {
      if (!await options.confirm(1)) return false
      if (!await options.confirm(2)) return false
      await userApi.requestDeletion()
      authStore.logout()
      options.reLaunch({ url: '/pages/index/index' })
      return true
    } catch {
      error.value = '删除申请提交失败，请稍后重试'
      return false
    } finally {
      deleting.value = false
    }
  }

  return { deleting, error, requestDeletion }
}
