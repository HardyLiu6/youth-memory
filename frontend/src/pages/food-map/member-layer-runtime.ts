import type { FoodMapMember } from '@/types'
import type { MapMemberMarker } from '@/platform/map'
import { buildMemberMarkers } from '@/modules/food-map/member-points'

export interface FoodMapMemberLayerDependencies {
  setMemberMarkers: (markers: MapMemberMarker[]) => boolean | void
  nextTick: () => Promise<void>
  setSelectedMemberId: (memberId: string | null) => void
  setScrollTarget: (target: string) => void
}

/** 只使用安全成员标识和当前数组序号生成滚动锚点，不包含昵称等资料字段。 */
export function memberCardAnchorId(userId: string, index: number): string {
  const safeMemberId = userId.replace(/[^A-Za-z0-9_-]/g, '')
  return `food-map-member-${index}-${safeMemberId || 'member'}`
}

function sameMarkers(current: MapMemberMarker[] | null, next: MapMemberMarker[]): boolean {
  return current !== null
    && current.length === next.length
    && current.every((marker, index) => {
      const candidate = next[index]
      return candidate !== undefined
        && marker.memberId === candidate.memberId
        && marker.longitude === candidate.longitude
        && marker.latitude === candidate.latitude
    })
}

/** 协调当前已加载成员、地图点层及成员卡片定位，不触发任何成员 API 请求。 */
export function createFoodMapMemberLayerRuntime(dependencies: FoodMapMemberLayerDependencies) {
  let lastMarkers: MapMemberMarker[] | null = null
  let selectedMemberId: string | null = null
  let destroyed = false

  function clearSelection() {
    selectedMemberId = null
    dependencies.setSelectedMemberId(null)
    dependencies.setScrollTarget('')
  }

  function sync(selectedCityCode: string | null, members: FoodMapMember[]) {
    if (destroyed) return
    if (selectedMemberId && !members.some((member) => member.userId === selectedMemberId)) {
      clearSelection()
    }

    const markers = buildMemberMarkers(selectedCityCode, members)
    if (sameMarkers(lastMarkers, markers)) return
    const applied = dependencies.setMemberMarkers(markers)
    if (applied === false) return
    lastMarkers = markers.map((marker) => ({ ...marker }))
  }

  async function select(memberId: string, members: FoodMapMember[]) {
    if (destroyed) return
    const memberIndex = members.findIndex((member) => member.userId === memberId)
    if (memberIndex < 0) return

    selectedMemberId = memberId
    dependencies.setSelectedMemberId(memberId)
    dependencies.setScrollTarget('')
    await dependencies.nextTick()
    if (destroyed || selectedMemberId !== memberId) return
    dependencies.setScrollTarget(memberCardAnchorId(memberId, memberIndex))
  }

  function reset() {
    if (destroyed) return
    lastMarkers = null
    clearSelection()
  }

  function destroy() {
    if (destroyed) return
    destroyed = true
    lastMarkers = null
    clearSelection()
  }

  return {
    sync,
    select,
    reset,
    destroy,
  }
}
