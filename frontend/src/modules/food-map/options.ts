import type { AvailabilityStatus, FoodMapOptions, FoodTag } from '@/types'

const ALL_AVAILABILITY_STATUSES: readonly AvailabilityStatus[] = [
  'OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY',
]
const ALL_FOOD_TAGS: readonly FoodTag[] = [
  'COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ',
  'CANTEEN_MEMORY', 'CITY_WALK', 'WEEKEND_MEAL', 'OTHER',
]

/** 校验后端固定全量选项，防止缺失、未知值或重复值进入页面。 */
export function hasValidFoodMapOptions(options: FoodMapOptions | null): options is FoodMapOptions {
  return Boolean(options
    && hasExactUniqueValues(options.availabilityStatuses, ALL_AVAILABILITY_STATUSES)
    && hasExactUniqueValues(options.foodTags, ALL_FOOD_TAGS)
    && typeof options.privacyPolicyVersion === 'string'
    && options.privacyPolicyVersion.trim()
    && typeof options.privacyPolicyText === 'string'
    && options.privacyPolicyText.trim())
}

function hasExactUniqueValues<T extends string>(value: unknown, expected: readonly T[]): value is T[] {
  if (!Array.isArray(value) || value.length !== expected.length) return false
  const values = new Set(value)
  return values.size === expected.length && expected.every((item) => values.has(item))
}
