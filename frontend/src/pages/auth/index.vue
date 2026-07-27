<template>
  <view class="auth-page">
    <view class="auth-hero">
      <view class="hero-noise" />
      <view class="hero-strip" />
      <view class="hero-top">
        <view class="hero-logo">
          <view class="hero-stamp">档</view>
          <view class="hero-logo-text">
            <view class="cn">青春档案馆</view>
            <view class="en">YOUTH MEMORY</view>
          </view>
        </view>
        <view class="hero-edition">VOL. 2026</view>
      </view>
      <view class="hero-body">
        <view class="hero-eyebrow"><view class="hero-line" />毕业纪念 · 城市联系</view>
        <view class="hero-title">把大学<text class="accent">存档</text>，<br />把未来<text class="accent">连起来</text>。</view>
        <view class="hero-tagline">
          面向毕业同学的轻量级纪念与联系平台。经过审核的同学，自愿以城市级信息加入"蹭饭地图"。
        </view>
        <view class="hero-desc">
          其他已验证同学据此建立联系，并随时可撤回展示。成员可信、城市级展示、低维护成本。
        </view>
      </view>
      <view class="hero-foot">
        <view class="hero-foot-item"><view class="k">邀请制</view><view class="v">可信成员边界</view></view>
        <view class="hero-foot-item"><view class="k">城市级</view><view class="v">隐私默认保护</view></view>
        <view class="hero-foot-item"><view class="k">响应式 H5</view><view class="v">首发平台</view></view>
      </view>
    </view>

    <view class="auth-panel">
      <view class="panel-noise" />
      <view class="panel-scroll ym-scroll-y">
        <view class="panel-center">
          <!-- 登录视图 -->
          <view v-show="view === 'login'" class="auth-card" :class="cardAnimClass">
            <view class="card-eyebrow">SIGN IN</view>
            <view class="card-title">欢迎回来</view>
            <view class="card-sub">用同学身份重新打开这本纪念册。</view>

            <view class="field">
              <view class="field-label">登录邮箱<text class="req">*</text></view>
              <view class="field-control" :class="{ error: !!errors.email, success: emailOk && !errors.email }">
                <view class="field-icon"><view class="ym-svg" v-html="iconMail" /></view>
                <input
                  class="field-input"
                  type="text"
                  v-model="loginForm.email"
                  placeholder="name@university.edu.cn"
                  aria-label="登录邮箱"
                  :aria-invalid="Boolean(errors.email)"
                  :aria-describedby="errors.email ? 'login-email-error' : undefined"
                  v-login-input-a11y="{
                    label: '登录邮箱',
                    invalid: Boolean(errors.email),
                    describedBy: errors.email ? 'login-email-error' : undefined,
                  }"
                  @input="errors.email = ''"
                />
              </view>
              <view id="login-email-error" v-if="errors.email" class="field-hint danger" role="alert" aria-live="polite" aria-atomic="true">{{ errors.email }}</view>
            </view>

            <view class="field">
              <view class="field-label">密码<text class="req">*</text></view>
              <view class="field-control" :class="{ error: !!errors.password }">
                <view class="field-icon"><view class="ym-svg" v-html="iconLock" /></view>
                <input
                  class="field-input"
                  :type="showPassword ? 'text' : 'password'"
                  v-model="loginForm.password"
                  placeholder="至少 12 位"
                  aria-label="密码"
                  :aria-invalid="Boolean(errors.password)"
                  :aria-describedby="errors.password ? 'login-password-error' : undefined"
                  v-login-input-a11y="{
                    label: '密码',
                    invalid: Boolean(errors.password),
                    describedBy: errors.password ? 'login-password-error' : undefined,
                  }"
                  @input="errors.password = ''"
                />
                <view class="field-toggle" @tap.stop="showPassword = !showPassword">
                  <view class="ym-svg" v-html="showPassword ? iconEyeClose : iconEye" />
                </view>
              </view>
              <view id="login-password-error" v-if="errors.password" class="field-hint danger" role="alert" aria-live="polite" aria-atomic="true">{{ errors.password }}</view>
            </view>

            <view v-if="errorMsg" class="auth-error" role="alert" aria-live="polite" aria-atomic="true">
              <view class="ym-svg sm" v-html="iconWarning" />
              <text>{{ errorMsg }}</text>
            </view>

            <button class="ym-btn primary" :class="{ loading }" :disabled="loading" @tap.stop="onLogin">
              <text v-if="!loading" class="btn-label">进入档案馆</text>
              <text v-else class="btn-label spinner" />
            </button>

            <view class="trust-note">
              <view class="ym-svg sm" v-html="iconShield" />
              <view class="trust-text">登录邮箱仅用于身份认证，不会出现在同学录、地图或公开页面。</view>
            </view>

            <view class="switch-link">
              还没有账号？<text class="link" @tap.stop="switchView('register')">凭邀请码注册</text>
            </view>
          </view>

          <!-- 注册视图 -->
          <view v-show="view === 'register'" class="auth-card" :class="cardAnimClass">
            <view class="card-eyebrow">REGISTER</view>
            <view class="card-title">{{ regStepTitle }}</view>
            <view class="card-sub">{{ regStepSub }}</view>

            <view class="stepper">
              <view class="stepper-item" :class="{ active: regStep === 1, done: regStep > 1 }">
                <view class="stepper-num">{{ regStep > 1 ? '✓' : '1' }}</view>
                <text>创建账号</text>
              </view>
              <view class="stepper-divider" />
              <view class="stepper-item" :class="{ active: regStep === 2 }">
                <view class="stepper-num">2</view>
                <text>完善资料</text>
              </view>
            </view>

            <template v-if="regStep === 1">
              <view class="field">
                <view class="field-label">邀请码<text class="req">*</text></view>
                <view class="field-control invite-control" :class="{ error: !!errors.inviteCode }">
                  <view class="field-icon"><view class="ym-svg" v-html="iconInvite" /></view>
                  <input class="field-input" type="text" v-model="regForm.inviteCode" placeholder="向管理员索取" @input="errors.inviteCode = ''" />
                </view>
                <view class="field-hint">邀请码仅在创建时显示一次，校验有效期与剩余次数。</view>
              </view>

              <view class="field">
                <view class="field-label">登录邮箱<text class="req">*</text></view>
                <view class="field-control" :class="{ error: !!errors.email, success: emailOk && !errors.email }">
                  <view class="field-icon"><view class="ym-svg" v-html="iconMail" /></view>
                  <input class="field-input" type="text" v-model="regForm.email" placeholder="仅作登录账号，不公开" @input="errors.email = ''" />
                </view>
                <view class="field-hint">邮箱验证码用于防止机器人注册，管理员仍需人工审核。</view>
              </view>

              <view class="field">
                <view class="field-label">邮箱验证码<text class="req">*</text></view>
                <view class="field-control" :class="{ error: !!errors.emailVerifyCode, success: codeOk && !errors.emailVerifyCode }">
                  <view class="field-icon"><view class="ym-svg" v-html="iconCode" /></view>
                  <input class="field-input code-input" type="number" v-model="regForm.emailVerifyCode" placeholder="6 位数字" maxlength="6" @input="errors.emailVerifyCode = ''" />
                  <button class="send-code-btn" :class="{ disabled: codeCountdown > 0 || codeSending }" :disabled="codeCountdown > 0 || codeSending" @tap.stop="onSendCode">
                    {{ codeCountdown > 0 ? codeCountdown + 's 后重发' : '发送验证码' }}
                  </button>
                </view>
                <view class="field-hint">同一邮箱每分钟最多请求 1 次，验证码 5 分钟内有效。</view>
              </view>

              <view class="field">
                <view class="field-label">设置密码<text class="req">*</text></view>
                <view class="field-control" :class="{ error: !!errors.password }">
                  <view class="field-icon"><view class="ym-svg" v-html="iconLock" /></view>
                  <input class="field-input" :type="showPassword ? 'text' : 'password'" v-model="regForm.password" placeholder="至少 12 位" @input="errors.password = ''" />
                  <view class="field-toggle" @tap.stop="showPassword = !showPassword">
                    <view class="ym-svg" v-html="showPassword ? iconEyeClose : iconEye" />
                  </view>
                </view>
                <view class="pwd-strength" :class="pwdStrengthClass">
                  <view class="bar" /><view class="bar" /><view class="bar" />
                </view>
                <view class="pwd-strength-label" :style="{ color: pwdLabelColor }">{{ pwdLabelText }}</view>
              </view>

              <view class="field">
                <view class="field-label">确认密码<text class="req">*</text></view>
                <view class="field-control" :class="{ error: !!errors.confirm, success: confirmOk && !errors.confirm }">
                  <view class="field-icon"><view class="ym-svg" v-html="iconLock" /></view>
                  <input class="field-input" :type="showConfirm ? 'text' : 'password'" v-model="confirmPassword" placeholder="再次输入密码" @input="errors.confirm = ''" />
                  <view class="field-toggle" @tap.stop="showConfirm = !showConfirm">
                    <view class="ym-svg" v-html="showConfirm ? iconEyeClose : iconEye" />
                  </view>
                </view>
                <view class="match-hint" :class="confirmOk ? 'ok' : 'no'">{{ matchHintText }}</view>
              </view>
            </template>

            <template v-else>
              <view class="field">
                <view class="field-label">真实姓名<text class="req">*</text></view>
                <view class="field-control" :class="{ error: !!errors.realName }">
                  <view class="field-icon"><view class="ym-svg" v-html="iconUser" /></view>
                  <input class="field-input" type="text" v-model="regForm.realName" placeholder="仅管理员审核可见，默认不展示" @input="errors.realName = ''" />
                </view>
              </view>

              <view class="field">
                <view class="field-label">昵称<text class="opt">选填</text></view>
                <view class="field-control">
                  <view class="field-icon"><view class="ym-svg" v-html="iconUser" /></view>
                  <input class="field-input" type="text" v-model="regForm.nickname" placeholder='未填时展示脱敏姓名或"同学"' />
                </view>
              </view>

              <view class="field-row">
                <view class="field">
                  <view class="field-label">毕业年份<text class="opt">选填</text></view>
                  <view class="field-control" :class="{ error: !!errors.graduationYear }">
                    <view class="field-icon"><view class="ym-svg" v-html="iconCap" /></view>
                    <input class="field-input" type="text" v-model="regForm.graduationYear" placeholder="如 2026" @input="errors.graduationYear = ''" />
                  </view>
                  <view v-if="errors.graduationYear" class="field-hint danger">{{ errors.graduationYear }}</view>
                </view>
                <view class="field">
                  <view class="field-label">班级<text class="opt">选填</text></view>
                  <view class="field-control">
                    <view class="field-icon"><view class="ym-svg" v-html="iconClass" /></view>
                    <input class="field-input" type="text" v-model="regForm.className" placeholder="如 计算机2班" />
                  </view>
                </view>
              </view>

              <view class="field">
                <view class="field-label">专业<text class="opt">选填</text></view>
                <view class="field-control">
                  <view class="field-icon"><view class="ym-svg" v-html="iconMajor" /></view>
                  <input class="field-input" type="text" v-model="regForm.major" placeholder="审核辅助信息" />
                </view>
              </view>
            </template>

            <view v-if="errorMsg" class="auth-error">
              <view class="ym-svg sm" v-html="iconWarning" />
              <text>{{ errorMsg }}</text>
            </view>

            <button v-if="regStep === 1" class="ym-btn primary" :class="{ loading }" :disabled="loading" @tap.stop="goToStep2">
              <text v-if="!loading" class="btn-label">继续完善资料</text>
              <text v-else class="btn-label spinner" />
            </button>
            <button v-if="regStep === 1" class="ym-btn ghost preview-details-btn" :disabled="loading" @tap.stop="previewRegisterDetails">
              <text class="btn-label">先查看完善资料</text>
            </button>
            <view v-else class="btn-row">
              <button class="ym-btn ghost" @tap.stop="regStep = 1">返回</button>
              <button class="ym-btn primary" :class="{ loading }" :disabled="loading" @tap.stop="onRegister">
                <text v-if="!loading" class="btn-label">提交注册申请</text>
                <text v-else class="btn-label spinner" />
              </button>
            </view>

            <view class="trust-note" v-if="regStep === 2">
              <view class="ym-svg sm" v-html="iconShield" />
              <view class="trust-text">真实姓名仅用于审核，默认不在同学录展示。联系方式需登录后单独填写，与登录邮箱分离。</view>
            </view>

            <view class="switch-link">
              已有账号？<text class="link" @tap.stop="switchView('login')">直接登录</text>
            </view>
          </view>

          <!-- 审核中视图 -->
          <view v-show="view === 'pending'" class="auth-card" :class="cardAnimClass">
            <view class="card-eyebrow">PENDING REVIEW</view>
            <view class="card-title">审核中</view>
            <view class="card-sub">你的注册已提交，管理员确认同学身份后即可进入。</view>

            <view class="pending-illus">
              <view class="pending-ring">
                <view class="ym-svg" v-html="iconClock" />
              </view>
            </view>

            <view v-if="hasSession" class="pending-card">
              <view class="card-h4">当前状态</view>
              <view class="pending-info">
                <view class="row"><text class="k">审核进度</text><text class="v" style="color:#c46f3f">等待审核</text></view>
              </view>
            </view>
            <view v-else class="pending-card">
              <view class="card-h4">查看审核进度</view>
              <view class="card-sub">登录后可刷新账号状态并查看审核结果。</view>
            </view>

            <view class="pending-card">
              <view class="card-h4">接下来</view>
              <view class="step-list">
                <view class="step done">
                  <view class="step-dot">✓</view>
                  <view class="step-text"><view class="t">提交注册</view><view class="d">邀请码已核销，账号已创建</view></view>
                </view>
                <view class="step now">
                  <view class="step-dot">2</view>
                  <view class="step-text"><view class="t">管理员审核</view><view class="d">通常在 1–2 个工作日内完成</view></view>
                </view>
                <view class="step todo">
                  <view class="step-dot">3</view>
                  <view class="step-text"><view class="t">审核通过</view><view class="d">登录后完善资料与蹭饭地图</view></view>
                </view>
              </view>
            </view>

            <view v-if="errorMsg" class="auth-error">
              <view class="ym-svg sm" v-html="iconWarning" />
              <text>{{ errorMsg }}</text>
            </view>
            <button v-if="hasSession" class="ym-btn ghost" :disabled="loading" @tap.stop="onRefresh">刷新状态</button>
            <button v-else class="ym-btn primary" @tap.stop="switchView('login')">登录查看审核状态</button>
            <view class="switch-link" style="margin-top:36rpx"><text class="link" @tap.stop="switchView('login')">返回登录</text></view>
          </view>

          <!-- 未通过视图 -->
          <view v-show="view === 'rejected'" class="auth-card" :class="cardAnimClass">
            <view class="card-eyebrow">REJECTED · 可重新提交</view>
            <view class="card-title">审核未通过</view>
            <view class="card-sub">别担心，修改资料后可以重新提交审核。</view>

            <template v-if="hasSession">
            <view v-if="rejectionReason" class="reject-banner">
              <view class="ym-svg sm" v-html="iconWarning" />
              <view>
                <view class="rt">管理员备注</view>
                <view class="rd">{{ rejectionReason }}</view>
              </view>
            </view>

            <view class="field">
              <view class="field-label">昵称<text class="opt">选填</text></view>
              <view class="field-control">
                <view class="field-icon"><view class="ym-svg" v-html="iconUser" /></view>
                <input class="field-input" type="text" v-model="reapplyForm.nickname" placeholder="未填时展示脱敏姓名或同学" />
              </view>
            </view>

            <view class="field">
              <view class="field-label">真实姓名<text class="req">*</text></view>
              <view class="field-control" :class="{ error: !!errors.realName }">
                <view class="field-icon"><view class="ym-svg" v-html="iconUser" /></view>
                <input class="field-input" type="text" v-model="reapplyForm.realName" placeholder="仅管理员审核可见，默认不展示" @input="errors.realName = ''" />
              </view>
            </view>

            <view class="field-row">
              <view class="field">
                <view class="field-label">毕业年份<text class="opt">选填</text></view>
                <view class="field-control" :class="{ error: !!errors.graduationYear }">
                  <view class="field-icon"><view class="ym-svg" v-html="iconCap" /></view>
                  <input class="field-input" type="text" v-model="reapplyForm.graduationYear" placeholder="如 2026" @input="errors.graduationYear = ''" />
                </view>
                <view v-if="errors.graduationYear" class="field-hint danger">{{ errors.graduationYear }}</view>
              </view>
              <view class="field">
                <view class="field-label">班级<text class="opt">选填</text></view>
                <view class="field-control">
                  <view class="field-icon"><view class="ym-svg" v-html="iconClass" /></view>
                  <input class="field-input" type="text" v-model="reapplyForm.className" placeholder="如 计算机2班" />
                </view>
              </view>
            </view>

            <view class="field">
              <view class="field-label">专业<text class="opt">选填</text></view>
              <view class="field-control">
                <view class="field-icon"><view class="ym-svg" v-html="iconMajor" /></view>
                <input class="field-input" type="text" v-model="reapplyForm.major" placeholder="审核辅助信息" />
              </view>
            </view>

            <view v-if="errorMsg" class="auth-error">
              <view class="ym-svg sm" v-html="iconWarning" />
              <text>{{ errorMsg }}</text>
            </view>

            <button class="ym-btn film" :class="{ loading }" :disabled="loading" @tap.stop="onReapply">
              <text v-if="!loading" class="btn-label">修改并重新提交</text>
              <text v-else class="btn-label spinner" />
            </button>

            <view class="trust-note">
              <view class="ym-svg sm" v-html="iconShield" />
              <view class="trust-text">登录邮箱不可更改；如需更换账号请联系管理员。</view>
            </view>
            </template>

            <template v-else>
              <view class="pending-card">
                <view class="card-h4">登录后重新提交</view>
                <view class="card-sub">请先登录，以读取最新审核结果并修改资料。</view>
              </view>
              <button class="ym-btn primary" @tap.stop="switchView('login')">登录查看审核状态</button>
            </template>

            <view class="switch-link"><text class="link" @tap.stop="switchView('login')">返回登录</text></view>
          </view>

          <!-- 账号不可用视图 -->
          <view v-show="view === 'disabled'" class="auth-card" :class="cardAnimClass">
            <view class="card-eyebrow">ACCOUNT UNAVAILABLE</view>
            <view class="card-title">账号暂不可用</view>
            <view class="card-sub">当前账号无法继续访问档案馆。如需恢复使用，请联系管理员核对账号状态。</view>
            <button class="ym-btn primary" @tap.stop="switchView('login')">返回登录</button>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, reactive, computed, type DirectiveBinding } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { useAuth } from '@/modules/auth/use-auth'
