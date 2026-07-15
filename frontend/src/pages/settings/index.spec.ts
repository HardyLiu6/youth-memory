import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const source = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')

describe('P0 system settings page', () => {
  it('gates the complete settings root behind a continuously verified ACTIVE session', () => {
    expect(source).toMatch(/<template>\s*<view\s+v-if="accessState === 'active'"/)
    expect(source).toContain('useActivePageAccess(authStore')
    expect(source).toContain('initializePageAccess(loadSettings)')
    expect(source).toContain('<YmPageAccessState')
    expect(source).toContain(':state="accessState"')
    expect(source).toContain('@retry="retryPageAccess"')
  })

  it('loads real profile state and saves directory visibility with a complete payload', () => {
    expect(source).toContain('useDirectoryVisibility(profileMod)')
    expect(source).toContain('await directorySetting.load()')
    expect(source).toContain('await directorySetting.toggle()')
    expect(source).toContain('disabled: profileMod.saving.value')
  })

  it('has loading, retry, safe empty and stable error states', () => {
    expect(source).toContain('加载设置失败')
    expect(source).toContain('@tap="loadSettings"')
    expect(source).toContain('v-if="profileMod.loading.value"')
    expect(source).toContain('v-else-if="!profileMod.profile.value"')
  })

  it('uses real or neutral display name and only supported P0 controls', () => {
    expect(source).toContain('profileMod.profile.value?.nickname')
    expect(source).toContain("|| '同学'")
    expect(source).not.toContain('林同学')
    expect(source).toContain('getSettingsAccountStatus(authStore.account?.accountStatus)')
    expect(source).toContain('{{ accountStatus.label }}')
    expect(source).toContain('{{ accountStatus.detail }}')
    expect(source).not.toMatch(/SETTINGS_DEVICES|SETTINGS_AUDIT_LOGS|privacyScore|searchable|导出|回忆墙|通知|两步验证|登录设备|注册时间|最近活动|暂未开放|后续/)
  })

  it('requires two confirmations before a real deletion request and prevents repeats', () => {
    expect(source).toContain('useAccountLifecycle')
    expect(source).toContain('第二次确认')
    expect(source).toContain('立即隐藏资料并退出当前账号')
    expect(source).toContain(':class="{ disabled: accountLifecycle.deleting.value }"')
    expect(source).toContain('accountLifecycle.requestDeletion()')
  })

  it('persists only local appearance preferences', () => {
    expect(source).toContain('saveSettingsDraft(draft)')
    expect(source).not.toContain('draft.directoryVisible')
  })
})
