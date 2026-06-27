import { ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import type { CurrentAccount } from '@/types'
import { ApiError } from '@/api'

/**
 * 认证模块：登录/注册/审核状态
 */
export function useAuth() {
  const authStore = useAuthStore()
  const loading = ref(false)
  const errorMsg = ref('')

  function handleError(err: unknown) {
    if (err instanceof ApiError) {
      if (err.code === 'ACCOUNT_PENDING') {
        errorMsg.value = '账号正在审核中，请耐心等待管理员审核'
      } else if (err.code === 'ACCOUNT_DISABLED') {
        errorMsg.value = '账号已被禁用，请联系管理员'
      } else {
        errorMsg.value = err.message
      }
    } else {
      errorMsg.value = '操作失败，请稍后重试'
    }
  }

  async function login(email: string, password: string): Promise<boolean> {
    loading.value = true
    errorMsg.value = ''
    try {
      await authStore.login({ email: email.trim().toLowerCase(), password })
      const acc = authStore.account as CurrentAccount
      redirectByStatus(acc)
      return true
    } catch (err) {
      handleError(err)
      return false
    } finally {
      loading.value = false
    }
  }

  async function register(payload: {
    realName: string
    nickname?: string
    email: string
    password: string
    inviteCode: string
    className?: string
    major?: string
  }): Promise<boolean> {
    loading.value = true
    errorMsg.value = ''
    try {
      await authStore.register({
        ...payload,
        email: payload.email.trim().toLowerCase(),
      })
      uni.redirectTo({ url: '/pages/auth/pending' })
      return true
    } catch (err) {
      handleError(err)
      return false
    } finally {
      loading.value = false
    }
  }

  function redirectByStatus(acc: CurrentAccount) {
    if (acc.accountStatus === 'ACTIVE') {
      uni.switchTab({ url: '/pages/food-map/index' })
    } else if (acc.accountStatus === 'PENDING') {
      uni.redirectTo({ url: '/pages/auth/pending' })
    } else if (acc.accountStatus === 'REJECTED') {
      uni.redirectTo({ url: '/pages/auth/pending' })
    } else if (acc.accountStatus === 'DISABLED') {
      authStore.logout()
      uni.redirectTo({ url: '/pages/auth/login' })
    }
  }

  function logout() {
    authStore.logout()
    uni.reLaunch({ url: '/pages/index/index' })
  }

  return {
    loading,
    errorMsg,
    login,
    register,
    logout,
    redirectByStatus,
  }
}
