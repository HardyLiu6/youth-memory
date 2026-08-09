import { describe, expect, it, vi } from 'vitest'
import type { FoodMapMember } from '@/types'
import {
  createFoodMapMemberLayerRuntime,
  memberCardAnchorId,
} from './member-layer-runtime'

function createMember(overrides: Partial<FoodMapMember> = {}): FoodMapMember {
  return {
    userId: 'member-1',
    nickname: '不应进入锚点的昵称',
    realName: null,
    avatarAssetId: null,
    cityCode: 'shenzhen',
    locationLat: 22.5431,
    locationLng: 114.0579,
    locationText: '南山区',
    availabilityStatus: 'OPEN_TO_MEET',
    foodTags: [],
    message: null,
    contacts: [],
    updatedAt: '2026-08-09T00:00:00.000Z',
    ...overrides,
    districtCode: overrides.districtCode ?? null,
  }
}

function createRuntime(options: { rendererReady?: boolean } = {}) {
  let rendererReady = options.rendererReady ?? true
  const events: string[] = []
  const setMemberMarkers = vi.fn(() => rendererReady)
  const setSelectedMemberId = vi.fn((memberId: string | null) => {
    events.push(`selected:${memberId ?? ''}`)
  })
  const setScrollTarget = vi.fn((target: string) => {
    events.push(`scroll:${target}`)
  })
  const nextTick = vi.fn(async () => {
    events.push('tick')
  })
  const runtime = createFoodMapMemberLayerRuntime({
    setMemberMarkers,
    setSelectedMemberId,
    setScrollTarget,
    nextTick,
  })
  return {
    runtime,
    events,
    nextTick,
    setMemberMarkers,
    setSelectedMemberId,
    setScrollTarget,
    setRendererReady(value: boolean) {
      rendererReady = value
    },
  }
}

describe('food map member layer runtime', () => {
  it('syncs the current single-city projection after a renderer becomes available', () => {
    const harness = createRuntime({ rendererReady: false })
    const members = [createMember()]

    harness.runtime.sync('shenzhen', members)
    harness.setRendererReady(true)
    harness.runtime.reset()
    harness.runtime.sync('shenzhen', members)

    expect(harness.setMemberMarkers).toHaveBeenLastCalledWith([
      { memberId: 'member-1', latitude: 22.5431, longitude: 114.0579 },
    ])
  })

  it('clears the layer outside a selected city and reprojects appended pages', () => {
    const harness = createRuntime()
    const firstPage = [createMember()]
    const appended = [
      ...firstPage,
      createMember({ userId: 'member-2', locationLat: 22.544, locationLng: 114.058 }),
    ]

    harness.runtime.sync('shenzhen', firstPage)
    harness.runtime.sync('shenzhen', appended)
    harness.runtime.sync(null, appended)

    expect(harness.setMemberMarkers).toHaveBeenNthCalledWith(2, [
      { memberId: 'member-1', latitude: 22.5431, longitude: 114.0579 },
      { memberId: 'member-2', latitude: 22.544, longitude: 114.058 },
    ])
    expect(harness.setMemberMarkers).toHaveBeenLastCalledWith([])
  })

  it('skips identical projections but updates changed coordinates or member ids', () => {
    const harness = createRuntime()
    const initial = [createMember()]

    harness.runtime.sync('shenzhen', initial)
    harness.runtime.sync('shenzhen', initial.map((member) => ({ ...member })))
    harness.runtime.sync('shenzhen', [createMember({ locationLat: 22.55 })])
    harness.runtime.sync('shenzhen', [createMember({ userId: 'member-2', locationLat: 22.55 })])

    expect(harness.setMemberMarkers).toHaveBeenCalledTimes(3)
  })

  it('clears selection and scroll when the selected member leaves the loaded list', async () => {
    const harness = createRuntime()
    const selected = createMember()
    await harness.runtime.select(selected.userId, [selected])
    harness.events.length = 0

    harness.runtime.sync('shenzhen', [createMember({ userId: 'member-2' })])

    expect(harness.events).toEqual(['selected:', 'scroll:'])
  })

  it('ignores unknown or stale marker selections without changing selection or scroll', async () => {
    const harness = createRuntime()

    await harness.runtime.select('old-member', [createMember()])

    expect(harness.setSelectedMemberId).not.toHaveBeenCalled()
    expect(harness.setScrollTarget).not.toHaveBeenCalled()
    expect(harness.nextTick).not.toHaveBeenCalled()
  })

  it('restarts scroll targeting for every repeated valid marker selection', async () => {
    const harness = createRuntime()
    const member = createMember()
    const anchor = memberCardAnchorId(member.userId, 0)

    await harness.runtime.select(member.userId, [member])
    await harness.runtime.select(member.userId, [member])

    expect(harness.events).toEqual([
      'selected:member-1', 'scroll:', 'tick', `scroll:${anchor}`,
      'selected:member-1', 'scroll:', 'tick', `scroll:${anchor}`,
    ])
  })

  it('builds a stable sanitized anchor without nickname or unsafe characters', () => {
    const anchor = memberCardAnchorId('user.中文$-_', 3)

    expect(anchor).toBe('food-map-member-3-user-_')
    expect(anchor).not.toContain('不应进入锚点的昵称')
    expect(anchor).toMatch(/^[A-Za-z0-9_-]+$/)
  })

  it('resets projection caching for a replacement renderer and clears state on destroy', async () => {
    const harness = createRuntime()
    const members = [createMember()]
    harness.runtime.sync('shenzhen', members)
    harness.runtime.sync('shenzhen', members)
    harness.runtime.reset()
    harness.runtime.sync('shenzhen', members)
    await harness.runtime.select('member-1', members)
    harness.events.length = 0

    harness.runtime.destroy()

    expect(harness.setMemberMarkers).toHaveBeenCalledTimes(2)
    expect(harness.events).toEqual(['selected:', 'scroll:'])
  })
})
