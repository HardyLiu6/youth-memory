import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const pageSource = readFileSync(resolve(__dirname, 'index.vue'), 'utf8')

describe('classmates page requirements', () => {
  it('uses clearly marked local demo classmates while backend directory data is unavailable', () => {
    expect(pageSource).toContain('const DEMO_USERS')
    expect(pageSource).toContain('isUsingDemoUsers')
    expect(pageSource).toContain('本地演示数据')
    expect(pageSource).toContain('后端接通后会自动替换为真实同学录')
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

  it('uses privacy-safe empty, error, and detail affordance copy', () => {
    expect(pageSource).toContain('暂时没有同学加入该筛选范围')
    expect(pageSource).toContain('不会显示已关闭展示的同学')
    expect(pageSource).toContain('仅展示已公开资料')
    expect(pageSource).toContain('onRetry')
    expect(pageSource).not.toContain('资料未公开')
    expect(pageSource).not.toContain('同学详情待实现')
  })

  it('keeps pagination explicit and avoids loading more while a request is running', () => {
    expect(pageSource).toContain('canLoadMore')
    expect(pageSource).toContain('loadMoreText')
    expect(pageSource).toContain('cls.loadMore()')
  })
})
