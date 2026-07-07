import { ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import type { CurrentAccount, SendVerifyCodePayload } from '@/types'

/**
 * 认证模块：登录/注册/审核状态
 *
 * 登录已接入真实后端 JWT 接口；注册、验证码和重新提交审核等待后端接口落地。
 */

/** mock 网络延迟 */
function mockDelay(ms = 800): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function useAuth() {
  const authStore = useAuthStore()
  const loading = ref(false)
  const errorMsg = ref('')
  const codeSending = ref(false)
  const codeCountdown = ref(0)

  function handleError(err: unknown) {
    if (err instanceof Error) {
      errorMsg.value = err.message
    } else {
      errorMsg.value = '操作失败，请稍后重试'
    }
  }

  /**
   * 发送邮箱验证码（mock）
   * 真实实现：await authApi.sendVerifyCode(payload)
   */
  async function sendVerifyCode(payload: SendVerifyCodePayload): Promise<boolean> {
    codeSending.value = true
    errorMsg.value = ''
    try {
      await mockDelay(600)
      // mock：不校验邮箱真实可达，仅触发倒计时
      startCountdown(60)
      uni.showToast({ title: '验证码已发送至 ' + payload.email, icon: 'none' })
      return true
    } catch (err) {
      handleError(err)
      return false
    } finally {
      codeSending.value = false
    }
  }

  let countdownTimer: ReturnType<typeof setInterval> | null = null
  function startCountdown(seconds: number) {
    codeCountdown.value = seconds
    if (countdownTimer) clearInterval(countdownTimer)
    countdownTimer = setInterval(() => {
      codeCountdown.value--
      if (codeCountdown.value <= 0) {
        if (countdownTimer) clearInterval(countdownTimer)
        countdownTimer = null
      }
    }, 1000)
  }

  /** 登录并按后端返回的账号状态跳转。 */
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
    } catch (err) {
      handleError(err)
      return false
    } finally {
      loading.value = false
    }
  }

  /**
   * 注册（mock）
   * 真实实现：await authStore.register(payload)
   */
  async function register(payload: {
    realName: string
    nickname?: string
    email: string
    emailVerifyCode: string
    password: string
    inviteCode: string
    graduationYear?: number
    className?: string
    major?: string
  }): Promise<boolean> {
    loading.value = true
    errorMsg.value = ''
    try {
      await mockDelay(1200)
      // mock：验证码 123456 视为有效；其余基础校验由页面完成
      if (payload.emailVerifyCode !== '123456') {
        throw new Error('邮箱验证码不正确')
      }
      // mock：注册成功，进入待审核
      uni.redirectTo({ url: '/pages/auth/pending' })
      return true
    } catch (err) {
      handleError(err)
      return false
    } finally {
      loading.value = false
    }
  }

  /**
   * REJECTED 用户重新提交审核（mock）
   * 真实实现：await authApi.reapply(payload)
   */
  async function reapply(payload: {
    realName: string
    className?: string
    major?: string
  }): Promise<boolean> {
    loading.value = true
    errorMsg.value = ''
    try {
      await mockDelay(1000)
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
      uni.reLaunch({ url: '/pages/dashboard/index' })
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
    codeSending,
    codeCountdown,
    sendVerifyCode,
    login,
    register,
    reapply,
    logout,
    redirectByStatus,
  }
}
