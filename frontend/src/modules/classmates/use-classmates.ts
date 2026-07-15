import { computed, ref } from 'vue'
import { ApiError, foodMapApi, mediaApi, userApi } from '@/api'
import { createAvatarResolver } from '@/modules/profile/avatar-resolver'
import type { DirectoryUser, PageData } from '@/types'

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
  const cityOptions = ref<{ label: string; value: string }[]>([])
  const cityError = ref('')
  const avatars = createAvatarResolver(mediaApi.getAccessUrl)
  let generation = 0
  let loadMorePromise: Promise<void> | null = null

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

  async function search(reset = false): Promise<boolean> {
    const requestGeneration = reset ? ++generation : generation
    const requestPage = reset ? 1 : page.value
    if (reset) {
      page.value = 1
      users.value = []
      total.value = 0
      avatars.reset()
    }
    loading.value = true
    error.value = ''
    try {
      const result: PageData<DirectoryUser> = await userApi.listDirectory(query(requestPage))
      if (requestGeneration !== generation) return false
      users.value = reset ? result.items : [...users.value, ...result.items]
      total.value = result.total
      void resolveAvatars(result.items)
      return true
    } catch (err) {
      if (requestGeneration !== generation) return false
      if (reset) {
        users.value = []
        total.value = 0
      }
      error.value = err instanceof ApiError ? err.message : '搜索失败，请稍后重试'
      return false
    } finally {
      if (requestGeneration === generation) loading.value = false
    }
  }

  function loadMore(): Promise<void> {
    if (!hasMore.value) return Promise.resolve()
    if (loadMorePromise) return loadMorePromise
    const nextPage = page.value + 1
    const requestGeneration = generation
    loading.value = true
    error.value = ''
    loadMorePromise = userApi.listDirectory(query(nextPage))
      .then((result) => {
        if (requestGeneration !== generation) return
        users.value = [...users.value, ...result.items]
        total.value = result.total
        page.value = nextPage
        void resolveAvatars(result.items)
      })
      .catch((err) => {
        if (requestGeneration === generation) {
          error.value = err instanceof ApiError ? err.message : '加载更多失败，请稍后重试'
        }
      })
      .finally(() => {
        if (requestGeneration === generation) loading.value = false
        loadMorePromise = null
      })
    return loadMorePromise
  }

  async function loadCities() {
    cityError.value = ''
    try {
      const cities = await foodMapApi.listCities()
      cityOptions.value = cities.map((city) => ({ label: city.cityName, value: city.cityCode }))
    } catch {
      cityOptions.value = []
      cityError.value = '城市目录暂时无法加载，同学录仍可继续浏览'
    }
  }

  function resolveAvatars(items: DirectoryUser[]) {
    return Promise.all(items.map((item) => avatars.resolve(item.userId, item.avatarAssetId)))
  }

  function setKeyword(value: string) { keyword.value = value }
  function setCityFilter(value: string) { cityCode.value = value; return search(true) }
  function setStatusFilter(value: string) { currentStatus.value = value; return search(true) }
  function setClassNameFilter(value: string) { className.value = value; return search(true) }
  function setGraduationYearFilter(value: number | '') { graduationYear.value = value; return search(true) }
  function clearFilters() {
    keyword.value = ''
    cityCode.value = ''
    currentStatus.value = ''
    className.value = ''
    graduationYear.value = ''
    return search(true)
  }
  function cleanup() {
    generation++
    loadMorePromise = null
    avatars.cleanup()
  }

  return {
    users, loading, error, page, total, hasMore, keyword, cityCode, currentStatus,
    className, graduationYear, cityOptions, cityError, search, loadMore, loadCities,
    resolveAvatars, avatarUrl: avatars.url, setKeyword, setCityFilter, setStatusFilter,
    setClassNameFilter, setGraduationYearFilter, clearFilters, cleanup,
  }
}
