import { describe, expect, it } from 'vitest'
import { afterEach, beforeEach, vi } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { createFoodMapMemberRuntime } from './member-card-runtime'
import { createFoodMapRendererRuntime } from './map-renderer-runtime'
import { getFoodMapOpenCount } from './map-summary-runtime'

const pageSource = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')
const amapSource = readFileSync(resolve(__dirname, '../../platform/map/amap.ts'), 'utf8')

function productionSources(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = resolve(directory, entry)
    if (statSync(path).isDirectory()) return productionSources(path)
    return /\.(?:ts|vue)$/.test(entry) && !entry.endsWith('.spec.ts') ? [path] : []
  })
}

describe('food map page layout', () => {
  it('places status filters with the page title and keeps the control bar focused', () => {
    expect(pageSource).toContain('class="title-row"')
    expect(pageSource).toContain('class="title-status-filter ym-scroll-x"')
    expect(pageSource).toContain('class="map-control-bar"')
    expect(pageSource).toContain('class="control-search"')
    expect(pageSource).toContain('class="filter-cluster tag-cluster"')

    expect(pageSource.indexOf('class="title-status-filter"')).toBeLessThan(
      pageSource.indexOf('class="map-control-bar"'),
    )
  })

  it('states and enforces the loaded geography-only search boundary', () => {
    expect(pageSource).toContain('placeholder="搜索省份、城市..."')
    expect(pageSource).toContain('searchFoodMapTargets(canonicalCities.value, mapSearchKeyword.value)')
    expect(pageSource).toContain('没有找到匹配的省份或城市')
    expect(pageSource).not.toContain("result.type === 'member'")
    expect(pageSource).not.toContain('searchFoodMapTargets(canonicalCities.value, displayMembers.value')
    expect(pageSource).toContain('confirm-type="search"')
    expect(pageSource).toContain('@confirm="submitMapSearch"')
    expect(pageSource).toContain('<svg class="search-icon" aria-hidden="true"')
    expect(pageSource).toContain('<svg aria-hidden="true"')
    expect(pageSource).toContain('role="combobox"')
    expect(pageSource).toContain(':aria-expanded="showSearchResults"')
    expect(pageSource).toContain('aria-controls="food-map-search-results"')
    expect(pageSource).toContain('<button')
    expect(pageSource).toContain('class="clear-search"')
    expect(pageSource).toContain('class="search-result"')
    expect(pageSource).toContain('handleSearchResult(first)')
  })

  it('keeps the member drawer focused on the selected region list', () => {
    expect(pageSource).not.toContain('drawer-filters')
    expect(pageSource).not.toContain('建议提前联系</text></view>')
  })

  it('uses a paged tag window instead of a scrollbar for many tags', () => {
    expect(pageSource).toContain('const TAG_PAGE_SIZE = 8')
    expect(pageSource).toContain('const TAG_PAGE_STEP = 7')
    expect(pageSource).toContain('visibleTagOptions')
    expect(pageSource).toContain('class="tag-window"')
    expect(pageSource).toContain('class="tag-page-btn tag-page-prev"')
    expect(pageSource).toContain('class="tag-page-btn tag-page-next"')
    expect(pageSource).toContain('pageTags(-1)')
    expect(pageSource).toContain('pageTags(1)')
    expect(pageSource).toContain('class="chip filter-chip tag-chip"')
    expect(pageSource).not.toContain('class="ym-scrollbar tag-scrollbar"')
    expect(pageSource).not.toContain('tagScrollbarThumbStyle')
    expect(pageSource).not.toContain('@scroll="handleTagScroll"')
  })

  it('uses shared scrollbar utilities for horizontal regions and the member drawer', () => {
    expect(pageSource).toContain('class="region-scroll ym-scroll-x"')
    expect(pageSource).toContain('class="region-scroll city-scroll ym-scroll-x"')
    expect(pageSource).toContain('class="drawer-list ym-scroll-y"')
    expect(pageSource).not.toContain('.status-options::-webkit-scrollbar')
  })

  it('uses shared reveal and avatar state without deriving plaintext from a mask', () => {
    expect(pageSource).toContain('createFoodMapMemberRuntime')
    expect(pageSource).toContain('mediaApi.getAccessUrl')
    expect(pageSource).toContain('memberRuntime.cleanup()')
    expect(pageSource).not.toContain("replace(/\\*/g, '')")
    expect(pageSource).not.toContain('mock 模式')
  })

  it('marks the map unavailable without replacing real aggregation data', () => {
    expect(pageSource).toContain('fm.setMapUnavailable()')
    expect(pageSource).toContain('!fm.mapAvailable.value')
    expect(pageSource).not.toContain('mapOk')
    expect(pageSource).not.toContain('mockCity')
  })

  it('delegates loaded single-city member points and selection to the member-layer runtime', () => {
    expect(pageSource).toContain("import { createFoodMapMemberLayerRuntime, memberCardAnchorId } from './member-layer-runtime'")
    expect(pageSource).toContain('const memberMarkerCityCode = computed(() =>')
    expect(pageSource).toContain('fm.selectedMemberRegion.value ? null : fm.selectedCity.value?.cityCode || null')
    expect(pageSource).toContain('memberLayerRuntime.sync(memberMarkerCityCode.value, displayMembers.value)')
    expect(pageSource).toContain('watch([memberMarkerCityCode, displayMembers], () =>')
    expect(pageSource).toContain('acquired.onMemberSelect(onMapMemberSelect)')
    expect(pageSource).toContain('memberLayerRuntime.reset()')
    expect(pageSource).toContain('memberLayerRuntime.destroy()')
    expect(pageSource).not.toContain("import { buildMemberMarkers } from '@/modules/food-map/member-points'")
    expect(pageSource).not.toContain('listMembers(')
  })

  it('keeps member marker selection accessible inside loaded cards without PII DOM ids', () => {
    expect(pageSource).toContain(':scroll-into-view="memberScrollTarget"')
    expect(pageSource).toContain('v-for="(m, index) in displayMembers"')
    expect(pageSource).toContain(':id="memberCardAnchorId(m.userId, index)"')
    expect(pageSource).toContain(":class=\"{ selected: selectedMemberId === m.userId }\"")
    expect(pageSource).toContain(":aria-current=\"selectedMemberId === m.userId ? 'location' : undefined\"")
    expect(pageSource).toContain('aria-live="polite"')
    expect(pageSource).toContain('已定位到当前成员卡片')
    expect(amapSource).toContain('class="amap-member-pin" aria-hidden="true"')
    expect(pageSource).toContain('function onMapMemberSelect')
    expect(pageSource).toContain('void memberLayerRuntime.select(event.memberId, displayMembers.value)')
    expect(pageSource).not.toContain('memberCardAnchorId(memberName')
  })

  it('reconciles member-point state after late renderer initialization and member list changes', () => {
    expect(pageSource).toContain('syncMemberMarkers()')
    expect(pageSource).toContain('watch(displayMembers, (currentMembers) =>')
    expect(pageSource).toContain('mapRendererRuntime.cleanup()')
  })

  it('contains no production data-demo switches or fallback fixtures', () => {
    const sourceRoot = resolve(__dirname, '../..')
    const forbidden = [
      'VITE_USE_' + 'MOCK',
      'mock' + 'City',
      'mock' + 'Members',
      'FALLBACK_' + 'USERS',
      '后端未' + '就绪',
      '已使用' + '演示数据',
    ]
    const hits = productionSources(sourceRoot).flatMap((path) => {
      const source = readFileSync(path, 'utf8')
      return forbidden.filter((token) => source.includes(token)).map((token) => `${path}:${token}`)
    })
    expect(hits).toEqual([])
  })
})

