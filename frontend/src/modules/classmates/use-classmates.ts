import { computed, ref } from 'vue'
import { ApiError, foodMapApi, mediaApi, userApi } from '@/api'
import { createAvatarResolver } from '@/modules/profile/avatar-resolver'
import { normalizeClassName, parseGraduationYear } from './filter-validation'
import type { DirectoryUser, PageData } from '@/types'

function uniqueUsers(items: DirectoryUser[]) {
  const seen = new Set<string>()
  return items.filter((item) => {
    if (seen.has(item.userId)) return false
    seen.add(item.userId)
    return true
  })
}

/** 同学录真实数据编排：筛选、受控城市、分页与短时头像。 */
export function useClassmates() {
  const users = ref<DirectoryUser[]>([])
  const loading = ref(false)
  const error = ref('')
  const page = ref(1)
  const pageSize = ref(20)
  const total = ref(0)
  const hasMore = computed(() => users.value.length < total.value)
  const keyword = ref('')
  const cityCode = ref('')
  const currentStatus = ref('')
  const className = ref('')
  const graduationYear = ref<number | ''>('')
  const graduationYearError = ref('')
  const cityOptions = ref<{ label: string; value: string }[]>([])
  const cityError = ref('')
  const avatars = createAvatarResolver(mediaApi.getAccessUrl)
  let generation = 0
  let loadingIdentity: object | null = null
  let loadMoreRequest: { promise: Promise<void>; identity: object } | null = null
  let cityGeneration = 0
  let cityRequest: Promise<void> | null = null

  function query(requestPage: number) {
    return {
      page: requestPage,
      pageSize: pageSize.value,
      keyword: keyword.value.trim() || undefined,
      cityCode: cityCode.value || undefined,
      currentStatus: currentStatus.value || undefined,
      className: className.value || undefined,
      graduationYear: typeof graduationYear.value === 'number' ? graduationYear.value : undefined,
    }
  }

  function startLoading(identity: object) {
    loadingIdentity = identity
    loading.value = true
  }

  function finishLoading(identity: object) {
    if (loadingIdentity !== identity) return
    loadingIdentity = null
    loading.value = false
  }

  async function search(_reset = true): Promise<boolean> {
    const requestGeneration = ++generation
    const identity = {}
    loadMoreRequest = null
    page.value = 1
    users.value = []
    total.value = 0
    avatars.reset()
    startLoading(identity)
    error.value = ''
    try {
      const result: PageData<DirectoryUser> = await userApi.listDirectory(query(1))
      if (requestGeneration !== generation) return false
      users.value = uniqueUsers(result.items)
      total.value = result.total
      void resolveAvatars(users.value)
      return true
    } catch (err) {
      if (requestGeneration !== generation) return false
      users.value = []
      total.value = 0
      error.value = err instanceof ApiError ? err.message : '搜索失败，请稍后重试'
      return false
    } finally {
      finishLoading(identity)
    }
  }

  function loadMore(): Promise<void> {
    if (!hasMore.value) return Promise.resolve()
    if (loadMoreRequest) return loadMoreRequest.promise
    const requestGeneration = generation
    const nextPage = page.value + 1
    const identity = {}
    startLoading(identity)
    error.value = ''
    let operation: Promise<void>
    operation = userApi.listDirectory(query(nextPage))
      .then((result) => {
        if (requestGeneration !== generation) return
        const existingIds = new Set(users.value.map((item) => item.userId))
        const additions = uniqueUsers(result.items).filter((item) => !existingIds.has(item.userId))
        users.value = [...users.value, ...additions]
        total.value = result.total
        page.value = nextPage
        void resolveAvatars(additions)
      })
      .catch((err) => {
        if (requestGeneration === generation) {
          error.value = err instanceof ApiError ? err.message : '加载更多失败，请稍后重试'
        }
      })
      .finally(() => {
        if (loadMoreRequest?.promise === operation) loadMoreRequest = null
        finishLoading(identity)
      })
    loadMoreRequest = { promise: operation, identity }
    return operation
  }

  function loadCities() {
    const requestGeneration = ++cityGeneration
    cityError.value = ''
    let operation: Promise<void>
    operation = foodMapApi.listCities()
      .then((cities) => {
        if (requestGeneration !== cityGeneration) return
        cityOptions.value = cities.map((city) => ({ label: city.cityName, value: city.cityCode }))
      })
      .catch(() => {
        if (requestGeneration !== cityGeneration) return
        cityOptions.value = []
        cityError.value = '城市目录暂时无法加载，同学录仍可继续浏览'
      })
      .finally(() => {
        if (cityRequest === operation) cityRequest = null
      })
    cityRequest = operation
    return operation
  }

  function retryCities() {
    return loadCities()
  }

  function cityName(code: string | null | undefined) {
    return code ? cityOptions.value.find((item) => item.value === code)?.label ?? '' : ''
  }

  function resolveAvatars(items: DirectoryUser[]) {
    return Promise.all(items.map((item) => avatars.resolve(item.userId, item.avatarAssetId)))
  }

  function setKeyword(value: string) { keyword.value = value }
  function setCityFilter(value: string) { cityCode.value = value; return search(true) }
  function setStatusFilter(value: string) { currentStatus.value = value; return search(true) }
  function setClassNameFilter(value: string) { className.value = value; return search(true) }
  function applyAdvancedFilters(classInput: string, yearInput: string): Promise<boolean> | false {
    const parsedYear = parseGraduationYear(yearInput)
    graduationYearError.value = parsedYear.error
    if (parsedYear.error) return false

    className.value = normalizeClassName(classInput)
    graduationYear.value = parsedYear.value
    return search(true)
  }

  function clearFilters() {
    keyword.value = ''
    cityCode.value = ''
    currentStatus.value = ''
    className.value = ''
    graduationYear.value = ''
    graduationYearError.value = ''
    return search(true)
  }

  function cleanup() {
    generation++
    cityGeneration++
    loadMoreRequest = null
    cityRequest = null
    loadingIdentity = null
    loading.value = false
    avatars.cleanup()
  }

  return {
    users, loading, error, page, total, hasMore, keyword, cityCode, currentStatus,
    className, graduationYear, graduationYearError, cityOptions, cityError, search, loadMore, loadCities,
    retryCities, cityName, resolveAvatars, avatarUrl: avatars.url, setKeyword, setCityFilter,
    setStatusFilter, setClassNameFilter, applyAdvancedFilters, clearFilters, cleanup,
  }
}
