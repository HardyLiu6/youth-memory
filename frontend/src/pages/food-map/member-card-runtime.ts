import { ref } from 'vue'
import { createAvatarResolver } from '@/modules/profile/avatar-resolver'
import { createRevealKey, createRevealState } from '@/modules/profile/reveal-state'
import type { ContactRevealResponse, ContactType, FoodMapMember, MediaAccessUrlResponse } from '@/types'

interface MemberRuntimeDependencies {
  revealContact: (userId: string, contactType: ContactType) => Promise<ContactRevealResponse>
  loadAvatarAccessUrl: (assetId: string) => Promise<MediaAccessUrlResponse>
}

/** 地图成员卡片的敏感内存状态；两个地图页面共享相同揭示与头像生命周期。 */
export function createFoodMapMemberRuntime(dependencies: MemberRuntimeDependencies) {
  const revealState = createRevealState()
  const avatarResolver = createAvatarResolver(dependencies.loadAvatarAccessUrl)
  const activity = ref(0)

  function visibleContact(member: FoodMapMember) {
    return (member.contacts || []).find((contact) => contact.visibleToActiveUsers)
  }

  function key(member: FoodMapMember) {
    const contact = visibleContact(member)
    return contact ? createRevealKey(member.userId, contact.type) : null
  }

  function value(member: FoodMapMember) {
    const revealKey = key(member)
    return revealKey ? revealState.value(revealKey) : undefined
  }

  function contactDisplay(member: FoodMapMember) {
    const contact = visibleContact(member)
    if (!contact) return '对方未公开'
    const revealedValue = value(member)
    return revealedValue !== undefined ? revealedValue : contact.maskedValue || '点击查看'
  }

  async function reveal(member: FoodMapMember) {
    const contact = visibleContact(member)
    if (!contact) return false
    const revealKey = createRevealKey(member.userId, contact.type)
    const request = revealState.reveal(
      revealKey,
      contact.type,
      () => dependencies.revealContact(member.userId, contact.type),
    )
    activity.value += 1
    const result = await request
    activity.value += 1
    return result
  }

  function remaining(member: FoodMapMember) {
    const revealKey = key(member)
    return revealKey ? revealState.remaining(revealKey) : 0
  }

  function loading(member: FoodMapMember) {
    activity.value
    const revealKey = key(member)
    return revealKey ? revealState.loading(revealKey) : false
  }

  function error(member: FoodMapMember) {
    const revealKey = key(member)
    return revealKey ? revealState.error(revealKey) : ''
  }

  function avatarUrl(member: FoodMapMember) {
    return avatarResolver.url(member.userId)
  }

  function clearAvatar(member: FoodMapMember) {
    void avatarResolver.resolve(member.userId, null)
  }

  async function syncAvatars(members: FoodMapMember[]) {
    const userIds = members.map((member) => member.userId)
    avatarResolver.reconcileUsers(userIds)
    revealState.reconcileUsers(userIds)
    await Promise.all(members.map((member) => avatarResolver.resolve(member.userId, member.avatarAssetId)))
  }

  function cleanup() {
    revealState.cleanup()
    avatarResolver.cleanup()
  }

  return {
    visibleContact,
    value,
    hasValue: (member: FoodMapMember) => value(member) !== undefined,
    contactDisplay,
    reveal,
    remaining,
    loading,
    error,
    avatarUrl,
    clearAvatar,
    syncAvatars,
    cleanup,
  }
}
