import { describe, expect, it } from 'vitest'
import { ApiError } from './request'
import {
  parseCardStyleResponse,
  parseMediaAccessUrlResponse,
  parseMyProfileResponse,
  parsePublicFoodMapProfileResponse,
  parsePublicUserProfileResponse,
} from './response-contracts'

const ASSET_ID = '11111111-1111-4111-8111-111111111111'
const USER_ID = '22222222-2222-4222-8222-222222222222'
const RESPONSE_ERROR = '响应异常，请稍后重试'

const cardStyle = {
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
}

const myProfile = {
  nickname: '晚风同学',
  realName: '林同学',
  className: '计算机 2 班',
  major: '计算机科学与技术',
  graduationYear: 2026,
  currentCityCode: '110100',
  currentStatus: 'WORKING',
  bio: '把校园故事写进重逢。',
  directoryVisible: true,
  showRealName: true,
  showAvatar: true,
  avatarAssetId: null,
  contacts: [{ type: 'WECHAT', maskedValue: 'wind_****_26', visibleToActiveUsers: true }],
  cardStyle,
}

const publicUserProfile = {
  userId: USER_ID,
  nickname: '拾光同学',
  realName: '周同学',
  className: '计算机 2 班',
  major: '计算机科学与技术',
  graduationYear: 2026,
  currentCityCode: '110100',
  currentStatus: 'POSTGRADUATE',
  bio: '期待再见。',
  avatarAssetId: null,
  contacts: [{ type: 'QQ', maskedValue: '12****56', visibleToActiveUsers: true }],
  cardStyle,
}

const publicFoodMapProfile = {
  userId: USER_ID,
  nickname: '拾光同学',
  avatarAssetId: null,
  cityCode: '110100',
  districtCode: '110108',
  locationPrecision: 'DISTRICT',
  locationLat: null,
  locationLng: null,
  locationText: '北京市 · 海淀区',
  availabilityStatus: 'OPEN_TO_MEET',
  foodTags: ['COFFEE'],
  message: '周末有空。',
  updatedAt: '2026-08-20T12:00:00+08:00',
}

function expectSafeResponseError(run: () => unknown) {
  let thrown: unknown
  try {
    run()
  } catch (error) {
    thrown = error
  }
  expect(thrown).toBeInstanceOf(ApiError)
  expect(thrown).toMatchObject({ code: 50000, message: RESPONSE_ERROR, statusCode: 200 })
}

