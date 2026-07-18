// @vitest-environment node

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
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
const profileSource = readFileSync(
  join(import.meta.dirname, '..', 'tests', 'e2e', 'real-profile-directory.spec.ts'),
  'utf8',
)
const mapSource = readFileSync(
  join(import.meta.dirname, '..', 'tests', 'e2e', 'real-food-map-governance.spec.ts'),
  'utf8',
)
const admissionSource = readFileSync(
  join(import.meta.dirname, '..', 'tests', 'e2e', 'support', 'real-admission.ts'),
  'utf8',
)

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
      message: '账号不可用',
      timestamp: '2026-07-18T00:00:00Z',
      data: null,
    }, [])).toBe(true)

    expect(inspectPendingForbiddenEnvelope({
      code: 40301,
      message: '账号不可用',
      timestamp: '2026-07-18T00:00:00Z',
      data: { items: [] },
    }, [])).toBe(false)
    expect(inspectPendingForbiddenEnvelope({
      code: 40301,
      message: 'Bearer secret-token',
      timestamp: '2026-07-18T00:00:00Z',
      data: null,
    }, [])).toBe(false)
    expect(inspectPendingForbiddenEnvelope({
      code: 40301,
      message: '账号状态不可用',
      timestamp: '2026-07-18T00:00:00Z',
      data: null,
    }, [])).toBe(false)
    expect(inspectPendingForbiddenEnvelope({
      code: 40301,
      message: '账号不可用',
      timestamp: '2026-07-18T00:00:00Z',
      data: null,
      debug: 'runtime-user@example.test',
    }, ['runtime-user@example.test'])).toBe(false)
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

  it('keeps the production API import inside the same bounded operation and owns both promises', () => {
    expect(profileSource).toContain('async function runBoundedProductionUserApi')
    expect(profileSource).toContain('const operation = (async () => {')
    expect(profileSource).toContain("await import(/* @vite-ignore */ modulePath)")
    expect(profileSource).toContain('const timeout = new Promise')
    expect(profileSource).toContain('Promise.race([operation, timeout])')
    expect(profileSource).toContain('Promise.allSettled([responsePromise, productionCall])')
    expect(profileSource).toContain('async function settleResponseAction')
    expect(profileSource).not.toMatch(/const \w+Response = apiResponse\([^\n]+\)\n\s+await (?:page|\w+Page)\.(?:goto|reload)/)
  })

  it('keeps runtime profile values browser-local and returns only safe evidence to Node', () => {
    expect(profileSource).toContain('installBrowserProfileSecrets')
    expect(profileSource).toContain('browserProfileEvidence')
    expect(profileSource).toContain('expectAvatarStillPrivateAfterRepublish')
    expect(profileSource).not.toContain('hiddenProfileSecrets')
    expect(profileSource).not.toContain('runtimeProfileSecrets')
    expect(profileSource).not.toContain('runtimeContactsByLabel')
    expect(profileSource).not.toMatch(/toHaveValue\(`(?:姓名|班级|专业|近况)/)
    expect(profileSource).not.toMatch(/queryDirectoryApi\([^\n]+`姓名/)
    expect(profileSource).toContain('/^(5[5-9]|60)s$/')
    expect(profileSource).toContain("find(row => row.textContent?.includes('微信'))")
    expect(profileSource).toContain('installBrowserRevealEvidence')
    expect(profileSource).toContain('durationIs60: data?.displaySeconds === 60')
    expect(profileSource).toContain('Date.now() - evidence.responseAt')
    expect(profileSource).not.toContain('performance.now() - evidence.responseAt')
    expect(profileSource).not.toContain('revealRequestedAt')
  })

  it('derives cleanup decisions from authoritative reads and aggregates context close failures', () => {
    expect(mapSource).toContain('onCommitted: () => { accountStatusDirty = true }')
    expect(mapSource).toContain('onCommitted: () => { mapModerationDirty = true }')
    expect(mapSource).toContain('onCommitted: () => { mapVisibilityDirty = true }')
    expect(mapSource).toContain('const cleanupState = await queryAuthoritativeCleanupState')
    expect(mapSource).not.toContain('if (target && memberDisabled')
    expect(mapSource).not.toContain('if (target && governanceHidden')
    expect(mapSource).not.toContain('if (target && targetVisible')
    expect(admissionSource).toContain("result.status === 'rejected'")
    expect(admissionSource).toContain("throw new AggregateError(errors, '关闭浏览器上下文失败')")
  })
})
