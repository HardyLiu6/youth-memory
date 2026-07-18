import { describe, expect, it } from 'vitest'
import {
  inspectCityCenterEvidence,
  inspectDirectoryDetailRejection,
  inspectDirectoryPrivacyEnvelope,
  inspectPendingForbiddenEnvelope,
} from '../tests/e2e/support/real-acceptance-evidence'
import { PENDING_MEMBER_REQUESTS } from '../tests/e2e/support/real-admission'

const TARGET_ID = '00000000-0000-4000-8000-000000000031'
const AVATAR_ID = '00000000-0000-4000-8000-000000000032'
const SECRETS = ['隐藏姓名甲', AVATAR_ID, 'wx_hidden_value']

function successEnvelope(data: unknown): Record<string, unknown> {
  return {
    code: 0,
    message: 'success',
    timestamp: '2026-07-18T00:00:00Z',
    data,
  }
}

function directoryItem(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    userId: TARGET_ID,
    nickname: '隐私同学',
    realName: null,
    className: '测试班',
    major: '计算机',
    graduationYear: 2026,
    currentCityCode: null,
    currentStatus: null,
    bio: '公开资料',
    avatarAssetId: null,
    contacts: [],
    ...overrides,
  }
}

describe('P0 acceptance gap helper contracts', () => {
  it('pins pending isolation to directory and map aggregation requests', () => {
    expect(PENDING_MEMBER_REQUESTS).toEqual([
      { path: '/api/v1/users?page=1&pageSize=1', method: 'GET' },
      { path: '/api/v1/food-map/cities', method: 'GET' },
    ])
  })

  it('accepts only a generic 40301 envelope with null data for pending isolation', () => {
    expect(inspectPendingForbiddenEnvelope({
      code: 40301,
      message: '账号状态不可用',
      timestamp: '2026-07-18T00:00:00Z',
      data: null,
    })).toBe(true)

    expect(inspectPendingForbiddenEnvelope({
      code: 40301,
      message: '账号状态不可用',
      timestamp: '2026-07-18T00:00:00Z',
      data: { items: [] },
    })).toBe(false)
    expect(inspectPendingForbiddenEnvelope({
      code: 40301,
      message: 'Bearer secret-token',
      timestamp: '2026-07-18T00:00:00Z',
      data: null,
    })).toBe(false)
  })

  it('requires an aggregation center to equal the matching controlled catalog center exactly', () => {
    const catalog = successEnvelope([{
      cityCode: '310100',
      cityName: '上海市',
      provinceName: '上海市',
      provinceAdcode: '310000',
      cityAdcode: '310100',
      longitude: 121.4737,
      latitude: 31.2304,
    }])
    const aggregation = successEnvelope([{
      cityCode: '310100',
      cityName: '上海市',
      provinceName: '上海市',
      provinceAdcode: '310000',
      cityAdcode: '310100',
      longitude: 121.4737,
      latitude: 31.2304,
      visibleMemberCount: 1,
      openToMeetCount: 1,
      coffeeCount: 1,
    }])
    expect(inspectCityCenterEvidence(catalog, aggregation, '310100')).toEqual({
      safe: true,
      catalogCount: 1,
      aggregationCount: 1,
      centerMatchesExactly: true,
    })

    const drifted = structuredClone(aggregation)
    ;((drifted.data as Array<Record<string, unknown>>)[0]!).longitude = 121.4737001
    expect(inspectCityCenterEvidence(catalog, drifted, '310100').centerMatchesExactly).toBe(false)
  })

  it('accepts hidden directory profile as a generic 404 with no data', () => {
    expect(inspectDirectoryDetailRejection({
      code: 40400,
      message: '资源不存在',
      timestamp: '2026-07-18T00:00:00Z',
      data: null,
    }, SECRETS)).toBe(true)
    expect(inspectDirectoryDetailRejection({
      code: 40400,
      message: '资源不存在',
      timestamp: '2026-07-18T00:00:00Z',
      data: { realName: SECRETS[0] },
    }, SECRETS)).toBe(false)
  })

  it('accepts exact list/detail DTOs only when hidden name, avatar and contacts stay null or empty', () => {
    const detail = successEnvelope(directoryItem())
    expect(inspectDirectoryPrivacyEnvelope(detail, 'detail', TARGET_ID, SECRETS)).toEqual({
      safe: true,
      targetCount: 1,
    })

    const page = successEnvelope({ items: [directoryItem()], page: 1, pageSize: 20, total: 1 })
    expect(inspectDirectoryPrivacyEnvelope(page, 'page', TARGET_ID, SECRETS)).toEqual({
      safe: true,
      targetCount: 1,
    })

    for (const unsafe of [
      directoryItem({ realName: SECRETS[0] }),
      directoryItem({ avatarAssetId: AVATAR_ID }),
      directoryItem({ contacts: [{ type: 'WECHAT', maskedValue: 'wx_****', visibleToActiveUsers: true }] }),
      directoryItem({ loginEmail: 'private@example.test' }),
      directoryItem({ objectKey: 'avatars/private.png' }),
    ]) {
      expect(inspectDirectoryPrivacyEnvelope(
        successEnvelope(unsafe), 'detail', TARGET_ID, SECRETS,
      ).safe).toBe(false)
    }
  })

  it('rejects hidden-page leakage even when the target row itself is absent', () => {
    const hidden = successEnvelope({ items: [], page: 1, pageSize: 20, total: 0 })
    expect(inspectDirectoryPrivacyEnvelope(hidden, 'page', TARGET_ID, SECRETS)).toEqual({
      safe: true,
      targetCount: 0,
    })

    const leaked = successEnvelope({
      items: [], page: 1, pageSize: 20, total: 0, debug: `name=${SECRETS[0]}`,
    })
    expect(inspectDirectoryPrivacyEnvelope(leaked, 'page', TARGET_ID, SECRETS).safe).toBe(false)
  })
})