describe('public response contracts', () => {
  describe('parseCardStyleResponse', () => {
    it('accepts the complete server shape and returns an independent whitelist projection', () => {
      const result = parseCardStyleResponse({ ...cardStyle, revision: 3 })

      expect(result).toEqual(cardStyle)
      expect(result).not.toHaveProperty('revision')
    })

    it.each([
      ['missing field', { ...cardStyle, showCity: undefined }],
      ['illegal background', { ...cardStyle, background: 'grain' }],
      ['illegal accent', { ...cardStyle, accent: 'PURPLE' }],
      ['illegal avatar shape', { ...cardStyle, avatarShape: 'SQUARE' }],
      ['non-boolean switch', { ...cardStyle, showBio: 1 }],
      ['CUSTOM without asset', { ...cardStyle, background: 'CUSTOM' }],
      ['CUSTOM with malformed asset', { ...cardStyle, background: 'CUSTOM', backgroundAssetId: 'asset-1' }],
      ['built-in background with asset', { ...cardStyle, backgroundAssetId: ASSET_ID }],
      ['sensitive storage field', { ...cardStyle, objectKey: 'private/object.webp' }],
    ])('rejects %s with the fixed safe ApiError', (_caseName, value) => {
      expectSafeResponseError(() => parseCardStyleResponse(value))
    })
  })

  describe('parseMyProfileResponse', () => {
    it('parses the nested card style and strips benign forward-compatible fields', () => {
      const result = parseMyProfileResponse({ ...myProfile, revision: 3 })

      expect(result).toEqual(myProfile)
      expect(result).not.toHaveProperty('revision')
    })

    it.each([
      ['missing cardStyle', { ...myProfile, cardStyle: undefined }],
      ['invalid current status', { ...myProfile, currentStatus: 'working' }],
      ['invalid city code', { ...myProfile, currentCityCode: 'Beijing' }],
      ['invalid avatar UUID', { ...myProfile, avatarAssetId: 'avatar-1' }],
      ['plaintext contact value', { ...myProfile, contacts: [{ ...myProfile.contacts[0], value: 'secret' }] }],
      ['login email', { ...myProfile, email: 'private@example.invalid' }],
      ['nested invalid card style', { ...myProfile, cardStyle: { ...cardStyle, showAvatar: 'true' } }],
    ])('rejects %s with the fixed safe ApiError', (_caseName, value) => {
      expectSafeResponseError(() => parseMyProfileResponse(value))
    })
  })

  describe('parsePublicUserProfileResponse', () => {
    it('accepts only the public detail shape with a validated card style', () => {
      expect(parsePublicUserProfileResponse(publicUserProfile)).toEqual(publicUserProfile)
    })

    it.each([
      ['missing public field', { ...publicUserProfile, contacts: undefined }],
      ['invalid user UUID', { ...publicUserProfile, userId: 'member-1' }],
      ['private visibility flags', { ...publicUserProfile, directoryVisible: true }],
      ['login email', { ...publicUserProfile, email: 'private@example.invalid' }],
      ['invalid nested card style', { ...publicUserProfile, cardStyle: { ...cardStyle, accent: 'purple' } }],
    ])('rejects %s with the fixed safe ApiError', (_caseName, value) => {
      expectSafeResponseError(() => parsePublicUserProfileResponse(value))
    })
  })

  describe('parsePublicFoodMapProfileResponse', () => {
    it('accepts the privacy-filtered detail and returns only its whitelist', () => {
      const result = parsePublicFoodMapProfileResponse({ ...publicFoodMapProfile, revision: 3 })

      expect(result).toEqual(publicFoodMapProfile)
      expect(result).not.toHaveProperty('revision')
    })

    it.each([
      ['missing field', { ...publicFoodMapProfile, updatedAt: undefined }],
      ['invalid user UUID', { ...publicFoodMapProfile, userId: 'member-1' }],
      ['invalid location enum', { ...publicFoodMapProfile, locationPrecision: 'district' }],
      ['invalid availability enum', { ...publicFoodMapProfile, availabilityStatus: 'OPEN' }],
      ['invalid food tag', { ...publicFoodMapProfile, foodTags: ['SECRET_MEAL'] }],
      ['precise coordinates on district response', { ...publicFoodMapProfile, locationLat: 39.9 }],
      ['real name disclosure', { ...publicFoodMapProfile, realName: '不应出现' }],
      ['contacts disclosure', { ...publicFoodMapProfile, contacts: [] }],
    ])('rejects %s with the fixed safe ApiError', (_caseName, value) => {
      expectSafeResponseError(() => parsePublicFoodMapProfileResponse(value))
    })
  })

  describe('parseMediaAccessUrlResponse', () => {
    it.each([
      ['https://media.example/private?signature=redacted', 300],
      ['http://127.0.0.1:9000/private?signature=redacted', 1],
    ])('accepts safe HTTP(S) URL %s with TTL %s', (url, expiresInSeconds) => {
      expect(parseMediaAccessUrlResponse({ url, expiresInSeconds })).toEqual({ url, expiresInSeconds })
    })

    it.each([
      ['missing URL', { expiresInSeconds: 300 }],
      ['relative URL', { url: '/private', expiresInSeconds: 300 }],
      ['javascript URL', { url: 'javascript:alert(1)', expiresInSeconds: 300 }],
      ['data URL', { url: 'data:image/png;base64,AAAA', expiresInSeconds: 300 }],
      ['zero TTL', { url: 'https://media.example/private', expiresInSeconds: 0 }],
      ['fractional TTL', { url: 'https://media.example/private', expiresInSeconds: 1.5 }],
      ['TTL above backend maximum', { url: 'https://media.example/private', expiresInSeconds: 301 }],
      ['sensitive object key', { url: 'https://media.example/private', expiresInSeconds: 300, objectKey: 'private/key' }],
    ])('rejects %s with the fixed safe ApiError', (_caseName, value) => {
      expectSafeResponseError(() => parseMediaAccessUrlResponse(value))
    })
  })
})
