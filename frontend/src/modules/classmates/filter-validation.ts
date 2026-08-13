export const GRADUATION_YEAR_ERROR = '毕业年份需为 1990 至 2100 的整数'

export interface GraduationYearParseResult {
  value: number | ''
  error: string
}

export function normalizeClassName(value: string): string {
  return value.trim()
}

export function parseGraduationYear(value: string): GraduationYearParseResult {
  const clean = value.trim()
  if (!clean) return { value: '', error: '' }
  if (!/^[0-9]{4}$/u.test(clean)) return { value: '', error: GRADUATION_YEAR_ERROR }

  const year = Number(clean)
  return year >= 1990 && year <= 2100
    ? { value: year, error: '' }
    : { value: '', error: GRADUATION_YEAR_ERROR }
}