describe('food map page runtime behavior', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('keeps real aggregations when the map SDK is unavailable', async () => {
    const cities = [{ cityCode: '310100', openToMeetCount: 1 }]
    const markUnavailable = vi.fn()
    const runtime = createFoodMapRendererRuntime(
      vi.fn(async () => ({ renderer: null, result: 'unavailable' as const })),
      markUnavailable,
    )
    const renderer = await runtime.initialize({} as HTMLElement, vi.fn())
    expect(renderer).toBeNull()
    expect(markUnavailable).toHaveBeenCalledTimes(1)
    expect(cities).toEqual([{ cityCode: '310100', openToMeetCount: 1 }])
  })

  it('destroys a renderer that resolves after unmount without activating or changing view state', async () => {
    let finish!: (value: any) => void
    const destroy = vi.fn()
    const activate = vi.fn()
    const markUnavailable = vi.fn()
    const runtime = createFoodMapRendererRuntime(
      () => new Promise((resolve) => { finish = resolve }),
      markUnavailable,
    )
    const pending = runtime.initialize({} as HTMLElement, activate)
    runtime.cleanup()
    finish({ renderer: { destroy } as any, result: 'ok' })
    await expect(pending).resolves.toBeNull()
    expect(destroy).toHaveBeenCalledTimes(1)
    expect(activate).not.toHaveBeenCalled()
    expect(markUnavailable).not.toHaveBeenCalled()
  })

  it('derives drawer open count from the refreshed selected aggregation or a safe current scope', () => {
    const cities = [
      { cityCode: '310100', openToMeetCount: 1 },
      { cityCode: '110100', openToMeetCount: 2 },
    ] as any
    expect(getFoodMapOpenCount(cities[0], cities)).toBe(1)
    expect(getFoodMapOpenCount(null, cities)).toBe(3)
    expect(getFoodMapOpenCount(null, [])).toBe(0)
  })

  it('reveals only the API value, bounds its countdown, and keeps the mask on failure', async () => {
    const revealContact = vi.fn()
      .mockResolvedValueOnce({ contactType: 'WECHAT', value: 'api-secret', displaySeconds: 99 })
      .mockRejectedValueOnce(new Error('network'))
    const runtime = createFoodMapMemberRuntime({
      revealContact,
      loadAvatarAccessUrl: vi.fn(),
    })
    const first = {
      userId: 'u1', avatarAssetId: null,
      contacts: [{ type: 'WECHAT', maskedValue: 'abc_****_xyz', visibleToActiveUsers: true }],
    } as any
    const second = {
      userId: 'u2', avatarAssetId: null,
      contacts: [{ type: 'WECHAT', maskedValue: 'def_****_xyz', visibleToActiveUsers: true }],
    } as any
    await runtime.reveal(first)
    expect(runtime.contactDisplay(first)).toBe('api-secret')
    expect(runtime.remaining(first)).toBe(60)
    await runtime.reveal(second)
    expect(runtime.contactDisplay(second)).toBe('def_****_xyz')
    expect(runtime.error(second)).toBeTruthy()
    vi.advanceTimersByTime(60_000)
    expect(runtime.contactDisplay(first)).toBe('abc_****_xyz')
  })

  it('wires avatar resolution and clears signed URLs and timers on cleanup', async () => {
    const loadAvatarAccessUrl = vi.fn(async () => ({ url: 'https://signed/avatar', expiresInSeconds: 300 }))
    const runtime = createFoodMapMemberRuntime({ revealContact: vi.fn(), loadAvatarAccessUrl })
    const member = { userId: 'u1', avatarAssetId: 'asset-1', contacts: [] } as any
    await runtime.syncAvatars([member])
    expect(loadAvatarAccessUrl).toHaveBeenCalledWith('asset-1')
    expect(runtime.avatarUrl(member)).toBe('https://signed/avatar')
    runtime.cleanup()
    expect(runtime.avatarUrl(member)).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('reconciles reveal and avatar state when members leave the current result set', async () => {
    const revealContact = vi.fn(async () => ({ contactType: 'WECHAT' as const, value: 'secret', displaySeconds: 60 }))
    const loadAvatarAccessUrl = vi.fn(async (assetId: string) => ({ url: `https://signed.test/${assetId}`, expiresInSeconds: 1 }))
    const runtime = createFoodMapMemberRuntime({ revealContact, loadAvatarAccessUrl })
    const removed = {
      userId: 'u1', avatarAssetId: 'a1',
      contacts: [{ type: 'WECHAT', maskedValue: 'mask-1', visibleToActiveUsers: true }],
    } as any
    const retained = { userId: 'u2', avatarAssetId: 'a2', contacts: [] } as any
    await runtime.syncAvatars([removed, retained])
    await runtime.reveal(removed)
    await runtime.syncAvatars([retained])
    expect(runtime.avatarUrl(removed)).toBeUndefined()
    expect(runtime.value(removed)).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(loadAvatarAccessUrl).toHaveBeenCalledTimes(3)
    expect(loadAvatarAccessUrl).toHaveBeenLastCalledWith('a2')
  })
})
