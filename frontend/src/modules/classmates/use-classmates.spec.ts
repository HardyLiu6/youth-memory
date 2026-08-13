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
  foodMapApi: { listCities: vi.fn() },
  mediaApi: { getAccessUrl: vi.fn() },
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
import { userApi, foodMapApi, mediaApi, ApiError } from '@/api'

const existingMember = {
  userId: 'member-1',
  nickname: '小满',
  realName: null,
  className: '软件 1 班',
  major: '软件工程',
  graduationYear: 2023,
  currentCityCode: '310100',
  currentStatus: 'WORKING',
  bio: '在上海',
  avatarAssetId: 'avatar-1',
  contacts: [],
} as const

describe('useClassmates composable', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(foodMapApi.listCities).mockResolvedValue([])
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
    it('keeps an empty API result empty and clears stale data on reset failure', async () => {
      vi.mocked(userApi.listDirectory)
        .mockResolvedValueOnce({ items: [], total: 0, page: 1, pageSize: 20 })
        .mockRejectedValueOnce(new Error('network'))
      const state = useClassmates()
      await state.search(true)
      expect(state.users.value).toEqual([])
      state.users.value = [{ userId: 'stale' } as never]
      await state.search(true)
      expect(state.users.value).toEqual([])
      expect(state.total.value).toBe(0)
      expect(state.error.value).toBeTruthy()
    })

    it('ignores a stale reset response', async () => {
      let finishOld!: (value: never) => void
      vi.mocked(userApi.listDirectory)
        .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve }))
        .mockResolvedValueOnce({ items: [{ userId: 'new' } as never], total: 1, page: 1, pageSize: 20 })
      const state = useClassmates()
      const old = state.search(true)
      state.keyword.value = 'new'
      await state.search(true)
      finishOld({ items: [{ userId: 'old' }], total: 1, page: 1, pageSize: 20 } as never)
      await old
      expect(state.users.value.map((item) => item.userId)).toEqual(['new'])
    })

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

    it('search always reloads the first page instead of appending', async () => {
      vi.mocked(userApi.listDirectory).mockResolvedValue({
        items: [{ userId: 'u2' } as never],
        total: 2,
        page: 1,
        pageSize: 20,
      })

      const { search, users, page } = useClassmates()
      users.value = [{ userId: 'u1' } as never]
      page.value = 2
      await search(false)

      expect(userApi.listDirectory).toHaveBeenCalledWith(expect.objectContaining({ page: 1 }))
      expect(users.value.map((item) => item.userId)).toEqual(['u2'])
      expect(page.value).toBe(1)
    })

    it('should handle ApiError', async () => {
      vi.mocked(userApi.listDirectory).mockRejectedValue(
        new ApiError(40000, '参数错误', 400),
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

      const { applyAdvancedFilters } = useClassmates()
      await applyAdvancedFilters('', '2024')

      expect(userApi.listDirectory).toHaveBeenCalledWith(
        expect.objectContaining({ graduationYear: 2024 }),
      )
    })
  })

  describe('loadMore', () => {
    it('detaches an old loadMore on reset and protects a new loadMore from the old completion', async () => {
      const state = useClassmates()
      state.users.value = [{ userId: 'old-first' } as never]
      state.total.value = 3
      const finishes: Array<(value: never) => void> = []
      vi.mocked(userApi.listDirectory)
        .mockImplementationOnce(() => new Promise((resolve) => finishes.push(resolve)))
        .mockResolvedValueOnce({ items: [{ userId: 'new-first' } as never], total: 3, page: 1, pageSize: 20 })
        .mockImplementationOnce(() => new Promise((resolve) => finishes.push(resolve)))

      const oldLoadMore = state.loadMore()
      await state.search(true)
      const newLoadMore = state.loadMore()
      expect(userApi.listDirectory).toHaveBeenCalledTimes(3)
      finishes[0]({ items: [{ userId: 'old-second' }], total: 3, page: 2, pageSize: 20 } as never)
      await oldLoadMore
      expect(state.loading.value).toBe(true)
      expect(state.users.value.map((item) => item.userId)).toEqual(['new-first'])
      finishes[1]({ items: [{ userId: 'new-second' }], total: 3, page: 2, pageSize: 20 } as never)
      await newLoadMore
      expect(state.users.value.map((item) => item.userId)).toEqual(['new-first', 'new-second'])
      expect(state.page.value).toBe(2)
    })

    it('deduplicates overlapping users across pages', async () => {
      vi.mocked(userApi.listDirectory)
        .mockResolvedValueOnce({ items: [{ userId: 'u1' } as never, { userId: 'u2' } as never], total: 3, page: 1, pageSize: 20 })
        .mockResolvedValueOnce({ items: [{ userId: 'u2' } as never, { userId: 'u3' } as never], total: 3, page: 2, pageSize: 20 })
      const state = useClassmates()
      await state.search(true)
      await state.loadMore()
      expect(state.users.value.map((item) => item.userId)).toEqual(['u1', 'u2', 'u3'])
      expect(state.hasMore.value).toBe(false)
    })

    it('deduplicates in-flight loadMore and does not advance page after failure', async () => {
      const state = useClassmates()
      state.users.value = [{ userId: 'u1' } as never]
      state.total.value = 2
      let reject!: (reason: Error) => void
      vi.mocked(userApi.listDirectory).mockImplementation(() => new Promise((_, rejectRequest) => { reject = rejectRequest }))
      const first = state.loadMore()
      const second = state.loadMore()
      expect(userApi.listDirectory).toHaveBeenCalledTimes(1)
      reject(new Error('network'))
      await Promise.all([first, second])
      expect(state.page.value).toBe(1)
      expect(state.users.value.map((item) => item.userId)).toEqual(['u1'])
    })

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

  describe('city catalog', () => {
    it('builds city filters only from the controlled city API', async () => {
      vi.mocked(foodMapApi.listCities).mockResolvedValue([{ cityCode: '310100', cityName: '上海市' } as never])
      const state = useClassmates()
      await state.loadCities()
      expect(state.cityOptions.value).toEqual([{ label: '上海市', value: '310100' }])
    })

    it('does not invent cities when the catalog fails', async () => {
      vi.mocked(foodMapApi.listCities).mockRejectedValue(new Error('network'))
      const state = useClassmates()
      await state.loadCities()
      expect(state.cityOptions.value).toEqual([])
      expect(state.cityError.value).toBeTruthy()
    })

    it('ignores an old city failure after a successful retry and blocks writes after cleanup', async () => {
      let rejectOld!: (reason: Error) => void
      let finishAfterCleanup!: (value: never) => void
      vi.mocked(foodMapApi.listCities)
        .mockImplementationOnce(() => new Promise((_, reject) => { rejectOld = reject }))
        .mockResolvedValueOnce([{ cityCode: '310100', cityName: '上海市' } as never])
        .mockImplementationOnce(() => new Promise((resolve) => { finishAfterCleanup = resolve }))
      const state = useClassmates()
      const old = state.loadCities()
      await state.retryCities()
      rejectOld(new Error('old failure'))
      await old
      expect(state.cityOptions.value).toEqual([{ label: '上海市', value: '310100' }])
      expect(state.cityError.value).toBe('')
      const late = state.retryCities()
      state.cleanup()
      finishAfterCleanup([{ cityCode: '110100', cityName: '北京市' }] as never)
      await late
      expect(state.cityOptions.value).toEqual([{ label: '上海市', value: '310100' }])
    })

    it('maps directory city codes to controlled names without exposing unknown codes', async () => {
      vi.mocked(foodMapApi.listCities).mockResolvedValue([{ cityCode: '310100', cityName: '上海市' } as never])
      const state = useClassmates()
      await state.loadCities()
      expect(state.cityName('310100')).toBe('上海市')
      expect(state.cityName('999999')).toBe('')
    })
  })

  describe('avatars', () => {
    it('resolves signed avatars independently and resets them with the list', async () => {
      vi.mocked(mediaApi.getAccessUrl).mockResolvedValue({ url: 'https://signed/avatar', expiresInSeconds: 300 })
      const state = useClassmates()
      await state.resolveAvatars([{ userId: 'u1', avatarAssetId: 'a1' } as never])
      expect(state.avatarUrl('u1')).toBe('https://signed/avatar')
      state.cleanup()
      expect(state.avatarUrl('u1')).toBeUndefined()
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

    it('applies normalized class and numeric year together from validated text', async () => {
      vi.mocked(userApi.listDirectory).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      })

      const state = useClassmates()
      state.page.value = 4

      expect(await state.applyAdvancedFilters('  软件 2 班  ', '2024')).toBe(true)
      expect(state.className.value).toBe('软件 2 班')
      expect(state.graduationYear.value).toBe(2024)
      expect(state.graduationYearError.value).toBe('')
      expect(state.page.value).toBe(1)
      expect(userApi.listDirectory).toHaveBeenCalledWith({
        page: 1,
        pageSize: 20,
        keyword: undefined,
        cityCode: undefined,
        currentStatus: undefined,
        className: '软件 2 班',
        graduationYear: 2024,
      })
    })

    it('rejects an invalid year without requesting, clearing data, or changing applied filters', async () => {
      vi.mocked(userApi.listDirectory).mockResolvedValue({
        items: [existingMember] as never[],
        total: 21,
        page: 1,
        pageSize: 20,
      })
      vi.mocked(mediaApi.getAccessUrl).mockResolvedValue({
        url: 'https://media.example/avatar-1',
        expiresInSeconds: 300,
      })
      const state = useClassmates()
      state.className.value = '已应用班级'
      state.graduationYear.value = 2023
      await state.search(true)
      await state.resolveAvatars(state.users.value)
      state.page.value = 2
      vi.mocked(userApi.listDirectory).mockClear()

      expect(await state.applyAdvancedFilters(' 未应用班级 ', '2024.0')).toBe(false)
      expect(userApi.listDirectory).not.toHaveBeenCalled()
      expect(state.users.value).toEqual([existingMember])
      expect(state.total.value).toBe(21)
      expect(state.page.value).toBe(2)
      expect(state.avatarUrl('member-1')).toBe('https://media.example/avatar-1')
      expect(state.className.value).toBe('已应用班级')
      expect(state.graduationYear.value).toBe(2023)
      expect(state.graduationYearError.value).toBe('毕业年份需为 1990 至 2100 的整数')
    })

    it('does not invalidate an in-flight search when an invalid filter draft is rejected', async () => {
      let finishSearch!: (value: never) => void
      vi.mocked(userApi.listDirectory).mockImplementationOnce(
        () => new Promise((resolve) => { finishSearch = resolve }),
      )
      const state = useClassmates()
      const request = state.search(true)

      expect(await state.applyAdvancedFilters('未应用班级', '+2024')).toBe(false)
      finishSearch({
        items: [existingMember],
        total: 1,
        page: 1,
        pageSize: 20,
      } as never)

      expect(await request).toBe(true)
      expect(state.users.value).toEqual([existingMember])
      expect(state.loading.value).toBe(false)
    })

    it('keeps current failure and stale-response semantics for valid advanced filters', async () => {
      let finishOld!: (value: never) => void
      vi.mocked(userApi.listDirectory)
        .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve }))
        .mockRejectedValueOnce(new Error('network'))
      const state = useClassmates()
      const old = state.applyAdvancedFilters('旧班级', '2023')

      expect(await state.applyAdvancedFilters('新班级', '2024')).toBe(false)
      finishOld({
        items: [existingMember],
        total: 1,
        page: 1,
        pageSize: 20,
      } as never)

      expect(await old).toBe(false)
      expect(state.users.value).toEqual([])
      expect(state.total.value).toBe(0)
      expect(state.error.value).toBe('搜索失败，请稍后重试')
      expect(state.className.value).toBe('新班级')
      expect(state.graduationYear.value).toBe(2024)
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
        graduationYearError,
      } = useClassmates()

      keyword.value = 'test'
      cityCode.value = 'BJ'
      currentStatus.value = 'WORKING'
      className.value = 'CS101'
      graduationYear.value = 2024
      graduationYearError.value = '毕业年份需为 1990 至 2100 的整数'

      await clearFilters()

      expect(keyword.value).toBe('')
      expect(cityCode.value).toBe('')
      expect(currentStatus.value).toBe('')
      expect(className.value).toBe('')
      expect(graduationYear.value).toBe('')
      expect(graduationYearError.value).toBe('')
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
