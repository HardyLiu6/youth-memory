import { flushPromises, mount } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublicFoodMapProfile, PublicUserProfile } from '@/types'

const USER_ID = '123e4567-e89b-42d3-a456-426614174000'
const harness = vi.hoisted(() => ({ current: null as any }))

vi.mock('@/modules/profile/use-public-profile', () => ({
  usePublicProfile: () => harness.current,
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

import PublicProfilePage from './public.vue'

function profile(patch: Partial<PublicUserProfile> = {}): PublicUserProfile {
  return {
    userId: USER_ID,
    nickname: '拾光同学',
    realName: '周同学',
    className: '计算机 2 班',
    major: '计算机科学与技术',
    graduationYear: 2026,
    currentCityCode: '110100',
    currentStatus: 'POSTGRADUATE',
    bio: '在北京继续学习，也期待和老同学再见。',
    avatarAssetId: null,
    contacts: [{ type: 'WECHAT', maskedValue: 'wx_****', visibleToActiveUsers: true }],
    cardStyle: {
      background: 'BLUEPRINT',
      backgroundAssetId: null,
      accent: 'BLUE',
      avatarShape: 'SQUIRCLE',
      showAvatar: true,
      showRealNameBadge: true,
      showBio: true,
      showCity: true,
      showGraduationYear: true,
      showClassName: true,
      showCurrentStatus: true,
    },
    ...patch,
  }
}

function foodMap(): PublicFoodMapProfile {
  return {
    userId: USER_ID,
    nickname: '拾光同学',
    avatarAssetId: null,
    cityCode: '110100',
    districtCode: '110108',
    locationPrecision: 'DISTRICT',
    locationLat: null,
    locationLng: null,
    locationText: '海淀区',
    availabilityStatus: 'OPEN_TO_MEET',
    foodTags: ['COFFEE', 'CANTEEN_MEMORY'],
    message: '周末有空，一起喝杯咖啡。',
    updatedAt: '2026-08-06T12:00:00+08:00',
  }
}

function createHarness() {
  const profileValue = ref<PublicUserProfile | null>(profile())
  const foodMapValue = ref<PublicFoodMapProfile | null>(foodMap())
  const profileLoading = ref(false)
  const profileError = ref('')
  const foodMapLoading = ref(false)
  const foodMapError = ref('')
  const foodMapEmpty = ref(false)
  const backgroundLoading = ref(false)
  const backgroundUrl = ref('')
  const backgroundError = ref('')
  return {
    profile: profileValue,
    foodMap: foodMapValue,
    profileLoading,
    profileError,
    foodMapLoading,
    foodMapError,
    foodMapEmpty,
    backgroundLoading,
    backgroundUrl,
    backgroundError,
    avatarUrl: ref(''),
    cityName: computed(() => profileValue.value?.currentCityCode === '110100' ? '北京市' : ''),
    cityNameFor: vi.fn((cityCode: string | null) => cityCode === '110100' ? '北京市' : ''),
    cityError: ref(''),
    load: vi.fn(async () => undefined),
    retryProfile: vi.fn(async () => undefined),
    retryFoodMap: vi.fn(async () => undefined),
    retryBackground: vi.fn(async () => undefined),
    retryCities: vi.fn(async () => undefined),
    reveal: vi.fn(async () => true),
    revealedValue: vi.fn(() => ''),
    revealRemaining: vi.fn(() => 0),
    revealError: vi.fn(() => ''),
    revealLoading: vi.fn(() => false),
    cleanup: vi.fn(),
  }
}

async function mountPage() {
  harness.current = createHarness()
  const wrapper = mount(PublicProfilePage, {
    global: {
      stubs: {
        YmPageAccessState: true,
      },
    },
  })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  Object.assign(globalThis, {
    getCurrentPages: () => [{ options: { userId: encodeURIComponent(USER_ID) } }],
  })
  Object.assign(uni, {
    reLaunch: vi.fn(),
    navigateBack: vi.fn(),
    navigateTo: vi.fn(),
    showToast: vi.fn(),
  })
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('mounted public profile page', () => {
  it('loads the route member and exposes three native tab buttons', async () => {
    const wrapper = await mountPage()

    expect(harness.current.load).toHaveBeenCalledWith(USER_ID)
    const tabs = wrapper.findAll('button.public-tab')
    expect(tabs.map(tab => tab.text())).toEqual(['基本资料', '蹭饭资料', '联系方式'])
    expect(tabs.map(tab => tab.attributes('type'))).toEqual(['button', 'button', 'button'])
    expect(tabs.map(tab => tab.attributes('role'))).toEqual([undefined, undefined, undefined])
    expect(tabs[0].attributes('aria-pressed')).toBe('true')

    await tabs[1].trigger('click')
    expect(tabs[0].attributes('aria-pressed')).toBe('false')
    expect(tabs[1].attributes('aria-pressed')).toBe('true')
    expect(wrapper.text()).toContain('周末有空，一起喝杯咖啡。')
    wrapper.unmount()
  })

  it('keeps successful food content reachable when profile loading fails', async () => {
    const wrapper = await mountPage()
    harness.current.profile.value = null
    harness.current.profileError.value = '个人资料加载失败，请稍后重试'
    await flushPromises()

    expect(wrapper.text()).toContain('个人资料暂时无法加载')
    await wrapper.get('button.public-tab[data-tab="food"]').trigger('click')
    expect(wrapper.text()).toContain('欢迎约饭')
    expect(wrapper.text()).toContain('海淀区')
    expect(wrapper.text()).not.toContain('蹭饭资料暂时无法加载')

    await wrapper.get('button.profile-retry').trigger('click')
    expect(harness.current.retryProfile).toHaveBeenCalledOnce()
    expect(harness.current.retryFoodMap).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('renders food error and private empty states without concealing the profile hero', async () => {
    const wrapper = await mountPage()
    await wrapper.get('button.public-tab[data-tab="food"]').trigger('click')
    harness.current.foodMap.value = null
    harness.current.foodMapError.value = '蹭饭资料暂时无法加载'
    await flushPromises()

    expect(wrapper.text()).toContain('拾光同学')
    expect(wrapper.text()).toContain('蹭饭资料暂时无法加载')
    await wrapper.get('button.food-map-retry').trigger('click')
    expect(harness.current.retryFoodMap).toHaveBeenCalledOnce()

    harness.current.foodMapError.value = ''
    harness.current.foodMapEmpty.value = true
    await flushPromises()
    expect(wrapper.text()).toContain('对方暂未公开蹭饭资料')
    wrapper.unmount()
  })

  it('can retry a failed city catalog from CITY food content when the hero hides city', async () => {
    const wrapper = await mountPage()
    harness.current.profile.value = profile({
      cardStyle: { ...profile().cardStyle, showCity: false },
    })
    harness.current.foodMap.value = {
      ...foodMap(),
      districtCode: null,
      locationPrecision: 'CITY',
      locationText: null,
    }
    harness.current.cityNameFor.mockReturnValue('')
    harness.current.cityError.value = '城市信息暂不可用'
    await wrapper.get('button.public-tab[data-tab="food"]').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('城市信息暂不可用')
    expect(wrapper.findAll('button.city-retry')).toHaveLength(1)
    await wrapper.get('button.food-city-retry').trigger('click')
    expect(harness.current.retryCities).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('applies the server card style and its visibility switches to the hero', async () => {
    const wrapper = await mountPage()
    const hidden = profile({
      cardStyle: {
        ...profile().cardStyle,
        background: 'CUSTOM',
        backgroundAssetId: '123e4567-e89b-42d3-a456-426614174099',
        accent: 'GREEN',
        avatarShape: 'CIRCLE',
        showAvatar: false,
        showRealNameBadge: false,
        showBio: false,
        showCity: false,
        showGraduationYear: false,
        showClassName: false,
        showCurrentStatus: false,
      },
    })
    harness.current.profile.value = hidden
    harness.current.backgroundUrl.value = 'https://media.example/card'
    await flushPromises()

    const hero = wrapper.get('.public-hero')
    expect(hero.attributes('data-background')).toBe('custom')
    expect(hero.attributes('data-accent')).toBe('green')
    expect(hero.attributes('style')).toContain('https://media.example/card')
    expect(wrapper.find('.avatar-zone').exists()).toBe(false)
    expect(wrapper.find('.real-name-badge').exists()).toBe(false)
    expect(wrapper.find('.bio').exists()).toBe(false)
    expect(wrapper.findAll('.chip')).toHaveLength(0)
    expect(wrapper.text()).toContain('拾光同学')
    wrapper.unmount()
  })

  it('keeps built-in hero content when the custom background short link fails', async () => {
    const wrapper = await mountPage()
    harness.current.profile.value = profile({
      cardStyle: {
        ...profile().cardStyle,
        background: 'CUSTOM',
        backgroundAssetId: '123e4567-e89b-42d3-a456-426614174099',
      },
    })
    harness.current.backgroundError.value = '名片背景暂时无法加载'
    await flushPromises()

    expect(wrapper.get('.public-hero').attributes('style') || '').not.toContain('background-image')
    expect(wrapper.text()).toContain('拾光同学')
    expect(wrapper.text()).toContain('名片背景暂时无法加载')
    await wrapper.get('button.background-retry').trigger('click')
    expect(harness.current.retryBackground).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('uses a native button for contact reveal and cleans up on unmount', async () => {
    const wrapper = await mountPage()
    await wrapper.get('button.public-tab[data-tab="contact"]').trigger('click')

    const reveal = wrapper.get('button.reveal-btn')
    expect(reveal.attributes('type')).toBe('button')
    await reveal.trigger('click')
    expect(harness.current.reveal).toHaveBeenCalledWith('WECHAT')

    wrapper.unmount()
    expect(harness.current.cleanup).toHaveBeenCalledOnce()
  })
})
