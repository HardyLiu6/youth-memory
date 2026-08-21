// @vitest-environment node

import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  assertCleanupStateClean,
  createClosedDirtyCleanupError,
  inspectCityCenterEvidence,
  inspectDirectoryDetailRejection,
  inspectDirectoryPrivacyEnvelope,
  inspectFoodMapMemberEnvelope,
  inspectPendingForbiddenEnvelope,
  markDirtyOnSuccessfulCommit,
  observeSuccessfulCommit,
  parseRuntimePrivacySecrets,
  throwWithPrimaryAndCleanupErrors,
} from '../tests/e2e/support/real-acceptance-evidence'
import * as acceptanceEvidence from '../tests/e2e/support/real-acceptance-evidence'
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

function cardStyle(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    background: 'GRAIN',
    backgroundAssetId: null,
    accent: 'DEFAULT',
    avatarShape: 'CIRCLE',
    showAvatar: true,
    showRealNameBadge: true,
    showBio: true,
    showCity: true,
    showGraduationYear: true,
    showClassName: true,
    showCurrentStatus: true,
    ...overrides,
  }
}

function publicProfileItem(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const { cardStyle: style = cardStyle(), ...profile } = overrides
  return { ...directoryItem(profile), cardStyle: style }
}

function foodMapMember(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    userId: TARGET_ID,
    nickname: '公开昵称',
    realName: null,
    avatarAssetId: null,
    cityCode: '310100',
    districtCode: null,
    locationLat: null,
    locationLng: null,
    locationText: null,
    availabilityStatus: 'OPEN_TO_MEET',
    foodTags: ['COFFEE'],
    message: '周末可约',
    contacts: [],
    updatedAt: '2026-07-18T00:00:00Z',
    ...overrides,
  }
}

