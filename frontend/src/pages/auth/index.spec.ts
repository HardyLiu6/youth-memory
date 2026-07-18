import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ApiError } from '@/api'
import type { AccountStatus, CurrentAccount } from '@/types'
import {
  getAuthNoticeMessage,
  getRejectionReason,
  restoreAuthPageSession,
} from './runtime'
import { buildReapplyPayload } from './form'

const pageSource = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')
const authStyles = readFileSync(resolve(__dirname, 'auth-shared.scss'), 'utf8')

function account(accountStatus: AccountStatus, rejectionReason: string | null = null): CurrentAccount {
  return {
    userId: 'u1',
    role: 'USER',
    accountStatus,
    rejectionReason,
    capabilities: accountStatus === 'ACTIVE' ? ['profile'] : [],
  }
}

function createSession(statusAfterFetch?: AccountStatus) {
  const session = {
    token: 'persisted-token' as string | null,
    account: null as CurrentAccount | null,
    fetchAccount: vi.fn(async () => {
      if (statusAfterFetch) session.account = account(statusAfterFetch)
    }),
    logout: vi.fn(() => {
      session.token = null
      session.account = null
    }),
  }
  return session
}

describe('auth page runtime', () => {
  it('gives login controls accessible names and associates live validation errors', () => {
    const loginMarkup = pageSource.match(/<!-- 登录视图 -->[\s\S]*?<!-- 注册视图 -->/u)?.[0] ?? ''
    expect(loginMarkup).toContain('aria-label="登录邮箱"')
    expect(loginMarkup).toContain(':aria-invalid="Boolean(errors.email)"')
    expect(loginMarkup).toContain(':aria-describedby="errors.email ? \'login-email-error\' : undefined"')
    expect(loginMarkup).toContain('id="login-email-error"')
    expect(loginMarkup).toContain('role="alert"')
    expect(loginMarkup).toContain('aria-live="polite"')
    expect(loginMarkup).toContain('aria-label="密码"')
    expect(loginMarkup).toContain(':aria-invalid="Boolean(errors.password)"')
    expect(loginMarkup).toContain(':aria-describedby="errors.password ? \'login-password-error\' : undefined"')
    expect(loginMarkup).toContain('id="login-password-error"')
  })

  it('restores a persisted REJECTED session and exposes only the actual rejection reason', async () => {
    const session = createSession()
    session.fetchAccount.mockImplementation(async () => {
      session.account = account('REJECTED', ' 请补充班级信息 ')
    })
    const reLaunch = vi.fn()

    const nextView = await restoreAuthPageSession(session, 'login', { reLaunch })

    expect(session.fetchAccount).toHaveBeenCalledOnce()
    expect(nextView).toBe('rejected')
    expect(getRejectionReason(session.account)).toBe('请补充班级信息')
    expect(reLaunch).not.toHaveBeenCalled()
  })

  it('restores PENDING without triggering repeated navigation', async () => {
    const session = createSession('PENDING')
    const reLaunch = vi.fn()

    const nextView = await restoreAuthPageSession(session, 'pending', { reLaunch })

    expect(nextView).toBe('pending')
    expect(session.fetchAccount).toHaveBeenCalledOnce()
    expect(reLaunch).not.toHaveBeenCalled()
  })

  it('restores ACTIVE and enters the protected dashboard', async () => {
    const session = createSession('ACTIVE')
    const reLaunch = vi.fn()

    await restoreAuthPageSession(session, 'login', { reLaunch })

    expect(session.fetchAccount).toHaveBeenCalledOnce()
    expect(reLaunch).toHaveBeenCalledWith({ url: '/pages/dashboard/index' })
  })

  it('clears a 40301 session and renders the disabled view', async () => {
    const session = createSession()
    session.fetchAccount.mockRejectedValue(new ApiError(40301, 'disabled', 403))

    const nextView = await restoreAuthPageSession(session, 'pending', { reLaunch: vi.fn() })

    expect(nextView).toBe('disabled')
    expect(session.logout).toHaveBeenCalledOnce()
    expect(session.token).toBeNull()
  })

  it('keeps a no-token status entry on the page so it can offer login', async () => {
    const session = createSession()
    session.token = null
    const reLaunch = vi.fn()

    const nextView = await restoreAuthPageSession(session, 'pending', { reLaunch })

    expect(nextView).toBe('pending')
    expect(session.fetchAccount).not.toHaveBeenCalled()
    expect(reLaunch).not.toHaveBeenCalled()
  })

  it('does not fabricate an administrator note when the rejection reason is absent', () => {
    expect(getRejectionReason(account('REJECTED'))).toBe('')
  })

  it('maps only the reapply refresh notice code to stable pending copy', () => {
    expect(getAuthNoticeMessage('reapply-refresh-pending'))
      .toBe('申请已提交，状态暂未刷新，请稍后刷新')
    expect(getAuthNoticeMessage('unknown')).toBe('')
    expect(pageSource).toContain('getAuthNoticeMessage(options?.notice)')
  })

  it('builds the exact five-field review payload and normalizes optional values', () => {
    expect(buildReapplyPayload({
      realName: ' 林夏 ',
      nickname: ' ',
      graduationYear: '2026',
      className: ' 计算机 2 班 ',
      major: '',
    })).toEqual({
      realName: '林夏',
      nickname: null,
      graduationYear: 2026,
      className: '计算机 2 班',
      major: null,
    })
  })

  it('rejects an out-of-range graduation year during payload normalization', () => {
    expect(buildReapplyPayload({
      realName: '林夏',
      nickname: '',
      graduationYear: '1989',
      className: '',
      major: '',
    }).graduationYear).toBeNull()
  })
})

