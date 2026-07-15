import { onMounted, ref, type Ref } from 'vue'
import type { CityCatalogItem } from '@/types'
import type { LocatedAddress } from '@/platform/location'
import {
  applyLocatedPosition,
  confirmLocatedPosition,
  locationTextForPrecision,
  resolveLocatedCityCode,
  type FoodMapProfileDraft,
} from './profile-runtime'
import type { createFoodMapProfileController } from './profile-controller'

type FoodMapProfileController = ReturnType<typeof createFoodMapProfileController>

interface FoodMapProfilePageActionsDependencies {
  controller: FoodMapProfileController
  form: FoodMapProfileDraft
  consentChecked: Ref<boolean>
  canSave: Readonly<Ref<boolean>>
  cityCatalog: Readonly<Ref<CityCatalogItem[]>>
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

/** 承载蹭饭资料页真实生命周期与用户操作接线，业务校验仍由 controller/runtime 裁决。 */
export function useFoodMapProfilePageActions(
  dependencies: FoodMapProfilePageActionsDependencies,
) {
  const locating = ref(false)

  async function loadProfileDependencies() {
    const loaded = await dependencies.controller.load(dependencies.form)
    if (loaded) dependencies.consentChecked.value = false
  }

  onMounted(async () => {
    await dependencies.initializePageAccess(loadProfileDependencies)
  })

  async function locateOnce() {
    if (!dependencies.form.cityCode) {
      dependencies.showToast({ title: '请先选择所在城市', icon: 'none' })
      return
    }
    locating.value = true
    try {
      const located = await dependencies.locateCurrentAddress()
      const controlledCityCode = resolveLocatedCityCode(
        located.address,
        dependencies.cityCatalog.value,
      )
      const accepted = applyLocatedPosition(dependencies.form, {
        longitude: located.longitude,
        latitude: located.latitude,
        formattedAddress: locationTextForPrecision(
          dependencies.form.locationPrecision as 'DISTRICT' | 'PRECISE',
          located,
        ),
        cityCode: controlledCityCode,
      })
      if (!accepted) {
        dependencies.showToast({
          title: '定位结果与所选城市不一致，请重新选择',
          icon: 'none',
        })
      }
    } catch (error) {
      dependencies.showToast({ title: dependencies.formatLocationError(error), icon: 'none' })
    } finally {
      locating.value = false
    }
  }

  function confirmLocation() {
    if (!confirmLocatedPosition(dependencies.form)) {
      dependencies.showToast({ title: '位置数据无效，请重新选择', icon: 'none' })
    }
  }

  async function onSave() {
    if (!dependencies.canSave.value) return
    const result = await dependencies.controller.save(
      dependencies.form,
      dependencies.consentChecked.value,
    )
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
    dependencies.showModal({
      title: '退出蹭饭地图',
      content: '退出后你将不再出现在城市聚合和成员列表中。资料会保留，可随时重新开启。',
      confirmText: '确认退出',
      success: async (result) => {
        if (!result.confirm) return
        dependencies.form.visible = false
        await onSave()
      },
    })
  }

  return {
    locating,
    loadProfileDependencies,
    locateOnce,
    confirmLocation,
    onSave,
    onExit,
  }
}
