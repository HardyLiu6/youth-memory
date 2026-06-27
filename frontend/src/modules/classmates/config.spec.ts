import { describe, it, expect } from 'vitest'
import { CURRENT_STATUS_CONFIG, getStatusLabel, getStatusColor } from '@/modules/classmates/config'
import type { CurrentStatus } from '@/types'

describe('classmates config', () => {
  describe('CURRENT_STATUS_CONFIG', () => {
    it('should have all seven statuses', () => {
      const expectedStatuses: CurrentStatus[] = [
        'WORKING',
        'POSTGRADUATE',
        'POSTGRADUATE_PREP',
        'OVERSEAS',
        'FREELANCE',
        'JOB_SEEKING',
        'OTHER',
      ]
      expectedStatuses.forEach((status) => {
        expect(CURRENT_STATUS_CONFIG[status]).toBeDefined()
        expect(CURRENT_STATUS_CONFIG[status].label).toBeTruthy()
        expect(CURRENT_STATUS_CONFIG[status].color).toBeTruthy()
      })
    })

    it('should have correct labels', () => {
      expect(CURRENT_STATUS_CONFIG.WORKING.label).toBe('工作中')
      expect(CURRENT_STATUS_CONFIG.POSTGRADUATE.label).toBe('读研')
      expect(CURRENT_STATUS_CONFIG.OVERSEAS.label).toBe('海外')
      expect(CURRENT_STATUS_CONFIG.JOB_SEEKING.label).toBe('求职中')
      expect(CURRENT_STATUS_CONFIG.OTHER.label).toBe('其他')
    })
  })

  describe('getStatusLabel', () => {
    it('should return label for known status', () => {
      expect(getStatusLabel('WORKING')).toBe('工作中')
      expect(getStatusLabel('OVERSEAS')).toBe('海外')
    })

    it('should return empty string for undefined', () => {
      expect(getStatusLabel(undefined)).toBe('')
    })
  })

  describe('getStatusColor', () => {
    it('should return CSS variable for known status', () => {
      expect(getStatusColor('WORKING')).toMatch(/^var\(--ym-/)
    })

    it('should return default for undefined', () => {
      expect(getStatusColor(undefined)).toBe('var(--ym-text-sub)')
    })
  })
})