import { ymToast } from '@/modules/feedback/use-feedback'
import { getAuthErrorMessage } from '@/modules/auth/error-message'
import { useAuthStore } from '@/stores/auth'
import { buildReapplyPayload } from './form'
import {
  syncNativeInputAccessibility,
  type NativeInputAccessibilityOptions,
} from './input-accessibility'
import {
  getAuthNoticeMessage,
  getRejectionReason,
  restoreAuthPageSession,
  type AuthView,
} from './runtime'
import {
  iconMail, iconLock, iconEye, iconEyeClose, iconShield, iconWarning,
  iconInvite, iconCode, iconUser, iconCap, iconClass, iconMajor, iconClock,
} from '@/modules/auth/icons'

const {
  loading, errorMsg, codeSending, codeCountdown,
  sendVerifyCode, login, register, reapply, refreshAccount,
} = useAuth()
const authStore = useAuthStore()

function syncLoginInputHost(
  element: Element,
  binding: DirectiveBinding<NativeInputAccessibilityOptions>,
) {
  syncNativeInputAccessibility(element, binding.value)
}

const vLoginInputA11y = {
  mounted: syncLoginInputHost,
  updated: syncLoginInputHost,
}

const view = ref<AuthView>('login')
const regStep = ref(1)
const showPassword = ref(false)
const showConfirm = ref(false)
const confirmPassword = ref('')
const animKey = ref(0)

