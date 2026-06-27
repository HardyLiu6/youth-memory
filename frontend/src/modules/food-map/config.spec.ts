import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

// Mock the API module
vi.mock('@/api', () => ({
  ApiError: class ApiError extends Error {
    code: string
    statusCode: number
    constructor(code: string, message: string, statusCode: number) {
      super(message)
      this.code = code
      this.statusCode = statusCode
    }
  },
  foodMapApi: {
    listCities: vi.fn(),
    listCityAggregations: vi.fn(),
    listMembers: vi.fn(),
    getMyProfile: vi.fn(),
    updateMyProfile: vi.fn(),
    getOptions: vi.fn(),
  },
  userApi: {
    revealContact: vi.fn(),
  },
}))

// Mock uni APIs
;(global as any).uni = {
  showToast: vi.fn(),
  getSystemInfoSync: () => ({ statusBarHeight: 0 }),
  showModal: vi.fn(),
  navigateBack: vi.fn(),
  redirectTo: vi.fn(),
  switchTab: vi.fn(),
  reLaunch: vi.fn(),
}

// Mock storage utils
vi.mock('@/utils', () => ({
  getToken: vi.fn(() => null),
  setToken: vi.fn(),
  clearToken: vi.fn(),
  isTokenExpired: vi.fn(() => false),
  getStatusBarHeight: vi.fn(() => 0),
  getNavBarHeight: vi.fn(() => 44),
  formatRelativeTime: vi.fn(() => '3 天前'),
  isStale: vi.fn(() => false),
}))

import { AVAILABILITY_STATUS_CONFIG, FOOD_TAG_CONFIG, getCityInitial, getCityColor } from '@/modules/food-map/config'

describe('food-map config', () => {
  describe('AVAILABILITY_STATUS_CONFIG', () => {
    it('should have all three statuses', () => {
      expect(AVAILABILITY_STATUS_CONFIG.OPEN_TO_MEET).toBeDefined()
      expect(AVAILABILITY_STATUS_CONFIG.LIMITED_AVAILABILITY).toBeDefined()
      expect(AVAILABILITY_STATUS_CONFIG.PASSING_BY).toBeDefined()
    })

    it('should have label and stampClass for each status', () => {
      expect(AVAILABILITY_STATUS_CONFIG.OPEN_TO_MEET.label).toBe('欢迎约饭')
      expect(AVAILABILITY_STATUS_CONFIG.LIMITED_AVAILABILITY.label).toBe('建议提前联系')
      expect(AVAILABILITY_STATUS_CONFIG.PASSING_BY.label).toBe('路过可问')
      expect(AVAILABILITY_STATUS_CONFIG.OPEN_TO_MEET.stampClass).toBe('stamp-open')
      expect(AVAILABILITY_STATUS_CONFIG.LIMITED_AVAILABILITY.stampClass).toBe('stamp-limited')
      expect(AVAILABILITY_STATUS_CONFIG.PASSING_BY.stampClass).toBe('stamp-passing')
    })

    it('should have dotColor for each status', () => {
      expect(AVAILABILITY_STATUS_CONFIG.OPEN_TO_MEET.dotColor).toBe('var(--ym-film)')
      expect(AVAILABILITY_STATUS_CONFIG.LIMITED_AVAILABILITY.dotColor).toBe('var(--ym-campus-blue)')
      expect(AVAILABILITY_STATUS_CONFIG.PASSING_BY.dotColor).toBe('var(--ym-text-sub)')
    })
  })

  describe('FOOD_TAG_CONFIG', () => {
    it('should have all eight tags', () => {
      const expectedTags = ['COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ', 'CANTEEN_MEMORY', 'CITY_WALK', 'WEEKEND_MEAL', 'OTHER']
      expectedTags.forEach((tag) => {
        expect(FOOD_TAG_CONFIG[tag as keyof typeof FOOD_TAG_CONFIG]).toBeDefined()
        expect(FOOD_TAG_CONFIG[tag as keyof typeof FOOD_TAG_CONFIG].label).toBeTruthy()
      })
    })

    it('should have correct Chinese labels', () => {
      expect(FOOD_TAG_CONFIG.COFFEE.label).toBe('咖啡')
      expect(FOOD_TAG_CONFIG.MILK_TEA.label).toBe('奶茶')
      expect(FOOD_TAG_CONFIG.HOT_POT.label).toBe('火锅')
      expect(FOOD_TAG_CONFIG.BBQ.label).toBe('烧烤')
      expect(FOOD_TAG_CONFIG.CITY_WALK.label).toBe('city walk')
    })
  })

  describe('getCityInitial', () => {
    it('should return first character', () => {
      expect(getCityInitial('北京')).toBe('北')
      expect(getCityInitial('上海')).toBe('上')
    })

    it('should return dot for empty string', () => {
      expect(getCityInitial('')).toBe('·')
    })
  })

  describe('getCityColor', () => {
    it('should return a CSS variable', () => {
      const color = getCityColor('北京')
      expect(color).toMatch(/^var\(--ym-/)
    })

    it('should return same color for same city name', () => {
      const color1 = getCityColor('上海')
      const color2 = getCityColor('上海')
      expect(color1).toBe(color2)
    })

    it('should return different colors for different city names (usually)', () => {
      const colors = new Set<string>()
      // Test enough cities to cover all color buckets
      const cities = ['北京', '上海', '深圳', '广州', '成都', '杭州', '昆明', '西安', '武汉', '南京']
      cities.forEach((city) => colors.add(getCityColor(city)))
      expect(colors.size).toBeGreaterThan(1)
    })
  })
})
