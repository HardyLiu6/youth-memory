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
  })

  it('uses a fixed button height for consistent register actions', () => {
    expect(authStyles).toContain('height: 56px;')
    expect(authStyles).toContain('min-height: 56px;')
    expect(authStyles).toContain('line-height: 1;')
    expect(authStyles).toContain('box-sizing: border-box;')
    expect(authStyles).not.toContain('min-height: 42px;')
  })
})
