import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const pageSource = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')
const authStyles = readFileSync(resolve(__dirname, 'auth-shared.scss'), 'utf8')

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
  })

  it('reads rejection reason from the authenticated account', () => {
    expect(pageSource).toContain("import { useAuthStore } from '@/stores/auth'")
    expect(pageSource).toContain('authStore.account?.rejectionReason')
  })

  it('submits the exact five-field reapply payload with optional values normalized to null', () => {
    expect(pageSource).toContain('v-model="reapplyForm.nickname"')
    expect(pageSource).toContain('realName: reapplyForm.realName.trim()')
    expect(pageSource).toContain('nickname: reapplyForm.nickname.trim() || null')
    expect(pageSource).toContain('graduationYear: parseReapplyGraduationYear(reapplyForm.graduationYear)')
    expect(pageSource).toContain('className: reapplyForm.className.trim() || null')
    expect(pageSource).toContain('major: reapplyForm.major.trim() || null')
  })

  it('refreshes pending account state only with a session and otherwise offers login', () => {
    expect(pageSource).toContain('const hasSession = computed(() => Boolean(authStore.token))')
    expect(pageSource).toContain('await refreshAccount()')
    expect(pageSource).toContain('v-if="hasSession"')
    expect(pageSource).toContain('登录查看审核状态')
  })

  it('maps the registration-submitted notice code to stable login copy', () => {
    expect(pageSource).toContain("options?.notice === 'application-submitted'")
    expect(pageSource).toContain("errorMsg.value = '申请已提交，请登录查看审核状态'")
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