const loginForm = reactive({ email: '', password: '' })
const regForm = reactive({
  inviteCode: '', email: '', emailVerifyCode: '', password: '',
  realName: '', nickname: '', graduationYear: '', className: '', major: '',
})
const reapplyForm = reactive({ realName: '', nickname: '', graduationYear: '', className: '', major: '' })
const errors = reactive<Record<string, string>>({})

const emailOk = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(regForm.email.trim()))
const codeOk = computed(() => /^\d{6}$/.test(regForm.emailVerifyCode))
const confirmOk = computed(() => !!confirmPassword.value && regForm.password === confirmPassword.value)
const hasSession = computed(() => Boolean(authStore.token))
const rejectionReason = computed(() => getRejectionReason(authStore.account))

const regStepTitle = computed(() => regStep.value === 1 ? '创建账号' : '完善资料')
const regStepSub = computed(() => regStep.value === 1 ? '凭邀请码加入档案馆，开始建立同学身份。' : '这些信息用于管理员审核同学身份。')

const cardAnimClass = computed(() => 'anim-' + (animKey.value % 2))

const pwdScore = computed(() => {
  const v = regForm.password
  let s = 0
  if (v.length >= 12) s++
  if (/[A-Z]/.test(v) && /[a-z]/.test(v)) s++
  if (/\d/.test(v) && /[^A-Za-z0-9]/.test(v)) s++
  return s
})
const pwdStrengthClass = computed(() => (pwdScore.value ? 's' + pwdScore.value : ''))
const pwdLabelText = computed(() => ['建议混合大小写字母、数字与符号', '密码偏弱，建议增加长度或符号', '密码强度中等', '密码强度良好'][pwdScore.value])
const pwdLabelColor = computed(() => ['var(--ym-text-light)', 'var(--ym-danger)', '#c46f3f', 'var(--ym-success)'][pwdScore.value])
const matchHintText = computed(() => {
  if (!confirmPassword.value) return '两次输入的密码需一致'
  return confirmOk.value ? '密码一致' : '两次输入的密码不一致'
})

