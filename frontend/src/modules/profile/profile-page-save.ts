import { computed, ref } from 'vue'
import { buildFoodMapProfilePayload, type FoodMapProfileDraft } from '@/modules/food-map/profile-privacy'
import { hasValidFoodMapOptions } from '@/modules/food-map/options'
import type { ContactDraftInput } from './profile-contract'
import type { DirtySnapshot } from './dirty-state'
import type { SaveProfileAndContactsResult } from './use-profile'
import type { ProfileMutationLock } from './profile-mutation-lock'
import type {
  AvailabilityStatus,
  CardStyle,
  CityCatalogItem,
  DistrictCatalogItem,
  CurrentStatus,
  FoodTag,
  FoodMapOptions,
  LocationPrecision,
  MyProfile,
  MyFoodMapProfile,
  UpdateCardStylePayload,
  UpdateFoodMapProfilePayload,
  UpdateMyProfilePayload,
  UserContact,
} from '@/types'

export type ProfilePageFoodMapSavePreparation =
  | { ok: true, action: 'skip' }
  | { ok: true, action: 'hide' }
  | { ok: true, action: 'update', payload: UpdateFoodMapProfilePayload }
  | { ok: false, error: string }

function isUnchangedFoodMapProfile(
  draft: FoodMapProfileDraft,
  baseline: MyFoodMapProfile,
  privacyPolicyVersion: string,
): boolean {
  if (draft.locationPrecision === 'CITY') return false
  const sameLocation = draft.locationLat === baseline.locationLat
    && draft.locationLng === baseline.locationLng
    && draft.districtCode === baseline.districtCode
    && draft.markerLabel.trim() === ''
  return draft.cityCode === baseline.cityCode
    && draft.locationPrecision === baseline.locationPrecision
    && sameLocation
    && draft.availabilityStatus === baseline.availabilityStatus
    && draft.foodTags.length === baseline.foodTags.length
    && draft.foodTags.every((tag, index) => tag === baseline.foodTags[index])
    && draft.message.trim() === (baseline.message ?? '').trim()
    && draft.visible === baseline.visible
    && baseline.privacyPolicyVersion === privacyPolicyVersion
}

/** 个人中心地图保存适配入口；payload 与 consent 由两个页面共享的 helper 裁决。 */
export function prepareProfilePageFoodMapSave(
  draft: FoodMapProfileDraft,
  baseline: MyFoodMapProfile | null,
  options: FoodMapOptions,
  cities: CityCatalogItem[],
  districts: DistrictCatalogItem[],
  consentChecked: boolean,
): ProfilePageFoodMapSavePreparation {
  if (baseline?.visible === true && draft.visible === false) return { ok: true, action: 'hide' }
  if (baseline && isUnchangedFoodMapProfile(draft, baseline, options.privacyPolicyVersion)) {
    return { ok: true, action: 'skip' }
  }
  const built = buildFoodMapProfilePayload(
    draft, baseline, options, cities, districts, consentChecked,
  )
  if (!built.ok) return built
  return { ok: true, action: 'update', payload: built.payload }
}

export interface ProfileFoodMapVisibilityState {
  publiclyVisible: boolean
  visibleAfterSave: boolean
  pending: 'OPEN' | 'CLOSE' | 'NONE'
  label: string
  description: string
}

export const PROFILE_FOOD_MAP_HIDE_PARTIAL_MESSAGE = '展示已关闭，其他地图修改尚未保存'

export interface ProfileFoodMapAddressPatch {
  province: string
  provinceCode: string
  city: string
  cityCode: string
  cityAdcode: string
  district: string
  districtCode: string
}

/** 将服务端城市值转换为表单地址；缺失城市必须保持为空，不回退到演示默认值。 */
export function buildProfileFoodMapAddressPatch(
  cityCode: string | null,
  resolveAddress: (cityCode: string) => ProfileFoodMapAddressPatch,
): ProfileFoodMapAddressPatch {
  if (!cityCode) {
    return {
      province: '',
      provinceCode: '',
      city: '',
      cityCode: '',
      cityAdcode: '',
      district: '',
      districtCode: '',
    }
  }
  return resolveAddress(cityCode)
}

