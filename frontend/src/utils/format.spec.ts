import { describe, it, expect } from 'vitest'
import { formatDate, formatRelativeTime, isStale } from '@/utils'

describe('formatDate', () => {
  it('输出 YYYY-MM-DD 格式', () => {
    expect(formatDate('2026-06-23T10:00:00Z')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('formatRelativeTime', () => {
  it('1 分钟内显示“刚刚”', () => {
    expect(formatRelativeTime(Date.now())).toBe('刚刚')
  })

  it('显示分钟前', () => {
    expect(formatRelativeTime(Date.now() - 5 * 60 * 1000)).toBe('5 分钟前')
  })

  it('超过阈值回退为绝对日期', () => {
    expect(formatRelativeTime('2020-01-01T00:00:00Z')).toMatch(
      /^\d{4}-\d{2}-\d{2}$/,
    )
  })
})

describe('isStale', () => {
  it('超过 12 个月判定为陈旧', () => {
    const old = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString()
    expect(isStale(old)).toBe(true)
  })

  it('近期更新不陈旧', () => {
    expect(isStale(new Date().toISOString())).toBe(false)
  })

  it('非法输入不判定为陈旧', () => {
    expect(isStale('not-a-date')).toBe(false)
  })
})