function switchView(next: AuthView) {
  Object.keys(errors).forEach(k => (errors[k] = ''))
  errorMsg.value = ''
  if (next === 'register') regStep.value = 1
  view.value = next
  animKey.value++
}

function onLogin() {
  errors.email = ''
  errors.password = ''
  let valid = true
  if (!loginForm.email.trim()) { errors.email = '请输入邮箱'; valid = false }
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginForm.email.trim())) { errors.email = '邮箱格式不正确'; valid = false }
  if (!loginForm.password) { errors.password = '请输入密码'; valid = false }
  if (!valid) return
  login(loginForm.email.trim().toLowerCase(), loginForm.password)
}

async function onSendCode() {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(regForm.email.trim())) {
    errors.email = '请先填写正确的邮箱'
    ymToast({ title: '请先填写正确的邮箱', icon: 'none' })
    return
  }
  await sendVerifyCode({ email: regForm.email.trim().toLowerCase(), purpose: 'REGISTER' })
}

function clearAccountErrors() {
  errors.inviteCode = ''
  errors.email = ''
  errors.emailVerifyCode = ''
  errors.password = ''
  errors.confirm = ''
}

function validateAccountStep() {
  clearAccountErrors()
  let valid = true
  if (!regForm.inviteCode.trim()) { errors.inviteCode = '请输入邀请码'; valid = false }
  if (!regForm.email.trim()) { errors.email = '请输入邮箱'; valid = false }
  else if (!emailOk.value) { errors.email = '邮箱格式不正确'; valid = false }
  if (!/^\d{6}$/.test(regForm.emailVerifyCode)) { errors.emailVerifyCode = '请输入 6 位数字验证码'; valid = false }
  if (!regForm.password) { errors.password = '请输入密码'; valid = false }
  else if (regForm.password.length < 12) { errors.password = '密码至少 12 位'; valid = false }
  if (!confirmOk.value) { errors.confirm = '两次输入的密码不一致'; valid = false }
  return valid
}

