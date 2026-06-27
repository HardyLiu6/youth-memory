import { ref } from 'vue'
import { userApi } from '@/api'
import { ApiError } from '@/api'
import type { MyProfile, UpdateMyProfilePayload } from '@/types'
import { useAuthStore } from '@/stores/auth'

/**
 * 个人资料模块：资料编辑、联系方式管理、展示设置
 */
export function useProfile() {
  const authStore = useAuthStore()
  const profile = ref<MyProfile | null>(null)
  const loading = ref(false)
  const error = ref('')
  const saving = ref(false)

  async function loadProfile() {
    loading.value = true
    error.value = ''
    try {
      profile.value = await userApi.getMyProfile()
    } catch (err) {
      if (err instanceof ApiError) {
        error.value = err.message
      } else {
        error.value = '加载资料失败'
      }
    } finally {
      loading.value = false
    }
  }

  async function updateProfile(payload: UpdateMyProfilePayload): Promise<boolean> {
    saving.value = true
    error.value = ''
    try {
      profile.value = await userApi.updateMyProfile(payload)
      return true
    } catch (err) {
      if (err instanceof ApiError) {
        error.value = err.message
      } else {
        error.value = '保存失败'
      }
      return false
    } finally {
      saving.value = false
    }
  }

  function logout() {
    authStore.logout()
    uni.reLaunch({ url: '/pages/index/index' })
  }

  return {
    profile,
    loading,
    error,
    saving,
    loadProfile,
    updateProfile,
    logout,
  }
}
