import type { ReapplyPayload } from '@/types'

export interface ReapplyFormValues {
  realName: string
  nickname: string
  graduationYear: string
  className: string
  major: string
}

/** 将重新审核表单收敛为后端约定的五个字段。 */
export function buildReapplyPayload(form: ReapplyFormValues): ReapplyPayload {
  const graduationYear = Number(form.graduationYear.trim())
  const isValidGraduationYear = Number.isInteger(graduationYear)
    && graduationYear >= 1990
    && graduationYear <= 2100
  return {
    realName: form.realName.trim(),
    nickname: form.nickname.trim() || null,
    graduationYear: form.graduationYear.trim() && isValidGraduationYear
      ? graduationYear
      : null,
    className: form.className.trim() || null,
    major: form.major.trim() || null,
  }
}