/** 将服务端地图资料转换为表单字段，保留服务端的空值语义。 */
export function buildProfileFoodMapFormPatch(profile: MyFoodMapProfile): {
  cityCode: string | null
  districtCode: string | null
  locationPrecision: LocationPrecision
  markerLabel: string
  locationLat: string
  locationLng: string
  availabilityStatus: AvailabilityStatus
  foodTags: FoodTag[]
  message: string
  visible: boolean
} {
  return {
    cityCode: profile.cityCode,
    districtCode: profile.districtCode,
    locationPrecision: profile.locationPrecision,
    markerLabel: '',
    locationLat: profile.locationPrecision === 'CITY' || profile.locationLat === null
      ? ''
      : String(profile.locationLat),
    locationLng: profile.locationPrecision === 'CITY' || profile.locationLng === null
      ? ''
      : String(profile.locationLng),
    availabilityStatus: profile.availabilityStatus ?? 'OPEN_TO_MEET',
    foodTags: [...profile.foodTags],
    message: profile.message ?? '',
    visible: profile.visible,
  }
}

/** 保存成功后清除仅用于本次确认的地图表单字段，避免产生永久 dirty。 */
export function normalizeFoodMapTransientFields(snapshot: DirtySnapshot): DirtySnapshot {
  const normalized = { ...snapshot }
  if (Object.prototype.hasOwnProperty.call(normalized, 'food.consent')) {
    normalized['food.consent'] = 'false'
  }
  if (Object.prototype.hasOwnProperty.call(normalized, 'food.locationConfirmed')) {
    normalized['food.locationConfirmed'] = 'false'
  }
  return normalized
}

/** 提交非地图字段和关闭状态，同时让其他地图字段继续相对旧基线保持 dirty。 */
export function mergeDirtyBaselineAfterFoodMapHide(
  baseline: DirtySnapshot,
  current: DirtySnapshot,
): DirtySnapshot {
  const merged = { ...current }
  const foodKeys = new Set(
    [...Object.keys(baseline), ...Object.keys(current)]
      .filter(key => key.startsWith('food.') && key !== 'food.visible'),
  )
  for (const key of foodKeys) {
    if (Object.prototype.hasOwnProperty.call(baseline, key)) merged[key] = baseline[key]
    else delete merged[key]
  }
  return merged
}

/** 将重试成功后的服务端地图回填写入 baseline，同时保留其他模块原有 baseline。 */
export function mergeDirtyBaselineAfterFoodMapReload(
  baseline: DirtySnapshot,
  current: DirtySnapshot,
): DirtySnapshot {
  const merged = { ...baseline }
  const foodKeys = new Set(
    [...Object.keys(baseline), ...Object.keys(current)].filter(key => key.startsWith('food.')),
  )
  for (const key of foodKeys) {
    if (Object.prototype.hasOwnProperty.call(current, key)) merged[key] = current[key]
    else delete merged[key]
  }
  return merged
}

/** 个人资料单域重试只提交非地图基线，用户未保存的地图草稿仍相对旧地图基线保持 dirty。 */
export function mergeDirtyBaselineAfterProfileReload(
  baseline: DirtySnapshot,
  current: DirtySnapshot,
): DirtySnapshot {
  const merged = { ...current }
  const foodKeys = new Set(
    [...Object.keys(baseline), ...Object.keys(current)].filter(key => key.startsWith('food.')),
  )
  for (const key of foodKeys) {
    if (Object.prototype.hasOwnProperty.call(baseline, key)) merged[key] = baseline[key]
    else delete merged[key]
  }
  return merged
}

/** 私有背景由专用接口确认后，只推进背景字段基线，保留其他名片草稿的未保存状态。 */
export function mergeDirtyBaselineAfterCardBackgroundUpload(
  baseline: DirtySnapshot,
  current: DirtySnapshot,
): DirtySnapshot {
  const merged = { ...baseline }
  if (Object.prototype.hasOwnProperty.call(current, 'card.background')) {
    merged['card.background'] = current['card.background']
  } else {
    delete merged['card.background']
  }
  return merged
}

