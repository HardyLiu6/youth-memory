import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { MyProfile } from '@/types'
import { useDirectoryVisibility } from './directory-visibility'

const fixture = (visible = true): MyProfile => ({
  nickname: null, realName: '林小满', className: null, major: null, graduationYear: null,
  currentCityCode: null, currentStatus: null, bio: null, avatarAssetId: null,
  directoryVisible: visible, showRealName: false, showAvatar: true, contacts: [],
  cardStyle: {
    background: 'GRAIN', backgroundAssetId: null, accent: 'DEFAULT', avatarShape: 'CIRCLE',
    showAvatar: true, showRealNameBadge: true, showBio: true, showCity: true,
    showGraduationYear: true, showClassName: true, showCurrentStatus: true,
  },
})

describe('directory visibility setting', () => {
  it('loads server truth and sends an exact complete profile PUT', async () => {
    const profile = ref<MyProfile | null>(null)
    const loadProfile = vi.fn(async () => { profile.value = fixture(true) })
    const updateProfile = vi.fn(async (payload) => { profile.value = { ...fixture(), ...payload }; return true })
    const state = useDirectoryVisibility({ profile, loading: ref(false), saving: ref(false), loadProfile, updateProfile })

    await state.load()
    expect(state.value.value).toBe(true)
    expect(await state.toggle()).toBe(true)
    expect(updateProfile).toHaveBeenCalledWith({
      nickname: null, realName: '林小满', className: null, major: null,
      graduationYear: null, currentCityCode: null, currentStatus: null, bio: null,
      directoryVisible: false, showRealName: false, showAvatar: true,
    })
    expect(state.value.value).toBe(false)
  })

  it('rolls back to server truth and exposes a stable error on failure', async () => {
    const profile = ref<MyProfile | null>(fixture(true))
    const state = useDirectoryVisibility({
      profile, loading: ref(false), saving: ref(false), loadProfile: vi.fn(), updateProfile: vi.fn().mockResolvedValue(false),
    })

    expect(await state.toggle()).toBe(false)
    expect(state.value.value).toBe(true)
    expect(state.error.value).toBe('同学录展示设置保存失败，请重试')
  })
})