function enterRegisterDetailsStep() {
  regStep.value = 2
  animKey.value++
}

function goToStep2() {
  if (!validateAccountStep()) return
  enterRegisterDetailsStep()
}

function previewRegisterDetails() {
  clearAccountErrors()
  enterRegisterDetailsStep()
}

function parseOptionalGraduationYear(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return undefined
  const year = Number(trimmed)
  return Number.isInteger(year) ? year : undefined
}

function validateProfileStep() {
  errors.realName = ''
  errors.graduationYear = ''
  let valid = true
  if (!regForm.realName.trim()) { errors.realName = '请输入真实姓名'; valid = false }
  if (regForm.realName.trim().length > 64) { errors.realName = '姓名不超过 64 个字符'; valid = false }

  const graduationYear = parseOptionalGraduationYear(regForm.graduationYear)
  if (regForm.graduationYear.trim() && (!graduationYear || graduationYear < 1990 || graduationYear > 2100)) {
    errors.graduationYear = '毕业年份需为 1990-2100 之间的年份'
    valid = false
  }
  return valid
}

async function onRegister() {
  if (!validateAccountStep()) {
    regStep.value = 1
    return
  }
  if (!validateProfileStep()) return

  await register({
    realName: regForm.realName.trim(),
    nickname: regForm.nickname.trim() || undefined,
    graduationYear: parseOptionalGraduationYear(regForm.graduationYear),
    email: regForm.email.trim().toLowerCase(),
    emailVerifyCode: regForm.emailVerifyCode,
    password: regForm.password,
    inviteCode: regForm.inviteCode.trim(),
    className: regForm.className.trim() || undefined,
    major: regForm.major.trim() || undefined,
  })
}

