import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, ref } from 'vue'
import type { CityAggregation } from '@/types'

const harness = vi.hoisted(() => ({ current: null as any }))

vi.mock('@/modules/food-map/use-food-map', () => ({
  useFoodMap: () => harness.current,
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ account: { accountStatus: 'ACTIVE' } }),
}))

vi.mock('@/modules/auth/page-access', async () => {
  const { ref } = await import('vue')
  return {
    useActivePageAccess: () => ({
      accessState: ref('active'),
      initialize: async (loader: () => void | Promise<void>) => {
        await loader()
        return true
      },
      retry: vi.fn(),
    }),
  }
})

vi.mock('@/platform/map', () => ({
  createAmapRenderer: vi.fn(async () => ({ renderer: null, result: 'unavailable' })),
}))

vi.mock('@/api', () => ({
  mediaApi: { getAccessUrl: vi.fn() },
  userApi: { revealContact: vi.fn() },
}))

import FoodMapPage from './index.vue'

const cities: CityAggregation[] = [
  {
    cityCode: '440100', cityName: '广州', provinceName: '广东省',
    longitude: 113.2644, latitude: 23.1291, visibleMemberCount: 12,
    openToMeetCount: 7, coffeeCount: 4,
  },
  {
    cityCode: '440300', cityName: '深圳', provinceName: '广东省',
    longitude: 114.0579, latitude: 22.5431, visibleMemberCount: 16,
    openToMeetCount: 10, coffeeCount: 6,
  },
]

function createMapHarness(inputCities: CityAggregation[] = cities) {
  const members = ref([])
  const selectedCity = ref<CityAggregation | null>(null)
  const selectedMemberRegion = ref(null)
  return {
    cities: ref(inputCities), citiesLoading: ref(false), citiesError: ref(''),
    members, membersLoading: ref(false), membersError: ref(''), memberTotal: ref(0),
    selectedCity, selectedMemberRegion,
    options: ref({ availabilityStatuses: [], foodTags: [], locationPrecisions: [], contactVisibilityLevels: [] }),
    optionsError: ref(''), mapAvailable: ref(false),
    statusFilter: ref(''), tagFilter: ref(''),
    hasMoreMembers: computed(() => false),
    loadCities: vi.fn(async () => undefined),
    loadOptions: vi.fn(async () => undefined),
    selectMemberRegion: vi.fn(async () => undefined),
    selectCity: vi.fn(async (city: CityAggregation) => { selectedCity.value = city }),
    loadMembers: vi.fn(async () => undefined), loadMoreMembers: vi.fn(),
    setMapUnavailable: vi.fn(), setStatusFilter: vi.fn(), setTagFilter: vi.fn(),
  }
}

async function mountPage(inputCities: CityAggregation[] = cities, clearInitialSelections = true) {
  harness.current = createMapHarness(inputCities)
  const wrapper = mount(FoodMapPage, {
    global: {
      stubs: {
        YmTopnav: true,
        YmPageAccessState: true,
        ScrollView: { template: '<div><slot /></div>' },
      },
    },
  })
  document.body.appendChild(wrapper.element)
  await flushPromises()
  if (clearInitialSelections) {
    harness.current.selectMemberRegion.mockClear()
    harness.current.selectCity.mockClear()
  }
  return wrapper
}

async function openSearch(wrapper: Awaited<ReturnType<typeof mountPage>>, query = '广东') {
  const input = wrapper.get('.map-search-input')
  await input.trigger('focus')
  await input.setValue(query)
  await nextTick()
  return input
}

