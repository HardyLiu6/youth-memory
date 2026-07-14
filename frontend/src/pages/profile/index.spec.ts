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
    const mappingSource = pageSource.match(
      /const CONTACT_TYPE_KINDS: Record<ContactType, ContactKind> = \{([\s\S]*?)\n\}/,
    )?.[1]

    expect(mappingSource).toContain("WECHAT: 'wechat'")
    expect(mappingSource).toContain("QQ: 'qq'")
    expect(mappingSource).toContain("PHONE: 'phone'")
    expect(mappingSource).toContain("EMAIL: 'email'")
    expect(mappingSource).toContain("WEIBO: 'weibo'")
    expect(mappingSource).toContain("XIAOHONGSHU: 'redbook'")
    expect(mappingSource).toContain("DOUYIN: 'douyin'")
    expect(mappingSource).toContain("OTHER: 'other'")
    expect(pageSource).toContain('const type = CONTACT_TYPE_KINDS[contact.type]')
    expect(pageSource).toContain('draft.label = getContactTypeLabel(contact.type)')
  })
})
