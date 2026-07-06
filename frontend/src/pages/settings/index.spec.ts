import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const pageFile = resolve(__dirname, 'index.vue')
const pageSource = existsSync(pageFile) ? readFileSync(pageFile, 'utf8') : ''
const pagesJson = readFileSync(resolve(__dirname, '../../pages.json'), 'utf8')
const navigationSource = readFileSync(resolve(__dirname, '../../utils/navigation.ts'), 'utf8')

describe('system settings page implementation', () => {
  it('registers the standalone settings route', () => {
    expect(existsSync(pageFile)).toBe(true)
    expect(pagesJson).toContain('"path": "pages/settings/index"')
    expect(pagesJson).toContain('"navigationBarTitleText": "系统设置"')
  })

  it('implements the v1 design sections with immediate local persistence', () => {
    expect(pageSource).toContain('class="settings-shell"')
    expect(pageSource).toContain('账号总览')
    expect(pageSource).toContain('登录与安全')
    expect(pageSource).toContain('可见性总览')
    expect(pageSource).toContain('回忆墙展示')
    expect(pageSource).toContain('通知与提醒')
    expect(pageSource).toContain('外观与语言')
    expect(pageSource).toContain('我的数据')
    expect(pageSource).toContain('危险操作')
    expect(pageSource).toContain('watch(draft')
    expect(pageSource).toContain('saveSettingsDraft(draft)')
    expect(pageSource).not.toContain('保存设置')
    expect(pageSource).not.toContain('dirtyCount')
  })

  it('links settings detail cards back to the real profile editor tabs', () => {
    expect(pageSource).toContain("goProfileTab('info')")
    expect(pageSource).toContain("goProfileTab('foodmap')")
    expect(pageSource).toContain("goProfileTab('contact')")
    expect(pageSource).toContain("navigateToProfile(tab)")
  })

  it('uses shared scrollbars and constrains injected svg icons', () => {
    expect(pageSource).toContain('class="sidebar ym-scroll-y"')
    expect(pageSource).toContain(':global(.settings-page .sb-ic svg)')
    expect(pageSource).toContain(':global(.settings-page .sec-ic svg)')
    expect(pageSource).toContain(':global(.settings-page .mn-ic svg)')
    expect(pageSource).toContain('width: 17px')
    expect(pageSource).toContain('height: 17px')
  })

  it('keeps the right content column aligned with the v1 design draft', () => {
    expect(pageSource).not.toContain('head-kicker')
    expect(pageSource).not.toContain('head-badge')
    expect(pageSource).not.toContain('.sidebar,\n.sec,\n.page-head')
    expect(pageSource).toContain('当前账号状态、可见性规则与最近活动')
    expect(pageSource).toContain(':global(.settings-page .sec-ic.brown)')
    expect(pageSource).toContain(':global(.settings-page .sec-l)')
    expect(pageSource).toContain(':icon="SETTINGS_HEADER_ICONS.history"')
    expect(pageSource).toContain(':icon="SETTINGS_HEADER_ICONS.monitor"')
  })

  it('removes policy-version settings and recommendation badges from user settings', () => {
    expect(pageSource).not.toContain("activeSection === 'consent'")
    expect(pageSource).not.toContain('隐私文案版本')
    expect(pageSource).not.toContain('SETTINGS_POLICY_VERSIONS')
    expect(pageSource).not.toContain('badge="推荐"')
    expect(pageSource).not.toContain("tag: '推荐'")
  })

  it('keeps settings topbar focused on dashboard and per-action controls', () => {
    expect(pageSource).toContain('@tap="goDashboard"')
    expect(pageSource).toContain('<text>回主页</text>')
    expect(pageSource).toContain("badge-class=\"meta\"")
    expect(pageSource).toContain(':global(.settings-page .sec-meta)')
    expect(pageSource).not.toContain('@tap="saveSettings"')
  })

  it('adds dedicated settings and dashboard navigation helpers', () => {
    expect(navigationSource).toContain('export function navigateToSettings')
    expect(navigationSource).toContain('export function navigateToDashboard')
    expect(navigationSource).toContain('/pages/settings/index')
    expect(navigationSource).toContain("uni.reLaunch({ url: '/pages/dashboard/index' })")
    expect(navigationSource).toContain('uni.navigateTo')
    expect(navigationSource).not.toContain('export function navigateToHome')
  })

  it('keeps engineering and backend-placeholder wording out of the visible page', () => {
    expect(pageSource).not.toContain('后端接通')
    expect(pageSource).not.toContain('演示模式')
    expect(pageSource).not.toContain('mock')
    expect(pageSource).not.toContain('debug')
  })
})
