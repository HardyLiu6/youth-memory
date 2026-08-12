import { onMounted, onUnmounted, ref, type Ref } from 'vue'
import type { CityCatalogItem, DistrictCatalogItem } from '@/types'
import type { LocatedAddress } from '@/platform/location'
import type { LocationEditCoordinator } from '@/modules/food-map/location-edit'
import {
  confirmLocatedPosition,
  resolveLocatedCityCode,
  type FoodMapProfileDraft,
} from './profile-runtime'
import {
  applyLocatedPositionForSelection,
  requestCurrentLocationForSelection,
} from '@/modules/food-map/location-edit'
import type { createFoodMapProfileController } from './profile-controller'

type FoodMapProfileController = ReturnType<typeof createFoodMapProfileController>

interface FoodMapProfilePageActionsDependencies {
  controller: FoodMapProfileController
  form: FoodMapProfileDraft
  consentChecked: Ref<boolean>
  canSave: Readonly<Ref<boolean>>
  cityCatalog: Readonly<Ref<CityCatalogItem[]>>
  districtCatalog: Readonly<Ref<DistrictCatalogItem[]>>
  districtLoaded: Readonly<Ref<boolean>>
  activeDistrictCityCode: Readonly<Ref<string | null>>
  locationCoordinator: LocationEditCoordinator
  initializePageAccess: (loader: () => void | Promise<void>) => Promise<boolean>
  locateCurrentAddress: () => Promise<LocatedAddress>
  formatLocationError: (error: unknown) => string
  showToast: (options: { title: string; icon: 'none' | 'success' }) => void
  showModal: (options: {
    title: string
    content: string
    confirmText: string
    success: (result: { confirm: boolean }) => void | Promise<void>
  }) => void
}

type SelectableControlKind = 'radio' | 'checkbox' | 'toggle'

/** 统一生产页选择控件的辅助技术状态。 */
export function getSelectableControlA11yState(
  kind: SelectableControlKind,
  selected: boolean,
  label: string,
): Record<string, string> {
  if (kind === 'toggle') {
    return { 'aria-pressed': String(selected), 'aria-label': label }
  }
  return {
    role: kind,
    'aria-checked': String(selected),
    'aria-label': label,
  }
}

/** 承载蹭饭资料页真实生命周期与用户操作接线，业务校验仍由 controller/runtime 裁决。 */
export function useFoodMapProfilePageActions(
  dependencies: FoodMapProfilePageActionsDependencies,
) {
  const locating = ref(false)
  let activityGeneration = 0
  let disposed = false

  function isActive(generation: number): boolean {
    return !disposed && generation === activityGeneration
  }

  async function loadProfileDependencies() {
    const generation = activityGeneration
    if (!isActive(generation)) return
    const loaded = await dependencies.controller.load(dependencies.form)
    if (loaded && isActive(generation)) dependencies.consentChecked.value = false
  }

  onMounted(async () => {
    await dependencies.initializePageAccess(async () => {
      if (!disposed) await loadProfileDependencies()
    })
  })

  onUnmounted(() => {
    disposed = true
    activityGeneration++
    dependencies.locationCoordinator.dispose()
    dependencies.controller.dispose()
  })

  async function locateOnce() {
    const generation = activityGeneration
    if (!isActive(generation)) return
    const locationToken = dependencies.locationCoordinator.start()
    const expectedSelection = {
      cityCode: dependencies.form.cityCode,
      districtCode: dependencies.form.districtCode,
    }
    locating.value = true
    try {
      const locationRequest = await requestCurrentLocationForSelection(
        dependencies.form,
        dependencies.districtCatalog.value,
        dependencies.locateCurrentAddress,
        {
          loaded: dependencies.districtLoaded.value,
          activeCityCode: dependencies.activeDistrictCityCode.value,
        },
      )
      if (!locationRequest.ok) {
        dependencies.showToast({ title: locationRequest.error, icon: 'none' })
        return
      }
      const located = locationRequest.value
      if (!isActive(generation) || !dependencies.locationCoordinator.isCurrent(locationToken)) return
      const controlledCityCode = resolveLocatedCityCode(
        located.address,
        dependencies.cityCatalog.value,
      )
      const controlledDistrict = dependencies.districtCatalog.value.find(district => (
        district.cityCode === controlledCityCode
        && district.districtCode === located.address?.districtCode
      ))
      const accepted = applyLocatedPositionForSelection(dependencies.form, {
        longitude: located.longitude,
        latitude: located.latitude,
        cityCode: controlledCityCode,
        districtCode: controlledDistrict?.districtCode || '',
      }, expectedSelection)
      if (!accepted) {
        dependencies.showToast({
          title: '定位结果与所选城市或区县不一致，请重新选择',
          icon: 'none',
        })
      } else {
        dependencies.consentChecked.value = false
      }
    } catch (error) {
      if (isActive(generation) && dependencies.locationCoordinator.isCurrent(locationToken)) {
        dependencies.showToast({ title: dependencies.formatLocationError(error), icon: 'none' })
      }
    } finally {
      if (isActive(generation)
        && dependencies.locationCoordinator.isGenerationCurrent(locationToken)) {
        locating.value = false
      }
    }
  }

  function invalidateLocationEdit() {
    dependencies.locationCoordinator.invalidate()
    locating.value = false
  }

  function confirmLocation() {
    invalidateLocationEdit()
    dependencies.consentChecked.value = false
    if (!confirmLocatedPosition(dependencies.form)) {
      dependencies.showToast({ title: '位置数据无效，请重新选择', icon: 'none' })
    }
  }

  async function onSave() {
    const generation = activityGeneration
    if (!isActive(generation)) return
    if (!dependencies.canSave.value) return
    const result = await dependencies.controller.save(
      dependencies.form,
      dependencies.consentChecked.value,
    )
    if (!isActive(generation)) return
    if (!result.ok) {
      if (result.stale) return
      dependencies.showToast({ title: result.error, icon: 'none' })
      return
    }
    if (result.dirty) {
      dependencies.showToast({ title: '已保存，当前修改尚未提交', icon: 'none' })
    } else {
      dependencies.consentChecked.value = false
      dependencies.showToast({ title: '保存成功', icon: 'success' })
    }
  }

  function onExit() {
    const generation = activityGeneration
    if (!isActive(generation)) return
    dependencies.showModal({
      title: '退出蹭饭地图',
      content: '退出后你将不再出现在城市聚合和成员列表中。资料会保留，可随时重新开启。',
      confirmText: '确认退出',
      success: async (result) => {
        if (!result.confirm || !isActive(generation)) return
        dependencies.form.visible = false
        await onSave()
      },
    })
  }

  return {
    locating,
    loadProfileDependencies,
    locateOnce,
    invalidateLocationEdit,
    confirmLocation,
    onSave,
    onExit,
  }
}