describe('auth register page', () => {
  it('allows users to preview the profile completion step during registration', () => {
    expect(pageSource).toContain('@tap.stop="previewRegisterDetails"')
    expect(pageSource).toContain('function previewRegisterDetails()')
    expect(pageSource).toContain('regStep.value = 2')
  })

  it('includes graduation year from the profile step in the register payload', () => {
    expect(pageSource).toContain('function parseOptionalGraduationYear')
    expect(pageSource).toContain('graduationYear: parseOptionalGraduationYear(regForm.graduationYear)')
  })

  it('keeps verification debug hints out of user-facing copy', () => {
    expect(pageSource).not.toContain('测试验证码')
    expect(pageSource).not.toContain('mock 验证码')
    expect(pageSource).not.toContain('真实后端')
    expect(pageSource).not.toContain("realName: '林夏'")
    expect(pageSource).not.toContain('林 *')
    expect(pageSource).not.toContain('2026-07-01 18:42')
    expect(pageSource).not.toContain('毕业年份与班级信息不完整')
    expect(pageSource).not.toContain('暂未提供具体原因，请核对资料后重新提交。')
    expect(pageSource).toContain('v-if="rejectionReason" class="reject-banner"')
  })

  it('binds the reapply form and delegates payload normalization to runtime logic', () => {
    expect(pageSource).toContain('v-model="reapplyForm.nickname"')
    expect(pageSource).toContain('buildReapplyPayload(reapplyForm)')
  })

  it('refreshes pending account state only with a session and otherwise offers login', () => {
    expect(pageSource).toContain('const hasSession = computed(() => Boolean(authStore.token))')
    expect(pageSource).toContain('await refreshAccount()')
    expect(pageSource).toContain('v-if="hasSession"')
    expect(pageSource).toContain('登录查看审核状态')
  })

  it('maps the registration-submitted notice code to stable login copy', () => {
    expect(getAuthNoticeMessage('application-submitted'))
      .toBe('申请已提交，请登录查看审核状态')
    expect(pageSource).toContain('getAuthNoticeMessage(options?.notice)')
    expect(pageSource).not.toContain('options?.password')
    expect(pageSource).not.toContain('options?.rejectionReason')
  })

  it('uses a fixed button height for consistent register actions', () => {
    expect(authStyles).toContain('height: 56px;')
    expect(authStyles).toContain('min-height: 56px;')
    expect(authStyles).toContain('line-height: 1;')
    expect(authStyles).toContain('box-sizing: border-box;')
    expect(authStyles).not.toContain('min-height: 42px;')
  })
})