/** 区分用户展示意愿与管理员治理后的实际公开状态。 */
export function getProfileFoodMapVisibilityState(
  profile: MyFoodMapProfile | null,
  visibleIntent: boolean,
): ProfileFoodMapVisibilityState {
  if (profile?.moderationStatus === 'HIDDEN') {
    return {
      publiclyVisible: false,
      visibleAfterSave: false,
      pending: 'NONE',
      label: '治理隐藏',
      description: '管理员隐藏期间不会公开展示；此开关仅保留你的个人意愿',
    }
  }
  const publiclyVisible = profile?.visible === true
  if (publiclyVisible && !visibleIntent) {
    return {
      publiclyVisible: true,
      visibleAfterSave: false,
      pending: 'CLOSE',
      label: '待关闭',
      description: '当前仍在地图公开；保存后才会关闭展示',
    }
  }
  if (!publiclyVisible && visibleIntent) {
    return {
      publiclyVisible: false,
      visibleAfterSave: true,
      pending: 'OPEN',
      label: '待开启',
      description: '当前尚未公开；保存后才会加入地图展示',
    }
  }
  return publiclyVisible
    ? {
        publiclyVisible: true,
        visibleAfterSave: true,
        pending: 'NONE',
        label: '地图可见',
        description: '当前已按所选位置精度公开展示',
      }
    : {
        publiclyVisible: false,
        visibleAfterSave: false,
        pending: 'NONE',
        label: '未展示',
        description: '当前未在蹭饭地图公开',
      }
}

/** 个人中心资料表单中属于后端资料 PUT 的字段。 */
export interface ProfilePageForm {
  nickname: string | null
  realName: string
  className: string | null
  major: string | null
  graduationYear: number | null
  currentCityCode: string | null
  currentStatus: CurrentStatus | null
  bio: string | null
  directoryVisible: boolean
  showRealName: boolean
  showAvatar: boolean
}

export interface ProfilePageSaveOptions {
  profileForm: ProfilePageForm
  contactDrafts: ContactDraftInput[]
  contactsChanged: boolean
  saveProfileAndContacts: (
    profile: UpdateMyProfilePayload,
    contacts?: ContactDraftInput[],
  ) => Promise<SaveProfileAndContactsResult>
  foodMapPayload?: UpdateFoodMapProfilePayload
  hideFoodMap?: boolean
  hideHasOtherFoodMapEdits?: boolean
  saveFoodMapProfile: (payload: UpdateFoodMapProfilePayload) => Promise<boolean>
  hideFoodMapProfile?: () => Promise<boolean>
  /** 与资料/地图提交解耦的服务端名片样式快照。 */
  cardStylePayload?: UpdateCardStylePayload
  saveCardStyle?: (payload: UpdateCardStylePayload) => Promise<boolean>
  isSubmissionCurrent: () => boolean
  syncProfileFields: (profile: MyProfile) => void
  replaceContactsWithSavedMasks: (contacts: UserContact[]) => void
  resetBaseline: () => void
  resetBaselineAfterHide?: () => void
  showSuccess: (hasNewChanges: boolean) => void
  showPartialSuccess?: (message: string) => void
  showFailure: () => void
}

/** 执行个人中心的一次统一保存。 */
export async function executeProfilePageSave(
  options: ProfilePageSaveOptions,
): Promise<boolean> {
  const profilePayload: UpdateMyProfilePayload = {
    nickname: options.profileForm.nickname,
    realName: options.profileForm.realName,
    className: options.profileForm.className,
    major: options.profileForm.major,
    graduationYear: options.profileForm.graduationYear,
    currentCityCode: options.profileForm.currentCityCode,
    currentStatus: options.profileForm.currentStatus,
    bio: options.profileForm.bio,
    directoryVisible: options.profileForm.directoryVisible,
    showRealName: options.profileForm.showRealName,
    showAvatar: options.profileForm.showAvatar,
  }
  const contactDrafts = options.contactsChanged
    ? options.contactDrafts.map((contact) => ({ ...contact }))
    : undefined
  const foodMapPayload = options.foodMapPayload
    ? { ...options.foodMapPayload, foodTags: [...options.foodMapPayload.foodTags] }
    : undefined
  const profileResult = await options.saveProfileAndContacts(profilePayload, contactDrafts)
  if (!profileResult.ok) {
    if (
      options.isSubmissionCurrent()
      && profileResult.profilePersisted
      && profileResult.profile
    ) {
      options.syncProfileFields(profileResult.profile)
    }
    options.showFailure()
    return false
  }

  const foodMapSaved = options.hideFoodMap
    ? await options.hideFoodMapProfile?.() ?? false
    : foodMapPayload
      ? await options.saveFoodMapProfile(foodMapPayload)
      : true
  const cardStyleSaved = foodMapSaved && (!options.cardStylePayload
    || (options.saveCardStyle ? await options.saveCardStyle(options.cardStylePayload) : false))
  if (foodMapSaved && cardStyleSaved) {
    const hasNewChanges = !options.isSubmissionCurrent()
    const hasOtherMapEditsAfterHide = Boolean(
      options.hideFoodMap && options.hideHasOtherFoodMapEdits,
    )
    if (!hasNewChanges) {
      if (options.contactsChanged) {
        options.replaceContactsWithSavedMasks(profileResult.profile.contacts)
      }
      if (hasOtherMapEditsAfterHide) options.resetBaselineAfterHide?.()
      else options.resetBaseline()
    }
    if (hasOtherMapEditsAfterHide) {
      options.showPartialSuccess?.(PROFILE_FOOD_MAP_HIDE_PARTIAL_MESSAGE)
    } else {
      options.showSuccess(hasNewChanges)
    }
    return true
  }

  options.showFailure()
  return false
}

