import { describe, expect, it } from 'vitest'
import type { FoodMapMember } from '@/types'
import { buildMemberMarkers } from './member-points'

function createMember(overrides: Partial<FoodMapMember> = {}): FoodMapMember {
  return {
    userId: 'member-1',
    nickname: '李同学',
    realName: '李明',
    avatarAssetId: 'avatar-1',
    cityCode: 'shenzhen',
    locationLat: 22.5431,
    locationLng: 114.0579,
    locationText: '南山区',
    availabilityStatus: 'OPEN_TO_MEET',
    foodTags: ['COFFEE'],
    message: '周末可以一起喝咖啡',
    contacts: [],
    updatedAt: '2026-08-09T00:00:00.000Z',
    ...overrides,
  }
}

function createMemberWithRawCoordinates(
  coordinates: { locationLat?: unknown; locationLng?: unknown },
): FoodMapMember {
  return {
    ...createMember(),
    ...coordinates,
  } as unknown as FoodMapMember
}

describe('buildMemberMarkers', () => {
  it('projects valid precise members in the selected city without member card fields', () => {
    const members = [
      createMember(),
      createMember({ userId: 'member-2', locationLat: 22.544, locationLng: 114.058 }),
    ]

    const markers = buildMemberMarkers('shenzhen', members)

    expect(markers).toEqual([
      { memberId: 'member-1', latitude: 22.5431, longitude: 114.0579 },
      { memberId: 'member-2', latitude: 22.544, longitude: 114.058 },
    ])
    expect(Object.keys(markers[0])).toEqual(['memberId', 'longitude', 'latitude'])
  })

  it('excludes members without a valid, paired coordinate in the exact selected city', () => {
    const markers = buildMemberMarkers('shenzhen', [
      createMember({ userId: 'other-city', cityCode: 'guangzhou' }),
      createMember({ userId: 'null-pair', locationLat: null, locationLng: null }),
      createMember({ userId: 'half-lat', locationLat: null }),
      createMember({ userId: 'half-lng', locationLng: null }),
      createMemberWithRawCoordinates({ locationLat: '22.5431', locationLng: 114.0579 }),
      createMemberWithRawCoordinates({ locationLat: Number.NaN, locationLng: 114.0579 }),
      createMemberWithRawCoordinates({ locationLat: 22.5431, locationLng: Number.POSITIVE_INFINITY }),
      createMember({ userId: 'south-outside', locationLat: 2.9999 }),
      createMember({ userId: 'north-outside', locationLat: 54.0001 }),
      createMember({ userId: 'west-outside', locationLng: 72.9999 }),
      createMember({ userId: 'east-outside', locationLng: 136.0001 }),
    ])

    expect(markers).toEqual([])
  })

  it('requires one selected city', () => {
    const members = [createMember()]

    expect(buildMemberMarkers(null, members)).toEqual([])
    expect(buildMemberMarkers('', members)).toEqual([])
  })

  it('accepts the legal coordinate boundaries and does not mutate members', () => {
    const members = [
      createMember({ userId: 'south-west', locationLat: 3, locationLng: 73 }),
      createMember({ userId: 'north-east', locationLat: 54, locationLng: 136 }),
    ]
    const originalMembers = structuredClone(members)

    expect(buildMemberMarkers('shenzhen', members)).toEqual([
      { memberId: 'south-west', longitude: 73, latitude: 3 },
      { memberId: 'north-east', longitude: 136, latitude: 54 },
    ])
    expect(members).toEqual(originalMembers)
  })
})
