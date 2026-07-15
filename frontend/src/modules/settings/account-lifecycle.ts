import { ref } from 'vue'
import { userApi } from '@/api'
import { useAuthStore } from '@/stores/auth'

interface AccountLifecycleOptions {
  confirm: (step: 1 | 2) => Promise<boolean>
  reLaunch: (options: { url: string }) => void | Promise<void>
}

export function useAccountLifecycle(options: AccountLifecycleOptions) {
  const authStore = useAuthStore()
  const deleting = ref(false)
  const error = ref('')
  const submitted = ref(false)
  const navigationError = ref('')

  async function navigateHome(): Promise<boolean> {
    navigationError.value = ''
    try {
      await options.reLaunch({ url: '/pages/index/index' })
      return true
    } catch {
      navigationError.value = '删除申请已提交，请手动返回首页'
      return false
    }
  }

  async function returnHome(): Promise<boolean> {
    if (!submitted.value) return false
    return navigateHome()
  }

  async function requestDeletion(): Promise<boolean> {
    if (deleting.value || submitted.value) return false
    deleting.value = true
    error.value = ''
    try {
      if (!await options.confirm(1)) return false
      if (!await options.confirm(2)) return false
    } catch {
      return false
    }
    try {
      await userApi.requestDeletion()
    } catch {
      error.value = '删除申请提交失败，请稍后重试'
      return false
    }
    submitted.value = true
    authStore.logout()
    await navigateHome()
    deleting.value = false
    return true
  }

  async function runRequestDeletion(): Promise<boolean> {
    try {
      return await requestDeletion()
    } finally {
      deleting.value = false
    }
  }

  return {
    deleting,
    error,
    submitted,
    navigationError,
    requestDeletion: runRequestDeletion,
    returnHome,
  }
}
