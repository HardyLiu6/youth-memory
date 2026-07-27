import { getCurrentScope, onScopeDispose, ref } from 'vue'
import { authApi } from '@/api'
import { ymToast } from '@/modules/feedback/use-feedback'
import { getAuthErrorMessage } from '@/modules/auth/error-message'
import {
  getAccountDestinationUrl,
  resolveAccountDestination,
} from '@/modules/auth/page-access'
import {
  getInvalidSessionUrl,
  getInvalidSessionView,
} from '@/modules/auth/session-failure'
import { useAuthStore } from '@/stores/auth'
import type {
  CurrentAccount,
  ReapplyPayload,
  RegisterPayload,
  SendVerifyCodePayload,
} from '@/types'

/** 认证用例编排：注册、登录、审核状态和客户端会话跳转。 */
export function useAuth() {
  const authStore = useAuthStore()
  const loading = ref(false)
  const errorMsg = ref('')
  const codeSending = ref(false)
  const codeCountdown = ref(0)

  function handleError(error: unknown) {
    errorMsg.value = getAuthErrorMessage(error)
  }

  let countdownTimer: ReturnType<typeof setInterval> | null = null
  function stopCountdown() {
    if (!countdownTimer) return
    clearInterval(countdownTimer)
    countdownTimer = null
  }

  function startCountdown(seconds: number) {
    codeCountdown.value = seconds
    stopCountdown()
    countdownTimer = setInterval(() => {
      codeCountdown.value--
      if (codeCountdown.value <= 0) {
        stopCountdown()
      }
    }, 1000)
  }

  if (getCurrentScope()) {
    onScopeDispose(stopCountdown)
  }

  async function sendVerifyCode(payload: SendVerifyCodePayload): Promise<boolean> {
    codeSending.value = true
    errorMsg.value = ''
    try {
      await authApi.sendVerifyCode({
        email: payload.email.trim().toLowerCase(),
        purpose: 'REGISTER',
      })
      startCountdown(60)
      ymToast({ title: '验证码已发送', icon: 'none' })
      return true
    } catch (error) {
      handleError(error)
      return false
    } finally {
      codeSending.value = false
    }
  }

  async function login(email: string, password: string): Promise<boolean> {
    loading.value = true
    errorMsg.value = ''
    try {
      await authStore.login({
        email: email.trim().toLowerCase(),
        password,
      })
      if (authStore.account) {
        redirectByStatus(authStore.account)
      }
      return true
    } catch (error) {
      handleError(error)
      return false
    } finally {
      loading.value = false
    }
  }

  async function register(payload: RegisterPayload): Promise<boolean> {
    loading.value = true
    errorMsg.value = ''
    const email = payload.email.trim().toLowerCase()
    const password = payload.password

    try {
      await authStore.register({ ...payload, email })
    } catch (error) {
      handleError(error)
      loading.value = false
      return false
    }

    try {
      await authStore.login({ email, password })
      if (authStore.account) {
        redirectByStatus(authStore.account)
      }
    } catch {
      authStore.logout()
      errorMsg.value = '申请已提交，请登录查看审核状态'
      uni.redirectTo({
        url: '/pages/auth/index?view=login&notice=application-submitted',
      })
    } finally {
      loading.value = false
    }
    return true
  }

  async function reapply(payload: ReapplyPayload): Promise<boolean> {
    loading.value = true
    errorMsg.value = ''
    try {
      try {
        await authApi.reapply(payload)
      } catch (error) {
        handleError(error)
        return false
      }

      try {
        await authStore.fetchAccount()
        if (authStore.account) {
          redirectByStatus(authStore.account)
        }
      } catch (error) {
        const invalidView = getInvalidSessionView(error)
        if (invalidView) {
          handleError(error)
          uni.reLaunch({ url: getInvalidSessionUrl(invalidView) })
          return true
        }
        authStore.clearAccountSnapshot()
        errorMsg.value = '申请已提交，状态暂未刷新，请稍后刷新'
        uni.redirectTo({
          url: '/pages/auth/index?view=pending&notice=reapply-refresh-pending',
        })
      }
      return true
    } finally {
      loading.value = false
    }
  }

  async function refreshAccount(): Promise<boolean> {
    if (!authStore.token) return false

    loading.value = true
    errorMsg.value = ''
    try {
      await authStore.fetchAccount()
      if (authStore.account && authStore.account.accountStatus !== 'PENDING') {
        redirectByStatus(authStore.account)
      }
      return true
    } catch (error) {
      handleError(error)
      const invalidView = getInvalidSessionView(error)
      if (invalidView) {
        uni.reLaunch({ url: getInvalidSessionUrl(invalidView) })
      }
      return false
    } finally {
      loading.value = false
    }
  }

  function redirectByStatus(account: CurrentAccount) {
    const destination = resolveAccountDestination(account.accountStatus)
    if (!destination) return
    if (destination === 'dashboard') {
      uni.reLaunch({ url: getAccountDestinationUrl(destination) })
      return
    }
    if (destination === 'disabled') {
      authStore.logout()
      errorMsg.value = '账号当前不可用，请联系管理员'
      uni.reLaunch({ url: getAccountDestinationUrl(destination) })
      return
    }
    uni.redirectTo({ url: getAccountDestinationUrl(destination) })
  }

  function logout() {
    authStore.logout()
    uni.reLaunch({ url: '/pages/index/index' })
  }

  return {
    loading,
    errorMsg,
    codeSending,
    codeCountdown,
    sendVerifyCode,
    login,
    register,
    reapply,
    refreshAccount,
    logout,
    redirectByStatus,
  }
}
