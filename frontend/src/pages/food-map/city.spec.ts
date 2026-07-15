import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createFoodMapCityRuntime } from './city-page-runtime'

const shanghai = {
  cityCode: '310100',
  cityName: '上海',
  provinceName: '上海市',
  provinceAdcode: '310000',
  cityAdcode: '310100',
  longitude: 121.47,
  latitude: 31.23,
}

function createMapModel() {
  return {
    members: ref<any[]>([]),
    membersLoading: ref(false),
    membersError: ref(''),
    memberTotal: ref(0),
    hasMoreMembers: ref(false),
    options: ref<any>(null),
    optionsError: ref(''),
    keywordFilter: ref(''),
    statusFilter: ref<any>(''),
    tagFilter: ref<any>(''),
    loadMembers: vi.fn(async () => {}),
    loadMoreMembers: vi.fn(async () => {}),
    loadOptions: vi.fn(async () => {}),
  }
}

describe('food map city page runtime', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('does not request members for an unknown controlled city code', async () => {
    const map = createMapModel()
    const listCities = vi.fn(async () => [shanghai])
    const runtime = createFoodMapCityRuntime(map, listCities)
    await runtime.initialize('unknown')
    expect(runtime.invalidCity.value).toBe(true)
    expect(map.loadMembers).not.toHaveBeenCalled()
  })

  it('uses the API catalog city name and exposes real total and empty state', async () => {
    const map = createMapModel()
    map.memberTotal.value = 7
    const runtime = createFoodMapCityRuntime(
      map,
      async () => [shanghai],
    )
    await runtime.initialize('310100')
    expect(runtime.cityName.value).toBe('上海')
    expect(runtime.totalCount.value).toBe(7)
    expect(runtime.memberState.value).toBe('empty')
    expect(map.loadMembers).toHaveBeenCalledWith('310100', true)
  })

  it('exposes a retryable member error and retries the failed reset', async () => {
    const map = createMapModel()
    const runtime = createFoodMapCityRuntime(map, async () => [shanghai])
    await runtime.initialize('310100')
    map.membersError.value = '暂时无法加载'
    expect(runtime.memberState.value).toBe('error')
    await runtime.retryMembers()
    expect(map.loadMembers).toHaveBeenLastCalledWith('310100', true)
  })

  it('sends keyword, status and tag filters through the backend member request', async () => {
    const map = createMapModel()
    const runtime = createFoodMapCityRuntime(map, async () => [shanghai])
    await runtime.initialize('310100')
    runtime.keyword.value = '  林同学  '
    runtime.localStatus.value = 'OPEN_TO_MEET'
    runtime.localTag.value = 'COFFEE'
    await runtime.applyFilters()
    expect(map.keywordFilter.value).toBe('林同学')
    expect(map.statusFilter.value).toBe('OPEN_TO_MEET')
    expect(map.tagFilter.value).toBe('COFFEE')
    expect(map.loadMembers).toHaveBeenLastCalledWith('310100', true)
  })

  it.each([null, {}, { items: [] }])('turns malformed catalog response %j into a retryable error', async (catalog) => {
    const map = createMapModel()
    const runtime = createFoodMapCityRuntime(map, async () => catalog as never)
    await expect(runtime.initialize('310100')).resolves.toBeUndefined()
    expect(runtime.memberState.value).toBe('catalog-error')
    expect(map.loadMembers).not.toHaveBeenCalled()
  })
})
