import { describe, expect, it } from 'vitest'
import {
  GRADUATION_YEAR_ERROR,
  normalizeClassName,
  parseGraduationYear,
} from './filter-validation'

describe('classmates filter validation', () => {
  it('trims class names and turns whitespace into no filter', () => {
    expect(normalizeClassName('  软件 2 班  ')).toBe('软件 2 班')
    expect(normalizeClassName('   ')).toBe('')
  })

  it.each([
    ['', { value: '', error: '' }],
    ['   ', { value: '', error: '' }],
    ['1990', { value: 1990, error: '' }],
    ['2100', { value: 2100, error: '' }],
    [' 2024 ', { value: 2024, error: '' }],
    ['0000', { value: '', error: GRADUATION_YEAR_ERROR }],
    ['1989', { value: '', error: GRADUATION_YEAR_ERROR }],
    ['2101', { value: '', error: GRADUATION_YEAR_ERROR }],
    ['2024.0', { value: '', error: GRADUATION_YEAR_ERROR }],
    ['+2024', { value: '', error: GRADUATION_YEAR_ERROR }],
    ['1e3', { value: '', error: GRADUATION_YEAR_ERROR }],
    ['２０２４', { value: '', error: GRADUATION_YEAR_ERROR }],
    ['abc', { value: '', error: GRADUATION_YEAR_ERROR }],
  ])('parses %j without numeric guessing', (input, expected) => {
    expect(parseGraduationYear(input)).toEqual(expected)
  })
})
