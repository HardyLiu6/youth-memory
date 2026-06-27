import { ref, computed } from 'vue'
import { userApi } from '@/api'
import { ApiError } from '@/api'
import type { DirectoryUser, PageData } from '@/types'

/**
 * 同学录模块：搜索、筛选、分页
 */
export function useClassmates() {
  const users = ref<DirectoryUser[]>([])
  const loading = ref(false)
  const error = ref('')
  const page = ref(1)
  const pageSize = ref(20)
  const total = ref(0)
  const hasMore = computed(() => users.value.length < total.value)

  // 筛选条件
  const keyword = ref('')
  const cityCode = ref('')
  const currentStatus = ref('')
  const className = ref('')
  const graduationYear = ref<number | ''>('')

  // 城市选项（从搜索结果或配置中提取）
  const cityOptions = ref<{ label: string; value: string }[]>([])

  async function search(reset = false) {
    if (reset) {
      page.value = 1
      users.value = []
    }
    loading.value = true
    error.value = ''
    try {
      const result: PageData<DirectoryUser> = await userApi.listDirectory({
        page: page.value,
        pageSize: pageSize.value,
        keyword: keyword.value.trim() || undefined,
        cityCode: cityCode.value || undefined,
        currentStatus: currentStatus.value || undefined,
        className: className.value || undefined,
        graduationYear: typeof graduationYear.value === 'number' ? graduationYear.value : undefined,
      })
      if (reset) {
        users.value = result.items
      } else {
        users.value = [...users.value, ...result.items]
      }
      total.value = result.total
    } catch (err) {
      if (err instanceof ApiError) {
        error.value = err.message
      } else {
        error.value = '搜索失败，请稍后重试'
      }
    } finally {
      loading.value = false
    }
  }

  function loadMore() {
    if (hasMore.value && !loading.value) {
      page.value++
      search()
    }
  }

  function setKeyword(value: string) {
    keyword.value = value
  }

  function setCityFilter(value: string) {
    cityCode.value = value
    search(true)
  }

  function setStatusFilter(value: string) {
    currentStatus.value = value
    search(true)
  }

  function setClassNameFilter(value: string) {
    className.value = value
    search(true)
  }

  function setGraduationYearFilter(value: number | '') {
    graduationYear.value = value
    search(true)
  }

  function clearFilters() {
    keyword.value = ''
    cityCode.value = ''
    currentStatus.value = ''
    className.value = ''
    graduationYear.value = ''
    search(true)
  }

  return {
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
    cityOptions,
    search,
    loadMore,
    setKeyword,
    setCityFilter,
    setStatusFilter,
    setClassNameFilter,
    setGraduationYearFilter,
    clearFilters,
  }
}
