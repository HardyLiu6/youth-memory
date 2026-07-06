import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const pageSource = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')

describe('classmates page requirements', () => {
  it('uses fallback classmates without showing debug or backend wiring copy', () => {
    expect(pageSource).toContain('const FALLBACK_USERS')
    expect(pageSource).toContain('isUsingFallbackUsers')
    expect(pageSource).not.toContain('本地演示数据')
    expect(pageSource).not.toContain('后端接通')
    expect(pageSource).not.toContain('预览页面效果')
    expect(pageSource).not.toContain('演示模式')
    expect(pageSource).not.toContain('重试接口')
    expect(pageSource).not.toContain('上海 · 24')
    expect(pageSource).not.toContain('北京 · 31')
  })

  it('keeps the class directory filters focused on search, city, and current status', () => {
    expect(pageSource).toContain('placeholder="搜索昵称 / 真实姓名"')
    expect(pageSource).toContain('setCityFilter')
    expect(pageSource).toContain('setStatusFilter')
    expect(pageSource).toContain('class="pill-grid city-pills"')
    expect(pageSource).toContain('class="pill-grid status-pills"')
    expect(pageSource).not.toContain('毕业年份')
    expect(pageSource).not.toContain('setGraduationYearFilter')
    expect(pageSource).not.toContain('graduationYearOptions')
    expect(pageSource).not.toContain('输入班级筛选')
    expect(pageSource).not.toContain('setClassNameFilter')
  })

  it('uses privacy-safe empty and detail affordance copy without debug controls', () => {
    expect(pageSource).toContain('暂时没有同学加入该筛选范围')
    expect(pageSource).toContain('可以切换城市或状态后再试。')
    expect(pageSource).toContain("uni.navigateTo({ url: `/pages/profile/public?userId=${encodeURIComponent(u.userId)}` })")
    expect(pageSource).not.toContain('retry-action')
    expect(pageSource).not.toContain('资料未公开')
    expect(pageSource).not.toContain('同学详情待实现')
    expect(pageSource).not.toContain('公开详情后续开放')
  })

  it('uses a quiet hover tooltip for the privacy boundary instead of a notice popup', () => {
    const privacyTitleOccurrences = pageSource.match(/隐私边界/g) || []
    const privacyCopyOccurrences = pageSource.match(/仅展示已公开资料/g) || []

    expect(pageSource).toContain('class="privacy-boundary"')
    expect(pageSource).toContain('class="privacy-tooltip"')
    expect(pageSource).toContain('tabindex="0"')
    expect(pageSource).toContain(':hover .privacy-tooltip')
    expect(pageSource).toContain(':focus-within .privacy-tooltip')
    expect(privacyTitleOccurrences).toHaveLength(1)
    expect(privacyCopyOccurrences).toHaveLength(1)
    expect(pageSource).not.toContain("import YmNotice from '@/components/ym-notice/ym-notice.vue'")
    expect(pageSource).not.toContain('<YmNotice')
    expect(pageSource).not.toContain('privacyNoticeVisible')
    expect(pageSource).not.toContain('dismissPrivacyNotice')
    expect(pageSource).not.toContain('privacy-strip')
    expect(pageSource).not.toContain('privacy-note')
    expect(pageSource).not.toContain('不会显示已关闭展示的同学')
  })

  it('keeps the hero and result copy focused on finding classmates', () => {
    expect(pageSource).toContain('按城市和近况浏览同班同学，快速找到想联系的人。')
    expect(pageSource).toContain('按搜索和筛选查看同学录范围')
    expect(pageSource).not.toContain('只展示已验证同学自愿公开的资料，用搜索和筛选找到熟悉的人。')
    expect(pageSource).not.toContain("return '仅展示已公开资料")
  })

  it('keeps pagination explicit and avoids loading more while a request is running', () => {
    expect(pageSource).toContain('canLoadMore')
    expect(pageSource).toContain('loadMoreText')
    expect(pageSource).toContain('cls.loadMore()')
  })
})
