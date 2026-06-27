import { describe, it, expect } from 'vitest'
import { CURRENT_STATUS_OPTIONS, getStatusLabelByValue } from '@/modules/profile/config'

describe('profile config', () => {
  describe('CURRENT_STATUS_OPTIONS', () => {
    it('should have all seven statuses', () => {
      expect(CURRENT_STATUS_OPTIONS).toHaveLength(7)
    })

    it('should have value and label for each option', () => {
      CURRENT_STATUS_OPTIONS.forEach((option) => {
        expect(option.value).toBeTruthy()
        expect(option.label).toBeTruthy()
      })
    })

    it('should include WORKING and OTHER', () => {
      const values = CURRENT_STATUS_OPTIONS.map((o) => o.value)
      expect(values).toContain('WORKING')
      expect(values).toContain('OTHER')
    })
  })

  describe('getStatusLabelByValue', () => {
    it('should return label for known status', () => {
      expect(getStatusLabelByValue('WORKING')).toBe('工作中')
      expect(getStatusLabelByValue('OVERSEAS')).toBe('海外')
    })

    it('should return empty string for undefined', () => {
      expect(getStatusLabelByValue(undefined)).toBe('')
    })
  })
})
