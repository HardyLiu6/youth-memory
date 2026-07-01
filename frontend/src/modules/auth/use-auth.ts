import { ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import type { CurrentAccount, SendVerifyCodePayload } from '@/types'

/**
 * 认证模块：登录/注册/审核状态
 *
 * 当前为 mock 实现：本地模拟网络请求与后端响应，不调用真实接口。
 * 后端实现完成后，将各 mock 方法体内的延迟与本地判定替换为 authApi 真实调用即可。
 * 路由守卫暂未加入，待前后端联调通过后再补全。
 */

/** mock 网络延迟 */
function mockDelay(ms = 800): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** mock 令牌 */
function mockToken(): string {
  return 'mock.' + Math.random().toString(36).slice(2) + '.' + Date.now().toString(36)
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

  /**
   * 登录（mock）
   * 真实实现：await authStore.login({ email, password })
   */
  async function login(email: string, password: string): Promise<boolean> {
    loading.value = true
    errorMsg.value = ''
    try {
      await mockDelay()
      // mock：密码非空即通过，构造 ACTIVE 账号
      if (!password) throw new Error('请输入密码')
      const acc: CurrentAccount = {
        userId: 'mock-user-001',
        role: 'USER',
        accountStatus: 'ACTIVE',
        capabilities: ['food-map', 'classmates', 'profile'],
      }
      authStore.token = mockToken()
      authStore.account = acc
      redirectByStatus(acc)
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