describe('P0 acceptance gap helper contracts', () => {
  it('preserves both the primary card workflow error and a later cleanup error', () => {
    const primary = new Error('primary-card-flow')
    const cleanup = new Error('cleanup-close-context')

    try {
      throwWithPrimaryAndCleanupErrors(primary, [cleanup], '名片 E2E 主流程失败且清理未通过')
      throw new Error('expected helper to throw')
    } catch (error) {
      expect(error).toBeInstanceOf(AggregateError)
      expect((error as AggregateError).errors).toEqual([primary, cleanup])
      expect((error as Error).message).toContain('名片 E2E 主流程失败且清理未通过')
    }
  })

  it('throws only the primary error when cleanup completed cleanly', () => {
    const primary = new Error('primary-card-flow')

    expect(() => throwWithPrimaryAndCleanupErrors(primary, [], '名片 E2E 主流程失败且清理未通过'))
      .toThrow(primary)
  })

  it('allows AMap NOT_RUN only for explicit external prerequisite absence', () => {
    const classify = (acceptanceEvidence as Record<string, unknown>)
      .classifyAmapExternalPrerequisites as (
        value: {
          enabled: string | undefined
          webKeyFile: string | undefined
          securityCodeFile: string | undefined
        },
      ) => { result: 'run' | 'skip'; reason: string }

    expect(typeof classify).toBe('function')
    expect(classify({ enabled: undefined, webKeyFile: undefined, securityCodeFile: undefined }).result)
      .toBe('skip')
    expect(classify({
      enabled: 'false',
      webKeyFile: '/private/web-key',
      securityCodeFile: '/private/security-code',
    }).result).toBe('skip')
    expect(classify({
      enabled: 'true',
      webKeyFile: '/private/web-key',
      securityCodeFile: undefined,
    }).result).toBe('skip')
    expect(classify({
      enabled: 'true',
      webKeyFile: undefined,
      securityCodeFile: '/private/security-code',
    }).result).toBe('skip')
    expect(classify({
      enabled: 'true',
      webKeyFile: '/private/web-key',
      securityCodeFile: '/private/security-code',
    })).toEqual({
      result: 'run',
      reason: '',
    })
  })

  it('classifies the enabled acceptance wrapper environment as runnable without exposing token bodies', async () => {
    // @ts-expect-error 验收 wrapper 是仓库级原生 ESM 脚本，不为前端生产包提供类型声明。
    const bridge = await import('../../deploy/scripts/run-acceptance-e2e.mjs')
    const credentialRoot = mkdtempSync(join(tmpdir(), 'ym-amap-classifier-'))
    const webKeyFile = join(credentialRoot, 'external-web-key')
    const securityCodeFile = join(credentialRoot, 'external-security-code')
    const webKeyCanary = 'publicBridgeCanary123456'
    const securityCodeCanary = 'privateBridgeCanary123456'
    writeFileSync(webKeyFile, webKeyCanary, { mode: 0o600 })
    writeFileSync(securityCodeFile, securityCodeCanary, { mode: 0o600 })
    chmodSync(webKeyFile, 0o600)
    chmodSync(securityCodeFile, 0o600)
    let amap
    try {
      amap = await bridge.resolveAmapE2eConfiguration({ webKeyFile, securityCodeFile })
      const state = {
        ports: { backend: 32106, mailpitHttp: 32105 },
        validatedEnvironment: Object.freeze({
          E2E_ADMIN_EMAIL: 'acceptance-admin@example.invalid',
          E2E_ADMIN_PASSWORD: 'acceptance-password',
        }),
      }
      const enabledEnvironment = bridge.buildAcceptanceE2eEnvironment({
        processEnvironment: { PATH: '/trusted/bin', HOME: '/trusted/home' },
        state,
        baseUrl: 'http://127.0.0.1:43174',
        amap,
      })
      const disabledEnvironment = bridge.buildAcceptanceE2eEnvironment({
        processEnvironment: { PATH: '/trusted/bin', HOME: '/trusted/home' },
        state,
        baseUrl: 'http://127.0.0.1:43174',
      })

      expect(acceptanceEvidence.classifyAmapExternalPrerequisites({
        enabled: enabledEnvironment.AMAP_ENABLED,
        webKeyFile: enabledEnvironment.AMAP_WEB_KEY_FILE,
        securityCodeFile: enabledEnvironment.AMAP_SECURITY_CODE_FILE,
      })).toEqual({ result: 'run', reason: '' })
      expect(acceptanceEvidence.classifyAmapExternalPrerequisites({
        enabled: disabledEnvironment.AMAP_ENABLED,
        webKeyFile: disabledEnvironment.AMAP_WEB_KEY_FILE,
        securityCodeFile: disabledEnvironment.AMAP_SECURITY_CODE_FILE,
      }).result).toBe('skip')
      const serialized = JSON.stringify(enabledEnvironment)
      expect(serialized).not.toContain(webKeyCanary)
      expect(serialized).not.toContain(securityCodeCanary)
      expect(enabledEnvironment).not.toHaveProperty('AMAP_WEB_KEY')
    } finally {
      await bridge.disposeAmapE2eConfiguration(amap)
      rmSync(credentialRoot, { recursive: true, force: true })
    }
  })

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

  it.each([
    ['CITY', null, null, null, null],
    ['DISTRICT', '310115', null, null, '上海 浦东新区'],
    ['PRECISE', '310115', 31.23, 121.47, '张江人工确认点'],
  ] as const)('accepts the exact map member DTO allowlist for %s privacy', (
    precision, districtCode, locationLat, locationLng, locationText,
  ) => {
    const member = foodMapMember({ districtCode, locationLat, locationLng, locationText })
    expect(inspectFoodMapMemberEnvelope(
      successEnvelope({ items: [member], page: 1, pageSize: 20, total: 1 }),
      TARGET_ID,
      SECRETS,
      { precision, cityCode: '310100', districtCode, locationLat, locationLng, locationText },
    )).toEqual({ safe: true, targetCount: 1 })

    expect(inspectFoodMapMemberEnvelope(
      successEnvelope({
        items: [{ ...member, loginEmail: 'private@example.test' }],
        page: 1, pageSize: 20, total: 1,
      }),
      TARGET_ID,
      SECRETS,
      { precision, cityCode: '310100', districtCode, locationLat, locationLng, locationText },
    ).safe).toBe(false)

    expect(inspectFoodMapMemberEnvelope(
      successEnvelope({
        items: [{ ...member, message: 'target-login@example.test' }],
        page: 1, pageSize: 20, total: 1,
      }),
      TARGET_ID,
      ['target-login@example.test'],
      { precision, cityCode: '310100', districtCode, locationLat, locationLng, locationText },
    ).safe).toBe(false)
    if (precision !== 'CITY') {
      expect(inspectFoodMapMemberEnvelope(
        successEnvelope({
          items: [{ ...member, locationText: '注册旧真实姓名' }],
          page: 1, pageSize: 20, total: 1,
        }),
        TARGET_ID,
        ['注册旧真实姓名'],
        { precision, cityCode: '310100', districtCode, locationLat, locationLng, locationText: '注册旧真实姓名' },
      ).safe).toBe(false)
    }
  })

  it.each([
    ['unknown contact type', { contacts: [{ type: 'UNKNOWN', maskedValue: 'wx_****', visibleToActiveUsers: true }] }],
    ['internal-only contact type', { contacts: [{ type: 'INTERNAL_ONLY', maskedValue: 'wx_****', visibleToActiveUsers: true }] }],
    ['empty masked contact', { contacts: [{ type: 'WECHAT', maskedValue: '   ', visibleToActiveUsers: true }] }],
    ['unknown food tag', { foodTags: ['PIZZA'] }],
    ['duplicate food tags', { foodTags: ['COFFEE', 'COFFEE'] }],
    ['more than five food tags', { foodTags: ['COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ', 'CITY_WALK', 'OTHER'] }],
    ['empty city code', { cityCode: '' }],
    ['non-controlled city code', { cityCode: 'SHANGHAI' }],
    ['short city code', { cityCode: '31010' }],
    ['long city code', { cityCode: '3101001' }],
    ['non-controlled district code', { districtCode: 'PUDONG' }],
    ['short district code', { districtCode: '31011' }],
    ['long district code', { districtCode: '3101151' }],
    ['NaN latitude', { locationLat: Number.NaN }],
    ['infinite longitude', { locationLng: Number.POSITIVE_INFINITY }],
    ['latitude outside range', { locationLat: 90.0001 }],
    ['longitude outside range', { locationLng: -180.0001 }],
  ])('rejects malformed map member DTO: %s', (_label, overrides) => {
    expect(inspectFoodMapMemberEnvelope(
      successEnvelope({ items: [foodMapMember(overrides)], page: 1, pageSize: 20, total: 1 }),
      TARGET_ID,
      SECRETS,
      { precision: 'CITY', cityCode: '310100', locationLat: null, locationLng: null, locationText: null },
    ).safe).toBe(false)
  })

  it('requires PRECISE public coordinates to equal the just-saved coordinates exactly', () => {
    const member = foodMapMember({
      districtCode: '310115',
      locationLat: 31.2304,
      locationLng: 121.4737,
      locationText: '用户确认点',
    })
    const envelope = successEnvelope({ items: [member], page: 1, pageSize: 20, total: 1 })
    expect(inspectFoodMapMemberEnvelope(envelope, TARGET_ID, SECRETS, {
      precision: 'PRECISE',
      cityCode: '310100',
      districtCode: '310115',
      locationLat: 31.2304,
      locationLng: 121.4737,
      locationText: '用户确认点',
    }).safe).toBe(true)
    expect(inspectFoodMapMemberEnvelope(envelope, TARGET_ID, SECRETS, {
      precision: 'PRECISE',
      cityCode: '310100',
      districtCode: '310115',
      locationLat: 31.2305,
      locationLng: 121.4737,
      locationText: '用户确认点',
    }).safe).toBe(false)
  })

  it('rejects a valid six-digit member city that differs from the queried city', () => {
    const envelope = successEnvelope({
      items: [foodMapMember({ cityCode: '310100' })], page: 1, pageSize: 20, total: 1,
    })
    expect(inspectFoodMapMemberEnvelope(envelope, TARGET_ID, SECRETS, {
      precision: 'CITY',
      cityCode: '110100',
      locationLat: null,
      locationLng: null,
      locationText: null,
    }).safe).toBe(false)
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
    const detail = successEnvelope(publicProfileItem())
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
      publicProfileItem({ realName: SECRETS[0] }),
      publicProfileItem({ avatarAssetId: AVATAR_ID }),
      publicProfileItem({ contacts: [{ type: 'WECHAT', maskedValue: 'wx_****', visibleToActiveUsers: true }] }),
      publicProfileItem({ loginEmail: 'private@example.test' }),
      publicProfileItem({ objectKey: 'avatars/private.png' }),
    ]) {
      expect(inspectDirectoryPrivacyEnvelope(
        successEnvelope(unsafe), 'detail', TARGET_ID, SECRETS,
      ).safe).toBe(false)
    }
  })

  it('accepts the exact public-profile detail card style and rejects private storage fields', () => {
    expect(inspectDirectoryPrivacyEnvelope(
      successEnvelope(publicProfileItem()), 'detail', TARGET_ID, SECRETS,
    )).toEqual({ safe: true, targetCount: 1 })

    expect(inspectDirectoryPrivacyEnvelope(
      successEnvelope(publicProfileItem({ cardStyle: cardStyle({ objectKey: 'private/background.webp' }) })),
      'detail', TARGET_ID, SECRETS,
    )).toEqual({ safe: false, targetCount: 0 })
  })

  it('accepts only exact published contact DTO fields, types and visibility flags', () => {
    const published = publicProfileItem({
      realName: '公开姓名',
      contacts: [{ type: 'WECHAT', maskedValue: 'wx_****', visibleToActiveUsers: true }],
    })
    const expectation = { realName: '公开姓名', avatarAssetId: null, contactCount: 1 }
    const forbidden = ['target-login@example.test', '注册旧真实姓名', AVATAR_ID, 'wx_hidden_value']
    expect(inspectDirectoryPrivacyEnvelope(
      successEnvelope(published), 'detail', TARGET_ID, forbidden, expectation,
    )).toEqual({ safe: true, targetCount: 1 })

    for (const malformedContact of [
      { type: 'WECHAT', maskedValue: 'wx_****', visibleToActiveUsers: true, loginEmail: 'leak@example.test' },
      { type: 'WECHAT', maskedValue: 123, visibleToActiveUsers: true },
      { type: 1, maskedValue: 'wx_****', visibleToActiveUsers: true },
      { type: 'WECHAT', maskedValue: 'wx_****', visibleToActiveUsers: false },
      { type: 'UNKNOWN', maskedValue: 'wx_****', visibleToActiveUsers: true },
      { type: 'INTERNAL_ONLY', maskedValue: 'wx_****', visibleToActiveUsers: true },
      { type: 'WECHAT', maskedValue: '', visibleToActiveUsers: true },
    ]) {
      expect(inspectDirectoryPrivacyEnvelope(
        successEnvelope(publicProfileItem({ realName: '公开姓名', contacts: [malformedContact] })),
        'detail', TARGET_ID, forbidden, expectation,
      ).safe).toBe(false)
    }
    expect(inspectDirectoryPrivacyEnvelope(
      successEnvelope({ ...published, debug: 'target-login@example.test' }),
      'detail', TARGET_ID, forbidden, expectation,
    ).safe).toBe(false)
    expect(inspectDirectoryPrivacyEnvelope(
      successEnvelope({ ...published, bio: '注册旧真实姓名' }),
      'detail', TARGET_ID, forbidden, expectation,
    ).safe).toBe(false)
  })

  it('accepts only the seven nullable CurrentStatus values in directory DTOs', () => {
    for (const currentStatus of [
      null,
      'WORKING',
      'POSTGRADUATE',
      'POSTGRADUATE_PREP',
      'OVERSEAS',
      'FREELANCE',
      'JOB_SEEKING',
      'OTHER',
    ]) {
      expect(inspectDirectoryPrivacyEnvelope(
        successEnvelope(publicProfileItem({ currentStatus })), 'detail', TARGET_ID, SECRETS,
      ).safe).toBe(true)
    }
    expect(inspectDirectoryPrivacyEnvelope(
      successEnvelope(publicProfileItem({ currentStatus: 'INTERNAL_ONLY' })),
      'detail', TARGET_ID, SECRETS,
    ).safe).toBe(false)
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

  it('accepts a strict map member page only when the hidden target is absent', () => {
    const inspect = (acceptanceEvidence as Record<string, unknown>)
      .inspectFoodMapMemberAbsenceEnvelope as (
        value: unknown,
        targetId: string,
        secrets: readonly string[],
      ) => { safe: boolean; targetCount: number }
    const empty = successEnvelope({ items: [], page: 1, pageSize: 20, total: 0 })

    expect(typeof inspect).toBe('function')
    expect(inspect(empty, TARGET_ID, SECRETS)).toEqual({ safe: true, targetCount: 0 })
    expect(inspect(successEnvelope({
      items: [foodMapMember()], page: 1, pageSize: 20, total: 1,
    }), TARGET_ID, SECRETS)).toEqual({ safe: false, targetCount: 1 })
    expect(inspect(successEnvelope({
      items: [], page: 1, pageSize: 20, total: 0, debug: SECRETS[0],
    }), TARGET_ID, SECRETS).safe).toBe(false)
  })

  it('parses browser runtime privacy secrets fail-closed', () => {
    expect(parseRuntimePrivacySecrets(JSON.stringify({
      email: 'target-login@example.test',
      realName: '注册旧真实姓名',
      hiddenContact: 'wx-hidden-runtime',
    }))).toEqual({
      email: 'target-login@example.test',
      realName: '注册旧真实姓名',
      hiddenContact: 'wx-hidden-runtime',
    })
    for (const malformed of [
      null,
      '{broken-json',
      '{}',
      JSON.stringify({ email: '', realName: '姓名', hiddenContact: 'wx' }),
      JSON.stringify({ email: 'mail@example.test', realName: 123, hiddenContact: 'wx' }),
      JSON.stringify({ email: 'mail@example.test', realName: '姓名', hiddenContact: false }),
    ]) {
      expect(parseRuntimePrivacySecrets(malformed)).toBeNull()
    }
  })

  it('reports closed resources only when dirty cleanup is required and never treats dirty terminal state as clean', () => {
    const cleanState = { visibilityDirty: false, hiddenContactDirty: false }
    expect(createClosedDirtyCleanupError('地图', cleanState, ['memberPage'])).toBeNull()
    expect(() => assertCleanupStateClean('地图', cleanState)).not.toThrow()

    const dirtyState = { visibilityDirty: true, hiddenContactDirty: false }
    const blocker = createClosedDirtyCleanupError('地图', dirtyState, ['memberPage'])
    expect(blocker).toBeInstanceOf(Error)
    expect(blocker?.message).toContain('memberPage')
    expect(() => assertCleanupStateClean('地图', dirtyState)).toThrow('visibilityDirty')
    expect(() => {
      throw new AggregateError([blocker], '清理失败')
    }).toThrow('清理失败')
  })

  it('marks profile dirty state only for each successfully committed endpoint', () => {
    const draftOnly = {
      directoryVisibilityDirty: false,
      realNameVisibilityDirty: false,
      contactVisibilityDirty: false,
    }
    expect(createClosedDirtyCleanupError('资料', draftOnly, ['memberPage'])).toBeNull()

    const commit = (directoryStatus: number, profileStatus: number, contactStatus: number) => {
      const dirty = { ...draftOnly }
      markDirtyOnSuccessfulCommit(directoryStatus, () => { dirty.directoryVisibilityDirty = true })
      markDirtyOnSuccessfulCommit(profileStatus, () => { dirty.realNameVisibilityDirty = true })
      markDirtyOnSuccessfulCommit(contactStatus, () => { dirty.contactVisibilityDirty = true })
      return dirty
    }
    expect(commit(200, 500, 500)).toEqual({ ...draftOnly, directoryVisibilityDirty: true })
    expect(commit(500, 200, 500)).toEqual({ ...draftOnly, realNameVisibilityDirty: true })
    expect(commit(500, 500, 200)).toEqual({ ...draftOnly, contactVisibilityDirty: true })
    expect(commit(500, 200, 200)).toEqual({
      directoryVisibilityDirty: false,
      realNameVisibilityDirty: true,
      contactVisibilityDirty: true,
    })
    expect(createClosedDirtyCleanupError('资料', commit(500, 200, 500), ['memberPage']))
      .toBeInstanceOf(Error)
  })

  it('keeps a committed contact mutation dirty when later evidence fails and clears only after clean authority', async () => {
    let dirty = false
    const committedResponse = observeSuccessfulCommit(
      Promise.resolve({ status: () => 200 }),
      () => { dirty = true },
    )
    const laterEvidence = committedResponse.then(() => {
      throw new Error('后续页面证据失败')
    })
    await expect(laterEvidence).rejects.toThrow('后续页面证据失败')
    expect(dirty).toBe(true)

    dirty = false
    markDirtyOnSuccessfulCommit(409, () => { dirty = true })
    expect(dirty).toBe(false)

    await observeSuccessfulCommit(Promise.resolve({ status: () => 204 }), () => { dirty = true })
    expect(dirty).toBe(true)
    const unconfirmedContacts = [{ maskedValue: 'wx_****' }]
    if (unconfirmedContacts.length === 0) dirty = false
    expect(dirty).toBe(true)
    const authoritativeContacts: unknown[] = []
    if (authoritativeContacts.length === 0) dirty = false
    expect(dirty).toBe(false)
  })

  it('keeps raw production API evidence browser-only with native cancellable fetch', () => {
    expect(profileSource.match(/AbortSignal\.timeout\(10_000\)/g)).toHaveLength(2)
    expect(mapSource.match(/AbortSignal\.timeout\(10_000\)/g)).toHaveLength(2)
    expect(profileSource.match(/getToken: \(\) => string \| null/g)).toHaveLength(2)
    expect(mapSource.match(/getToken: \(\) => string \| null/g)).toHaveLength(2)
    expect(profileSource).not.toContain('runBoundedProductionEvidence')
    expect(mapSource).not.toContain('runBoundedProductionEvidence')
    expect(profileSource).not.toContain('boundedRequest')
    expect(profileSource).toContain('inspectDirectoryPrivacyEnvelope')
    expect(profileSource).toContain('inspectDirectoryDetailRejection')
    expect(profileSource).toContain("sessionStorage.getItem('__ym_e2e_runtime_privacy_v1')")
    expect(profileSource).toContain('runtimeSecrets.email')
    expect(profileSource).toContain('runtimeSecrets.realName')
    expect(profileSource).toContain('session.installRuntimePrivacySecrets(viewerPage)')
    expect(profileSource).toContain('parseRuntimePrivacySecrets(runtimeRaw)')
    expect(mapSource).toContain('parseRuntimePrivacySecrets(runtimeRaw)')
    expect(mapSource).not.toMatch(/uniApi\.request\s*=/u)
    expect(profileSource).toContain('Promise.allSettled([responsePromise, productionCall])')
    expect(mapSource).toContain('Promise.allSettled([responsePromise, productionCall])')
    expect(profileSource).not.toMatch(/Promise\.race\(\[operation, timeout/)
    expect(mapSource).not.toMatch(/Promise\.race\(\[operation, timeout/)
    expect(profileSource).toContain('async function settleResponseAction')
    expect(profileSource).not.toMatch(/const \w+Response = apiResponse\([^\n]+\)\n\s+await (?:page|\w+Page)\.(?:goto|reload)/)
  })

  it('keeps enabled AMap runtime failures fail-closed and proves hidden markers from the selected city response', () => {
    expect(mapSource).toContain('classifyAmapExternalPrerequisites')
    expect(mapSource).toContain("amapPrerequisites.result === 'skip'")
    expect(mapSource).toContain('webKeyFile: process.env.AMAP_WEB_KEY_FILE')
    expect(mapSource).toContain('securityCodeFile: process.env.AMAP_SECURITY_CODE_FILE')
    expect(mapSource).not.toMatch(/\bwebKey:\s*process\.env\.AMAP_WEB_KEY\b/u)
    expect(mapSource).not.toMatch(/catch\s*\([^)]*\)?\s*\{[\s\S]{0,240}AMap NOT_RUN/u)
    expect(mapSource).toContain('inspectFoodMapMemberAbsenceEnvelope')
    expect(mapSource).toContain("url.searchParams.get('cityCode') === city.code")
    expect(mapSource).toContain('targetCount: hiddenEvidence.targetCount')
    expect(mapSource).toContain('canaryComplete')
    expect(mapSource).toContain('sensitiveValuesAbsent')
    expect(mapSource).toContain('targetMemberIdAbsent')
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
    expect(mapSource).toContain("createClosedDirtyCleanupError('地图'")
    expect(mapSource).toContain('hiddenContactDirty: false')
    expect(mapSource).toContain("assertCleanupStateClean('地图'")
    expect(profileSource).toContain("createClosedDirtyCleanupError('资料'")
    expect(profileSource).toContain('onDirectoryCommitted: () => { directoryVisibilityDirty = true }')
    expect(profileSource).toContain('onRealNameCommitted: () => { realNameVisibilityDirty = true }')
    expect(profileSource).toContain('onContactsCommitted: () => { contactVisibilityDirty = true }')
    expect(profileSource).toContain('directoryVisibilityDirty = false')
    expect(profileSource).toContain('realNameVisibilityDirty = false')
    expect(profileSource).toContain('contactVisibilityDirty = false')
    expect(profileSource).toContain("assertCleanupStateClean('资料'")
    expect(mapSource).not.toContain('if (target && memberDisabled')
    expect(mapSource).not.toContain('if (target && governanceHidden')
    expect(mapSource).not.toContain('if (target && targetVisible')
    expect(admissionSource).toContain("result.status === 'rejected'")
    expect(admissionSource).toContain("throw new AggregateError(errors, '关闭浏览器上下文失败')")
  })
})
