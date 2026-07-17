import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const pageSource = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')

describe('profile center design implementation', () => {
  it('rebuilds the real profile center around the double-column editor design', () => {
    expect(pageSource).toContain('class="profile-center-shell"')
    expect(pageSource).toContain('class="sidebar"')
    expect(pageSource).toContain(':data-nav="item.key"')
    expect(pageSource).toContain("key: 'card' as PaneKey")
    expect(pageSource).toContain("key: 'foodmap' as PaneKey")
    expect(pageSource).toContain('个人名片')
    expect(pageSource).toContain('蹭饭资料')
    expect(pageSource).toContain('联系方式')
    expect(pageSource).toContain('系统设置')
  })

  it('links the reserved system settings item to the standalone settings page', () => {
    expect(pageSource).toContain("from '@/utils/navigation'")
    expect(pageSource).toContain('navigateToSettings')
    expect(pageSource).toContain('@tap="openSettings"')
    expect(pageSource).toContain('function openSettings()')
    expect(pageSource).not.toContain('nav-item disabled')
    expect(pageSource).not.toContain('即将独立设计')
  })

  it('offers a topbar dashboard shortcut to avoid profile/settings loops', () => {
    expect(pageSource).toContain('navigateToDashboard')
    expect(pageSource).toContain('@tap="goDashboard"')
    expect(pageSource).toContain('<text>回主页</text>')
    expect(pageSource).toContain('function goDashboard()')
    expect(pageSource).toContain('navigateToDashboard()')
  })

  it('uses the personal homepage design as the public preview surface', () => {
    expect(pageSource).toContain('class="preview-overlay show"')
    expect(pageSource).toContain('这是同学看到的公开主页')
    expect(pageSource).toContain('class="profile-stage preview-stage"')
    expect(pageSource).toContain('class="public-hero"')
    expect(pageSource).toContain('class="public-tabs"')
  })

  it('uses shared navigation, scroll, and address components for profile editing', () => {
    expect(pageSource).toContain("import YmScrollPanel from '@/components/ym-scroll-panel/ym-scroll-panel.vue'")
    expect(pageSource).toContain("import YmAddressCascade from '@/components/ym-address-cascade/ym-address-cascade.vue'")
    expect(pageSource).toContain('<YmScrollPanel class="pane-scroll">')
    expect(pageSource).toContain('<YmAddressCascade :model-value="addressValue" @update:model-value="onAddressChange" />')
    expect(pageSource).toContain('locateCurrentAddress')
    expect(pageSource).toContain('@tap="useCurrentLocation"')
    expect(pageSource).toContain('使用当前位置')
    expect(pageSource).toContain('location-assist-note')
    expect(pageSource).toContain('navigateBackOrReturnToProfileEntry')
    expect(pageSource).toContain('consumeProfileEntryTab')
    expect(pageSource).not.toContain('cascade-select')
    expect(pageSource).not.toContain('onProvincePick')
    expect(pageSource).not.toContain('onCityPick')
  })

  it('keeps engineering and fallback wording out of the user-facing center page', () => {
    expect(pageSource).not.toContain('后端接通')
    expect(pageSource).not.toContain('演示模式')
    expect(pageSource).not.toContain('mock')
    expect(pageSource).not.toContain('debug')
  })

  it('limits food map profile tags to five in copy and behavior', () => {
    expect(pageSource).toContain('const MAX_FOOD_TAGS = 5')
    expect(pageSource).toContain('标签（最多选 5 个）')
    expect(pageSource).toContain('foodForm.tags.length < MAX_FOOD_TAGS')
    expect(pageSource).toContain('最多选择 5 个标签')
    expect(pageSource).not.toContain('最多选 8 个')
    expect(pageSource).not.toContain('最多选择 8 个标签')
  })

  it('uses recognizable contact method icons instead of misleading custom marks', () => {
    expect(pageSource).toContain('data-icon="wechat-bubbles"')
    expect(pageSource).toContain('data-icon="qq-brand-logo"')
    expect(pageSource).toContain('data-icon="phone-handset"')
    expect(pageSource).toContain('data-icon="email-envelope"')
    expect(pageSource).toContain('data-icon="weibo-brand-logo"')
    expect(pageSource).toContain('data-icon="redbook-brand-logo"')
    expect(pageSource).toContain('data-icon="douyin-note"')
    expect(pageSource).toContain('data-icon="other-more"')

    expect(pageSource).not.toContain('M8 11c-2.2 0-4-1.8-4-4s1.8-4 4-4')
    expect(pageSource).not.toContain('M12 3c-2.8 0-5 2.2-5 5.5V12')
    expect(pageSource).not.toContain('M8.6 13.5l6.8 4M15.4 6.5l-6.8 4')
    expect(pageSource).not.toContain('data-icon="qq-wordmark"')
    expect(pageSource).not.toContain('data-icon="weibo-wordmark"')
    expect(pageSource).not.toContain('data-icon="redbook-book"')
  })

  it('loads every backend contact type into the matching profile editor kind', () => {
    expect(pageSource).toContain("from '@/modules/profile/profile-contract'")
    expect(pageSource).toContain('createSavedContactDraft(contact)')
    expect(pageSource).toContain('getContactTypeLabel(contact.type)')
  })

  it('starts with neutral profile and contact values and preserves server nulls as empty fields', () => {
    expect(pageSource).toContain("nickname: ''")
    expect(pageSource).toContain("realName: ''")
    expect(pageSource).toContain('graduationYear: null')
    expect(pageSource).toContain('currentCityCode: null')
    expect(pageSource).toContain('currentStatus: null')
    expect(pageSource).toContain('const contacts = reactive<ContactDraft[]>([])')
    expect(pageSource).toContain("form.nickname = profile.nickname ?? ''")
    expect(pageSource).toContain('form.graduationYear = profile.graduationYear')
    expect(pageSource).toContain("const graduationYearInput = computed(() => form.graduationYear?.toString() ?? '')")
    expect(pageSource).toContain(':value="graduationYearInput"')
    expect(pageSource).not.toContain('String(form.graduationYear)')
    expect(pageSource).not.toContain('林同学')
    expect(pageSource).not.toContain('lin_real_2026')
    expect(pageSource).not.toContain('lin@example.com')
  })

  it('never treats server contact masks as editable plaintext', () => {
    expect(pageSource).toContain('{{ contact.maskedValue }}')
    expect(pageSource).toContain("contact.value ? '已重新填写' : '已保存'")
    expect(pageSource).toContain('修改或调整公开状态时，请重新填写所有要保留的联系方式')
    expect(pageSource).not.toContain("createContact(type, contact.maskedValue || ''")
  })

  it('removes unverifiable archive numbers and view counts', () => {
    expect(pageSource).not.toContain('档案编号')
    expect(pageSource).not.toContain('已被查看')
    expect(pageSource).not.toContain('archiveNo')
    expect(pageSource).not.toContain('viewCount')
  })

  it('wires the real save action through the tested profile-page coordinator', () => {
    expect(pageSource).toContain('createProfilePageSaveController')
    expect(pageSource).toContain('return executeProfilePageSave({')
    expect(pageSource).toContain('const saveController = createProfilePageSaveController(executeSaveAll)')
    expect(pageSource).toContain(':disabled="saveController.saving.value"')
    expect(pageSource).toContain(':aria-disabled="saveController.saving.value"')
    expect(pageSource).toContain(':aria-busy="saveController.saving.value"')
    expect(pageSource).toContain(':class="{ loading: saveController.saving.value }"')
    expect(pageSource).toContain('@tap.stop="saveAll"')
    expect(pageSource).toContain('const submissionSnapshot = {')
    expect(pageSource).toContain('dirty: { ...currentDirtySnapshot.value }')
    expect(pageSource).toContain('foodMapPayload: {')
    expect(pageSource).toContain('foodTags: [...foodForm.tags]')
    expect(pageSource).toContain('foodMapPayload: submissionSnapshot.foodMapPayload')
    expect(pageSource).toContain('isSubmissionCurrent: () => countDirtyFields(')
    expect(pageSource).toContain("'本次内容已保存，新的修改尚未保存'")
  })

  it('uploads one compressed avatar without treating its temporary path as unsaved profile data', () => {
    expect(pageSource).toContain('chooseAndReplaceAvatar')
    expect(pageSource).toContain('replaceAvatar: (filePath) => profileMod.replaceAvatar(filePath)')
    expect(pageSource).toContain('const avatarUrl = profileMod.avatarUrl')
    expect(pageSource).not.toContain('form.avatarUrl = res.tempFilePaths')
    expect(pageSource).not.toContain("'form.avatarUrl': form.avatarUrl")
    expect(pageSource).toContain('onShow(() =>')
    expect(pageSource).toContain('profileMod.resolveAvatar(profileMod.profile.value.avatarAssetId)')
  })

  it('binds a distinct server avatar visibility switch to dirty state, save payload, and reload', () => {
    expect(pageSource).toContain('对同学展示头像')
    expect(pageSource).toContain('function toggleAvatarVisibility()')
    expect(pageSource).toContain('form.showAvatar = !form.showAvatar')
    expect(pageSource).toContain('@click="toggleAvatarVisibility"')
    expect(pageSource).toContain("'form.showAvatar': form.showAvatar")
    expect(pageSource).toContain('profileForm: { ...form }')
    expect(pageSource).toContain('form.showAvatar = profile.showAvatar')
    expect(pageSource).toContain('只有你主动开启后，其他已验证同学才可查看；关闭后立即隐藏')
    expect(pageSource.match(/只有你主动开启后，其他已验证同学才可查看；关闭后立即隐藏/g)).toHaveLength(1)
    expect(pageSource).toContain(':class="{ on: form.showAvatar }"')
    expect(pageSource).toContain(':aria-checked="form.showAvatar"')
    expect(pageSource).not.toContain('showCard.avatar = form.showAvatar')
  })

  it('uses a semantic keyboard-operable upload or replace avatar button', () => {
    expect(pageSource).toContain('<button')
    expect(pageSource).toContain('class="bc-act-btn avatar-upload-button"')
    expect(pageSource).toContain('aria-label="上传或替换头像"')
    expect(pageSource.match(/type="button"/g)).toHaveLength(2)
    expect(pageSource).toContain('@click="chooseAvatar"')
    expect(pageSource).toContain('.avatar-upload-button:focus-visible')
    expect(pageSource).toContain('width: 44px; height: 44px;')
    expect(pageSource).toContain('.avatar-visibility-switch { width: 44px; height: 44px;')
  })
})