async function onReapply() {
  errors.realName = ''
  errors.graduationYear = ''
  if (!reapplyForm.realName.trim()) { errors.realName = '请输入真实姓名'; return }
  const payload = buildReapplyPayload(reapplyForm)
  if (reapplyForm.graduationYear.trim() && payload.graduationYear === null) {
    errors.graduationYear = '毕业年份需为 1990-2100 之间的年份'
    return
  }
  await reapply(payload)
}

async function onRefresh() {
  if (!hasSession.value) {
    switchView('login')
    return
  }
  await refreshAccount()
}

onLoad(async (options?: Record<string, string | undefined>) => {
  const noticeMessage = getAuthNoticeMessage(options?.notice)
  const initial = options?.view as AuthView | undefined
  if (initial && ['login', 'register', 'pending', 'rejected', 'disabled'].includes(initial)) {
    view.value = initial
    if (initial === 'register') regStep.value = 1
  }
  try {
    view.value = await restoreAuthPageSession(authStore, view.value, {
      reLaunch: uni.reLaunch,
    })
  } catch (error) {
    if (!noticeMessage) errorMsg.value = getAuthErrorMessage(error)
  }
  if (noticeMessage) errorMsg.value = noticeMessage
})
</script>

<style lang="scss">
@use './auth-shared.scss';
</style>
