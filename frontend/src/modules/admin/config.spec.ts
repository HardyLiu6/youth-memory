import { describe, it, expect } from 'vitest'
import { ADMIN_TABS } from '@/modules/admin/config'

describe('admin config', () => {
  describe('ADMIN_TABS', () => {
    it('covers all five P0 governance resources', () => {
      expect(ADMIN_TABS).toHaveLength(5)
    })

    it('should have correct keys', () => {
      const keys = ADMIN_TABS.map((t) => t.key)
      expect(keys).toEqual(['users', 'invite-codes', 'food-map', 'media', 'audit-logs'])
    })

    it('should have label for each tab', () => {
      ADMIN_TABS.forEach((tab) => {
        expect(tab.label).toBeTruthy()
      })
    })
  })
})