export interface ProfilePageSaveController {
  saving: ReturnType<typeof ref<boolean>>
  save: () => Promise<boolean>
}

export interface ProfileFoodMapDependenciesControllerOptions {
  loadOptions: () => Promise<void>
  loadCities: () => Promise<void>
  loadProfile: () => Promise<void>
  loadDistricts?: (cityCode: string) => Promise<void>
  getOptions: () => FoodMapOptions | null
  getCities: () => CityCatalogItem[]
  getProfile: () => MyFoodMapProfile | null
  getDistricts?: () => DistrictCatalogItem[]
  getError: () => string
  applyProfile: (profile: MyFoodMapProfile) => void
  commitFoodMapBaseline: () => void
}

export interface ProfilePageLoadControllerOptions {
  loadFoodMapDependencies: () => Promise<boolean>
  loadProfile: () => Promise<void>
  getProfile: () => MyProfile | null
  applyProfile: (profile: MyProfile) => void
  replaceContacts: (contacts: UserContact[]) => void
  /** 将 GET /users/me 返回的服务端权威名片样式回填到编辑草稿。 */
  applyCardStyle: (style: CardStyle) => void
  resetDirtyBaseline: () => void
  resetProfileDirtyBaseline?: () => void
}

/** 将个人中心全部初始回填纳入同一页面生命周期，卸载后迟到结果不得继续写草稿。 */
export function createProfilePageLoadController(options: ProfilePageLoadControllerOptions) {
  const loading = ref(false)
  const profileReady = ref(false)
  const mapReady = ref(false)
  const error = ref('')
  // 地图依赖由独立控制器门禁；这里仅表达个人资料是否已可信回填。
  const canSave = computed(() => profileReady.value && !loading.value)
  let generation = 0
  let disposed = false

  function isCurrent(loadGeneration: number): boolean {
    return !disposed && generation === loadGeneration
  }

  function applyLoadedProfile(loadGeneration: number, resetBaseline: () => void): boolean {
    const profile = options.getProfile()
    if (!profile) return false
    options.applyProfile(profile)
    if (!isCurrent(loadGeneration)) return false
    options.replaceContacts(profile.contacts ?? [])
    if (!isCurrent(loadGeneration)) return false
    options.applyCardStyle(profile.cardStyle)
    if (!isCurrent(loadGeneration)) return false
    resetBaseline()
    if (!isCurrent(loadGeneration)) return false
    profileReady.value = true
    return true
  }

  async function load(): Promise<boolean> {
    const loadGeneration = ++generation
    loading.value = true
    profileReady.value = false
    mapReady.value = false
    error.value = ''
    try {
      const [profileLoad, foodMapLoad] = await Promise.allSettled([
        options.loadProfile(),
        options.loadFoodMapDependencies(),
      ])
      if (!isCurrent(loadGeneration)) return false
      mapReady.value = foodMapLoad.status === 'fulfilled' && foodMapLoad.value === true
      if (profileLoad.status === 'rejected') {
        error.value = '个人资料加载失败，请重试'
        return false
      }

      if (!applyLoadedProfile(loadGeneration, options.resetDirtyBaseline)) {
        error.value = '个人资料加载失败，请重试'
        return false
      }
      return mapReady.value
    } catch {
      if (isCurrent(loadGeneration)) {
        profileReady.value = false
        error.value = '个人资料加载失败，请重试'
      }
      return false
    } finally {
      if (isCurrent(loadGeneration)) loading.value = false
    }
  }

  async function retry(): Promise<boolean> {
    const loadGeneration = ++generation
    loading.value = true
    profileReady.value = false
    error.value = ''
    try {
      await options.loadProfile()
      if (!isCurrent(loadGeneration)) return false
      const resetBaseline = options.resetProfileDirtyBaseline ?? options.resetDirtyBaseline
      if (!applyLoadedProfile(loadGeneration, resetBaseline)) {
        error.value = '个人资料加载失败，请重试'
        return false
      }
      return true
    } catch {
      if (isCurrent(loadGeneration)) {
        profileReady.value = false
        error.value = '个人资料加载失败，请重试'
      }
      return false
    } finally {
      if (isCurrent(loadGeneration)) loading.value = false
    }
  }

  function dispose() {
    disposed = true
    generation += 1
    loading.value = false
    profileReady.value = false
    mapReady.value = false
    error.value = ''
  }

  return {
    loading,
    profileReady,
    mapReady,
    error,
    canSave,
    load,
    retry,
    dispose,
  }
}

