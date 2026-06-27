import { describe, it, expect, vi, beforeEach } from 'vitest'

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
  userApi: {
    listDirectory: vi.fn(),
    getDetail: vi.fn(),
    revealContact: vi.fn(),
  },
}))

// Mock uni APIs
;(globalThis as Record<string, unknown>).uni = {
  showToast: vi.fn(),
  getSystemInfoSync: () => ({ statusBarHeight: 0 }),
  navigateBack: vi.fn(),
  redirectTo: vi.fn(),
  switchTab: vi.fn(),
  reLaunch: vi.fn(),
  getStorageSync: () => '',
  setStorageSync: () => {},
  removeStorageSync: () => {},
}

import { useClassmates } from '@/modules/classmates/use-classmates'
import { userApi, ApiError } from '@/api'

describe('useClassmates composable', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('initial state', () => {
    it('should have correct initial values', () => {
      const {
        users,
        loading,
        error,
        page,
        total,
        hasMore,
        keyword,
        cityCode,
        currentStatus,
        className,
        graduationYear,
      } = useClassmates()

      expect(users.value).toEqual([])
      expect(loading.value).toBe(false)
      expect(error.value).toBe('')
      expect(page.value).toBe(1)
      expect(total.value).toBe(0)
      expect(hasMore.value).toBe(false)
      expect(keyword.value).toBe('')
      expect(cityCode.value).toBe('')
      expect(currentStatus.value).toBe('')
      expect(className.value).toBe('')
      expect(graduationYear.value).toBe('')
    })
  })

  describe('search', () => {
    it('should load users on search', async () => {
      vi.mocked(userApi.listDirectory).mockResolvedValue({
        items: [{ userId: 'u1', nickname: 'Alice' } as never],
        total: 1,
        page: 1,
        pageSize: 20,
      })

      const { search, users, total, loading } = useClassmates()
      await search()

      expect(userApi.listDirectory).toHaveBeenCalledWith({
        page: 1,
        pageSize: 20,
        keyword: undefined,
        cityCode: undefined,
        currentStatus: undefined,
        className: undefined,
        graduationYear: undefined,
      })
      expect(users.value).toHaveLength(1)
      expect(total.value).toBe(1)
      expect(loading.value).toBe(false)
    })

    it('should reset page and users when reset=true', async () => {
      vi.mocked(userApi.listDirectory).mockResolvedValue({
        items: [{ userId: 'u2' } as never],
        total: 2,
        page: 1,
        pageSize: 20,
      })

      const { search, users, page } = useClassmates()
      page.value = 3
      users.value = [{ userId: 'old' } as never]
      await search(true)

      expect(page.value).toBe(1)
      expect(users.value).toHaveLength(1)
    })

    it('should append users when reset=false', async () => {
      vi.mocked(userApi.listDirectory).mockResolvedValue({
        items: [{ userId: 'u2' } as never],
        total: 2,
        page: 2,
        pageSize: 20,
      })

      const { search, users, page } = useClassmates()
      users.value = [{ userId: 'u1' } as never]
      page.value = 2
      await search(false)

      expect(users.value).toHaveLength(2)
    })

    it('should handle ApiError', async () => {
      vi.mocked(userApi.listDirectory).mockRejectedValue(
        new ApiError('VALIDATION_ERROR', '参数错误', 400),
      )

      const { search, error, loading } = useClassmates()
      await search()

      expect(error.value).toBe('参数错误')
      expect(loading.value).toBe(false)
    })

    it('should handle non-ApiError', async () => {
      vi.mocked(userApi.listDirectory).mockRejectedValue(new Error('network'))

      const { search, error } = useClassmates()
      await search()

      expect(error.value).toBe('搜索失败，请稍后重试')
    })

    it('should pass graduationYear as number when set', async () => {
      vi.mocked(userApi.listDirectory).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      const { setGraduationYearFilter, search } = useClassmates()
      // setGraduationYearFilter calls search(true) internally
      await setGraduationYearFilter(2024)

      expect(userApi.listDirectory).toHaveBeenCalledWith(
        expect.objectContaining({ graduationYear: 2024 }),
      )
    })
  })

  describe('loadMore', () => {
    it('should not load more when hasMore is false', async () => {
      const { loadMore } = useClassmates()
      await loadMore()
      expect(userApi.listDirectory).not.toHaveBeenCalled()
    })

    it('should increment page and search when hasMore is true', async () => {
      vi.mocked(userApi.listDirectory).mockResolvedValue({
        items: [{ userId: 'u2' } as never],
        total: 30,
        page: 2,
        pageSize: 20,
      })

      const { search, loadMore, page, total } = useClassmates()
      // Setup: load first page with 20 items, total 30
      vi.mocked(userApi.listDirectory).mockResolvedValueOnce({
        items: Array(20).fill({ userId: 'u1' }) as never[],
        total: 30,
        page: 1,
        pageSize: 20,
      })
      await search()
      expect(total.value).toBe(30)

      // Load more
      vi.mocked(userApi.listDirectory).mockResolvedValueOnce({
        items: [{ userId: 'u2' } as never],
        total: 30,
        page: 2,
        pageSize: 20,
      })
      await loadMore()
      expect(page.value).toBe(2)
    })
  })

  describe('filter setters', () => {
    it('setKeyword should set keyword without auto-search', () => {
      const { setKeyword, keyword } = useClassmates()
      setKeyword('Alice')
      expect(keyword.value).toBe('Alice')
    })

    it('setCityFilter should set city and search', async () => {
      vi.mocked(userApi.listDirectory).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      const { setCityFilter, cityCode } = useClassmates()
      await setCityFilter('BJ')
      expect(cityCode.value).toBe('BJ')
      expect(userApi.listDirectory).toHaveBeenCalled()
    })

    it('setStatusFilter should set status and search', async () => {
      vi.mocked(userApi.listDirectory).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      const { setStatusFilter, currentStatus } = useClassmates()
      await setStatusFilter('WORKING')
      expect(currentStatus.value).toBe('WORKING')
    })

    it('setClassNameFilter should set className and search', async () => {
      vi.mocked(userApi.listDirectory).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      const { setClassNameFilter, className } = useClassmates()
      await setClassNameFilter('CS101')
      expect(className.value).toBe('CS101')
    })

    it('setGraduationYearFilter should set year and search', async () => {
      vi.mocked(userApi.listDirectory).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      const { setGraduationYearFilter, graduationYear } = useClassmates()
      await setGraduationYearFilter(2024)
      expect(graduationYear.value).toBe(2024)
    })

    it('clearFilters should reset all and search', async () => {
      vi.mocked(userApi.listDirectory).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      const {
        clearFilters,
        keyword,
        cityCode,
        currentStatus,
        className,
        graduationYear,
      } = useClassmates()

      keyword.value = 'test'
      cityCode.value = 'BJ'
      currentStatus.value = 'WORKING'
      className.value = 'CS101'
      graduationYear.value = 2024

      await clearFilters()

      expect(keyword.value).toBe('')
      expect(cityCode.value).toBe('')
      expect(currentStatus.value).toBe('')
      expect(className.value).toBe('')
      expect(graduationYear.value).toBe('')
    })
  })

  describe('hasMore computed', () => {
    it('should be true when users length < total', async () => {
      vi.mocked(userApi.listDirectory).mockResolvedValue({
        items: [{ userId: 'u1' } as never],
        total: 5,
        page: 1,
        pageSize: 20,
      })

      const { search, hasMore } = useClassmates()
      await search()
      expect(hasMore.value).toBe(true)
    })

    it('should be false when users length >= total', async () => {
      vi.mocked(userApi.listDirectory).mockResolvedValue({
        items: [{ userId: 'u1' } as never],
        total: 1,
        page: 1,
        pageSize: 20,
      })

      const { search, hasMore } = useClassmates()
      await search()
      expect(hasMore.value).toBe(false)
    })
  })
})
