/** 服务端受控成员动态类型。 */
export type MemberActivityType =
  | 'PROFILE_PUBLISHED'
  | 'PROFILE_UPDATED'
  | 'PROFILE_VISIBILITY_UPDATED'
  | 'CONTACTS_UPDATED'
  | 'AVATAR_UPDATED'
  | 'FOOD_MAP_JOINED'
  | 'FOOD_MAP_STATUS_CHANGED'
  | 'FOOD_MAP_UPDATED'

/** 成员动态安全投影，不包含联系方式、留言、坐标或用户 ID。 */
export interface MemberActivity {
  id: string
  activityType: MemberActivityType
  actorDisplayName: string
  cityName: string | null
  availabilityStatus: string | null
  createdAt: string
}