beforeEach(() => {
  vi.useFakeTimers()
  document.body.innerHTML = ''
  Object.assign(globalThis, { IntersectionObserver: undefined })
  Object.assign(uni, { navigateTo: vi.fn(), reLaunch: vi.fn(), showToast: vi.fn() })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('food map mounted geography search', () => {
  const unsafeCities: CityAggregation[] = [
    cities[1],
    { ...cities[0], cityCode: 'invalid', cityName: '非法城市', visibleMemberCount: 99 },
    cities[0],
    { ...cities[0], cityName: '伪造广州', longitude: cities[0].longitude + 1, visibleMemberCount: 88 },
  ]

  it('builds the initial country member region only from canonical non-conflicting cities', async () => {
    const wrapper = await mountPage(unsafeCities, false)

    expect(harness.current.selectMemberRegion).toHaveBeenCalledOnce()
    expect(harness.current.selectMemberRegion).toHaveBeenCalledWith({
      key: 'country',
      title: '全国',
      cities: [cities[1]],
    })
    wrapper.unmount()
  })

  it('never renders or selects malformed and conflicting city markers after province drill', async () => {
    const wrapper = await mountPage(unsafeCities)
    const guangdong = wrapper.findAll('.region-strip .chip')
      .find((chip) => chip.text().includes('广东省'))
    expect(guangdong).toBeDefined()

    await guangdong!.trigger('tap')
    await nextTick()

    const markers = wrapper.findAll('.pin')
    expect(markers.map((marker) => marker.text())).toEqual(['深圳 · 16'])
    await markers[0].trigger('tap')
    expect(harness.current.selectCity).toHaveBeenCalledWith(cities[1])
    wrapper.unmount()
  })

  it('opens an accessible combobox and selects the second result by click', async () => {
    const wrapper = await mountPage()
    const input = await openSearch(wrapper)
    const results = wrapper.findAll('button.search-result')

    expect(input.attributes('role')).toBe('combobox')
    expect(input.attributes('aria-expanded')).toBe('true')
    expect(input.attributes('aria-controls')).toBe('food-map-search-results')
    expect(results.map((result) => result.text())).toEqual([
      expect.stringContaining('广东省'),
      expect.stringContaining('深圳'),
      expect.stringContaining('广州'),
    ])
    expect(results[1].attributes('aria-label')).toContain('深圳，城市')
    await results[1].trigger('click')
    expect(harness.current.selectCity).toHaveBeenCalledOnce()
    expect(harness.current.selectCity).toHaveBeenCalledWith(expect.objectContaining({ cityCode: '440300' }))
    wrapper.unmount()
  })

  it('keeps results tabbable through input blur and activates Enter and Space exactly once', async () => {
    const wrapper = await mountPage()
    const input = await openSearch(wrapper)
    const results = wrapper.findAll('button.search-result')
    expect(results.every((result) => result.attributes('tabindex') === '0')).toBe(true)

    await input.trigger('blur')
    await results[1].trigger('focus')
    await vi.advanceTimersByTimeAsync(200)
    expect(wrapper.findAll('button.search-result')).toHaveLength(3)
    await results[1].trigger('keydown', { key: 'Enter' })
    expect(harness.current.selectCity).toHaveBeenCalledOnce()

    harness.current.selectCity.mockClear()
    await openSearch(wrapper)
    const reopened = wrapper.findAll('button.search-result')
    await reopened[2].trigger('keydown', { key: ' ' })
    expect(harness.current.selectCity).toHaveBeenCalledOnce()
    expect(harness.current.selectCity).toHaveBeenCalledWith(expect.objectContaining({ cityCode: '440100' }))
    wrapper.unmount()
  })

  it('submits the first result, clears back to a focused empty state, and closes after external blur', async () => {
    const wrapper = await mountPage()
    const input = await openSearch(wrapper)

    await input.trigger('confirm')
    expect(harness.current.selectMemberRegion).toHaveBeenCalledOnce()
    expect(harness.current.selectMemberRegion).toHaveBeenCalledWith(expect.objectContaining({
      key: 'province:广东省', title: '广东省',
      cities: [
        expect.objectContaining({ cityCode: '440300' }),
        expect.objectContaining({ cityCode: '440100' }),
      ],
    }))

    await openSearch(wrapper)
    await wrapper.get('button.clear-search').trigger('click')
    await nextTick()
    expect((input.element as HTMLInputElement).value).toBe('')
    expect(input.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('#food-map-search-results').exists()).toBe(false)
    expect(document.activeElement).toBe(input.element)

    await input.setValue('广东')
    await input.trigger('blur')
    await vi.advanceTimersByTimeAsync(141)
    expect(input.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('#food-map-search-results').exists()).toBe(false)
    wrapper.unmount()
  })

  it('announces an accurate empty result without rendering a result list', async () => {
    const wrapper = await mountPage()
    harness.current.members.value = [{
      userId: 'private-member', nickname: '绝密昵称', realName: '真实姓名',
      cityCode: '440300', foodTags: ['COFFEE'], contacts: [],
    }]
    const input = await openSearch(wrapper, '绝密昵称')
    expect(input.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('#food-map-search-results').exists()).toBe(false)

    await input.trigger('confirm')
    await nextTick()
    expect(wrapper.text()).toContain('没有找到匹配的省份或城市')
    expect(harness.current.selectCity).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
