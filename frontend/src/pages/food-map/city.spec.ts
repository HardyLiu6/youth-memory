import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const pageSource = readFileSync(resolve(__dirname, 'city.vue'), 'utf8')

describe('food map city page real-data contract', () => {
  it('validates the route city against the API catalog without a Shanghai default', () => {
    expect(pageSource).toContain('foodMapApi.listCities')
    expect(pageSource).toContain('city.cityCode === routeCityCode')
    expect(pageSource).not.toContain("|| 'shanghai'")
    expect(pageSource).not.toContain("|| '上海'")
    expect(pageSource).not.toContain('const mockMembers')
  })

  it('sends status, tag and keyword filters through the API-backed module', () => {
    expect(pageSource).toContain('fm.keywordFilter.value')
    expect(pageSource).toContain('fm.statusFilter.value')
    expect(pageSource).toContain('fm.tagFilter.value')
    expect(pageSource).toContain("fm.loadMembers(cityCode.value, true)")
  })

  it('uses shared reveal and avatar lifecycle state', () => {
    expect(pageSource).toContain('createRevealState')
    expect(pageSource).toContain('createAvatarResolver')
    expect(pageSource).toContain('mediaApi.getAccessUrl')
    expect(pageSource).toContain('revealState.cleanup()')
    expect(pageSource).toContain('avatarResolver.cleanup()')
    expect(pageSource).not.toContain("replace(/\\*/g, '')")
  })

  it('renders explicit invalid-city, error, empty and retry states', () => {
    expect(pageSource).toContain('invalidCity')
    expect(pageSource).toContain('fm.membersError.value')
    expect(pageSource).toContain('@tap="loadCityMembers"')
    expect(pageSource).toContain('这个筛选范围暂时还没有同学加入地图')
  })
})