/** 只编排个人中心的地图三依赖，不接触个人资料和联系方式草稿。 */
export function createProfileFoodMapDependenciesController(
  options: ProfileFoodMapDependenciesControllerOptions,
) {
  const loading = ref(false)
  const ready = ref(false)
  const error = ref('')
  const canSave = computed(() => ready.value && !loading.value)
  let inFlight: Promise<boolean> | null = null
  let generation = 0
  let disposed = false

  function isCurrent(loadGeneration: number): boolean {
    return !disposed && loadGeneration === generation
  }

  function load(): Promise<boolean> {
    if (inFlight) return inFlight
    const loadGeneration = ++generation
    loading.value = true
    ready.value = false
    error.value = ''
    const operation = (async () => {
      try {
        await Promise.all([options.loadOptions(), options.loadCities(), options.loadProfile()])
        if (!isCurrent(loadGeneration)) return false
        const loadedOptions = options.getOptions()
        const cities = options.getCities()
        const profile = options.getProfile()
        if (!hasValidFoodMapOptions(loadedOptions) || cities.length === 0 || !profile) {
          error.value = options.getError() || '暂时无法加载蹭饭资料，请稍后重试'
          return false
        }
        if (profile.cityCode && options.loadDistricts) {
          await options.loadDistricts(profile.cityCode)
          if (!isCurrent(loadGeneration)) return false
          const districts = options.getDistricts?.() || []
          if (profile.locationPrecision !== 'CITY'
            && !districts.some(district => district.cityCode === profile.cityCode
              && district.districtCode === profile.districtCode)) {
            error.value = options.getError() || '暂时无法加载区县目录，请稍后重试'
            return false
          }
        }
        options.applyProfile(profile)
        options.commitFoodMapBaseline()
        ready.value = true
        return true
      } catch {
        if (!isCurrent(loadGeneration)) return false
        error.value = options.getError() || '暂时无法加载蹭饭资料，请稍后重试'
        return false
      } finally {
        if (isCurrent(loadGeneration)) loading.value = false
      }
    })().finally(() => {
      if (inFlight === operation) inFlight = null
    })
    inFlight = operation
    return operation
  }

  function dispose() {
    disposed = true
    generation += 1
    loading.value = false
    ready.value = false
    error.value = ''
  }

  return { loading, ready, error, canSave, load, retry: load, dispose }
}

/** 为整条资料保存流程提供单一的并发锁和保存状态。 */
export function createProfilePageSaveController(
  execute: () => Promise<boolean>,
  mutationLock?: ProfileMutationLock,
): ProfilePageSaveController {
  const saving = ref(false)
  let inFlight: Promise<boolean> | null = null

  function save(): Promise<boolean> {
    if (inFlight) return inFlight
    const release = mutationLock?.tryAcquire()
    if (mutationLock && !release) return Promise.resolve(false)

    saving.value = true
    let execution: Promise<boolean>
    try {
      execution = Promise.resolve(execute())
    } catch (error) {
      execution = Promise.reject(error)
    }
    const operation = execution
      .finally(() => {
        if (inFlight === operation) {
          inFlight = null
          saving.value = false
        }
        release?.()
      })
    inFlight = operation
    return operation
  }

  return { saving, save }
}
