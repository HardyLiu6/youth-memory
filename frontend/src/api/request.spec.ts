import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, getActivePinia, setActivePinia } from 'pinia'
import { effectScope } from 'vue'
import { http, ApiError } from './request'
import { userApi } from './user'
import { useAuthStore } from '@/stores/auth'
import {
  guardActivePageAccess,
  useActivePageAccess,
} from '@/modules/auth/page-access'
import {
  publishSessionInvalidation,
  subscribeSessionInvalidation,
} from '@/modules/auth/session-events'
import { getToken, clearToken } from '@/utils'
import type { ApiResponse, ResponseCode } from '@/types'

const SAFE_RESPONSE_ERROR_MESSAGE = '响应异常，请稍后重试'
const PRIVATE_RESPONSE_FRAGMENT = 'https://internal.example/path?token=secret-token'
const storageState = vi.hoisted(() => ({ token: 'test-token' as string | null }))

const voidResponseFixture = {
  code: 0,
  message: '成功',
  data: null,
  timestamp: '2026-07-14T12:00:00',
} satisfies ApiResponse<void>

// Mock uni transport APIs
const mockRequest = vi.fn()
const mockUploadFile = vi.fn()
;(globalThis as any).uni = {
  request: mockRequest,
  uploadFile: mockUploadFile,
  getStorageSync: vi.fn(() => ''),
  setStorageSync: vi.fn(),
  removeStorageSync: vi.fn(),
  getSystemInfoSync: () => ({ statusBarHeight: 0 }),
}

// Mock storage utils
vi.mock('@/utils', () => ({
  getToken: vi.fn(() => storageState.token),
  clearToken: vi.fn(() => { storageState.token = null }),
  setToken: vi.fn((token: string) => { storageState.token = token }),
  isTokenExpired: vi.fn(() => false),
  getStatusBarHeight: vi.fn(() => 0),
  getNavBarHeight: vi.fn(() => 44),
}))

// Stub import.meta.env
vi.stubEnv('VITE_API_BASE_URL', '/api/v1')

function mockSuccess(data: unknown, code: ResponseCode = 0) {
  return {
    statusCode: 200,
    data: { code, message: 'ok', data, timestamp: '2026-07-14T12:00:00' },
  }
}

function mockError(statusCode: number, code: ResponseCode, message: string) {
  return {
    statusCode,
    data: { code, message, data: null, timestamp: '2026-07-14T12:00:00' },
  }
}

async function captureApiError(promise: Promise<unknown>): Promise<ApiError> {
  return promise.then(
    () => { throw new Error('Expected request to reject') },
    (reason: unknown) => {
      expect(reason).toBeInstanceOf(ApiError)
      return reason as ApiError
    },
  )
}

describe('ApiError', () => {
  it('should create an ApiError with code and statusCode', () => {
    const err = new ApiError(40000, '参数错误', 400)
    expect(err).toBeInstanceOf(Error)
    expect(err.name).toBe('ApiError')
    expect(err.code).toBe(40000)
    expect(err.statusCode).toBe(400)
    expect(err.message).toBe('参数错误')
  })
})

describe('http.get', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    storageState.token = 'test-token'
    vi.mocked(getToken).mockImplementation(() => storageState.token)
  })

  afterEach(() => {
    const pinia = getActivePinia()
    if (pinia) useAuthStore(pinia).$dispose()
  })

  it('delivers invalidation events to the current listener only', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeSessionInvalidation(listener)

    publishSessionInvalidation({ code: 40100, token: 'test-token' })
    unsubscribe()
    publishSessionInvalidation({ code: 40301, token: 'test-token' })

    expect(listener).toHaveBeenCalledOnce()
    const [event] = listener.mock.calls[0]
    expect(event.code).toBe(40100)
    expect(event.token === 'test-token').toBe(true)
  })

  it('should resolve with data on success', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockSuccess({ id: 1 }))
    })
    const result = await http.get('/users')
    expect(result).toEqual({ id: 1 })
  })

  it('should resolve with data when backend returns numeric success code', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockSuccess({ accessToken: 'jwt-token' }, 0))
    })
    const result = await http.post('/auth/login', { email: 'admin@example.com' }, false)
    expect(result).toEqual({ accessToken: 'jwt-token' })
  })

  it('should append query params to URL', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockSuccess([]))
    })
    await http.get('/users', { page: 1, pageSize: 20 })
    const calledUrl = mockRequest.mock.calls[0][0].url
    expect(calledUrl).toContain('page=1')
    expect(calledUrl).toContain('pageSize=20')
  })

  it('should filter out undefined, null, and empty string params', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockSuccess([]))
    })
    await http.get('/users', { page: 1, keyword: undefined, status: null, name: '' })
    const calledUrl = mockRequest.mock.calls[0][0].url
    expect(calledUrl).toContain('page=1')
    expect(calledUrl).not.toContain('keyword')
    expect(calledUrl).not.toContain('status')
    expect(calledUrl).not.toContain('name')
  })

  it('should not append "?" when no params', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockSuccess([]))
    })
    await http.get('/users')
    const calledUrl = mockRequest.mock.calls[0][0].url
    expect(calledUrl).toBe('/api/v1/users')
  })

  it('should include Authorization header when auth is true and token exists', async () => {
    vi.mocked(getToken).mockReturnValue('my-token')
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockSuccess({}))
    })
    await http.get('/users')
    const header = mockRequest.mock.calls[0][0].header
    expect(header['Authorization']).toBe('Bearer my-token')
  })

  it('publishes the exact token captured while constructing Authorization', async () => {
    const listener = vi.fn()
    const unsubscribe = subscribeSessionInvalidation(listener)
    vi.mocked(getToken)
      .mockReturnValueOnce('request-token')
      .mockReturnValueOnce('replacement-token')
    mockRequest.mockImplementation((opts: any) => {
      expect(opts.header.Authorization).toBe('Bearer request-token')
      opts.success(mockError(401, 40100, '未登录'))
    })

    await expect(http.get('/users/me')).rejects.toThrow('未登录')

    const [event] = listener.mock.calls[0]
    expect(event.token === 'request-token').toBe(true)
    unsubscribe()
  })

  it('should not include Authorization header when auth is false', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockSuccess({}))
    })
    await http.get('/auth/login', undefined, false)
    const header = mockRequest.mock.calls[0][0].header
    expect(header['Authorization']).toBeUndefined()
  })

  it('should reject with ApiError when the backend code is nonzero', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(200, 40000, '参数错误'))
    })
    await expect(http.get('/users')).rejects.toThrow('参数错误')
  })

  it('should reject on 401 without mutating storage outside the auth store', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(401, 40100, '未登录'))
    })
    await expect(http.get('/users')).rejects.toThrow('未登录')
    expect(clearToken).not.toHaveBeenCalled()
  })

  it.each([
    [401, 40100],
    [200, 40100],
    [403, 40301],
  ] as const)('publishes session invalidation for protected response status %s code %s', async (status, code) => {
    const events: Array<number | string> = []
    const unsubscribe = subscribeSessionInvalidation((event) => events.push(event.code))
    mockRequest.mockImplementation((opts: any) => {
      expect(opts.header.Authorization).toBe('Bearer test-token')
      opts.success(mockError(status, code, '会话失效'))
    })

    await expect(http.get('/users/me')).rejects.toThrow()

    expect(events).toEqual([code])
    expect(getToken()).toBe('test-token')
    unsubscribe()
  })

  it('does not publish or clear the session for protected 40300', async () => {
    const listener = vi.fn()
    const unsubscribe = subscribeSessionInvalidation(listener)
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(403, 40300, '无权限'))
    })

    await expect(http.get('/users/me')).rejects.toThrow('无权限')

    expect(listener).not.toHaveBeenCalled()
    expect(getToken()).toBe('test-token')
    expect(clearToken).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('does not publish or clear the session for auth=false HTTP 401', async () => {
    const listener = vi.fn()
    const unsubscribe = subscribeSessionInvalidation(listener)
    mockRequest.mockImplementation((opts: any) => {
      expect(opts.header.Authorization).toBeUndefined()
      opts.success(mockError(401, 40100, '未登录'))
    })

    await expect(http.get('/public', undefined, false)).rejects.toThrow('未登录')

    expect(listener).not.toHaveBeenCalled()
    expect(getToken()).toBe('test-token')
    unsubscribe()
  })

  it.each([
    [401, 40100],
    [403, 40301],
  ] as const)('atomically invalidates the Pinia session after protected user API %s/%s', async (status, code) => {
    setActivePinia(createPinia())
    const store = useAuthStore()
    store.token = 'test-token'
    store.account = {
      userId: 'u1',
      role: 'USER',
      accountStatus: 'ACTIVE',
      rejectionReason: null,
      capabilities: ['profile'],
    }
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(status, code, '会话失效'))
    })

    await expect(userApi.getMyProfile()).rejects.toThrow()

    expect(store.isLoggedIn).toBe(false)
    expect(store.token).toBeNull()
    expect(store.account).toBeNull()
    expect(getToken()).toBeNull()
    store.$dispose()
  })

  it.each([
    [401, 40100],
    [403, 40301],
  ] as const)('keeps a completed token B session when an older token A request returns %s/%s', async (status, code) => {
    setActivePinia(createPinia())
    storageState.token = 'token-a'
    const store = useAuthStore()
    let completeOldRequest!: () => void
    let requestCount = 0
    mockRequest.mockImplementation((opts: any) => {
      requestCount++
      if (requestCount === 1) {
        expect(opts.header.Authorization).toBe('Bearer token-a')
        completeOldRequest = () => opts.success(mockError(status, code, '会话失效'))
        return
      }
      expect(opts.header.Authorization).toBe('Bearer token-b')
      opts.success(mockSuccess({
        userId: 'user-b',
        role: 'USER',
        accountStatus: 'ACTIVE',
        rejectionReason: null,
        capabilities: ['profile'],
      }))
    })

    const oldRequest = userApi.getMyProfile()
    storageState.token = 'token-b'
    store.token = 'token-b'
    store.account = {
      userId: 'user-b',
      role: 'USER',
      accountStatus: 'ACTIVE',
      rejectionReason: null,
      capabilities: ['profile'],
    }
    const navigation = { reLaunch: vi.fn(), showToast: vi.fn() }
    const scope = effectScope()
    const access = scope.run(() => useActivePageAccess(store, navigation))!
    await access.initialize(vi.fn())
    expect(access.accessState.value).toBe('active')
    completeOldRequest()

    await expect(oldRequest).rejects.toThrow('会话失效')
    expect(store.token === 'token-b').toBe(true)
    expect(store.account?.userId).toBe('user-b')
    expect(storageState.token === 'token-b').toBe(true)
    expect(store.sessionFailureCode).toBeNull()
    expect(access.accessState.value).toBe('active')
    expect(navigation.reLaunch).not.toHaveBeenCalled()
    scope.stop()
    store.$dispose()
  })

  it('synchronously denies an active page and clears token B when its request returns 40301', async () => {
    setActivePinia(createPinia())
    storageState.token = 'token-b'
    const store = useAuthStore()
    store.token = 'token-b'
    store.account = {
      userId: 'user-b',
      role: 'USER',
      accountStatus: 'ACTIVE',
      rejectionReason: null,
      capabilities: ['profile'],
    }
    let completeCurrentRequest!: () => void
    let requestCount = 0
    mockRequest.mockImplementation((opts: any) => {
      expect(opts.header.Authorization).toBe('Bearer token-b')
      requestCount++
      if (requestCount === 1) {
        opts.success(mockSuccess({
          userId: 'user-b',
          role: 'USER',
          accountStatus: 'ACTIVE',
          rejectionReason: null,
          capabilities: ['profile'],
        }))
        return
      }
      completeCurrentRequest = () => opts.success(mockError(403, 40301, '账号不可用'))
    })

    const navigation = { reLaunch: vi.fn(), showToast: vi.fn() }
    const scope = effectScope()
    const access = scope.run(() => useActivePageAccess(store, navigation))!
    await access.initialize(vi.fn())
    const currentRequest = userApi.getMyProfile()
    completeCurrentRequest()

    expect(access.accessState.value).toBe('denied')
    expect(navigation.reLaunch).toHaveBeenCalledWith({
      url: '/pages/auth/index?view=disabled',
    })
    await expect(currentRequest).rejects.toThrow('账号不可用')

    expect(store.token).toBeNull()
    expect(store.account).toBeNull()
    expect(storageState.token).toBeNull()
    expect(store.sessionFailureCode).toBe(40301)
    scope.stop()
    store.$dispose()
  })

  it('keeps the Pinia session after a protected user API 40300', async () => {
    setActivePinia(createPinia())
    const store = useAuthStore()
    store.token = 'test-token'
    store.account = {
      userId: 'u1',
      role: 'USER',
      accountStatus: 'ACTIVE',
      rejectionReason: null,
      capabilities: ['profile'],
    }
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(403, 40300, '无权限'))
    })

    await expect(userApi.getMyProfile()).rejects.toThrow('无权限')

    expect(store.isLoggedIn).toBe(true)
    expect(store.account?.userId).toBe('u1')
    expect(getToken()).toBe('test-token')
    store.$dispose()
  })

  it('keeps the Pinia session after an auth=false HTTP 401', async () => {
    setActivePinia(createPinia())
    const store = useAuthStore()
    store.token = 'test-token'
    store.account = {
      userId: 'u1',
      role: 'USER',
      accountStatus: 'ACTIVE',
      rejectionReason: null,
      capabilities: [],
    }
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(401, 40100, '未登录'))
    })

    await expect(http.get('/public', undefined, false)).rejects.toThrow('未登录')

    expect(store.isLoggedIn).toBe(true)
    expect(store.account?.userId).toBe('u1')
    expect(getToken()).toBe('test-token')
    store.$dispose()
  })

  it('routes a real store refresh 40301 through the ACTIVE guard to disabled', async () => {
    setActivePinia(createPinia())
    const store = useAuthStore()
    store.token = 'test-token'
    const reLaunch = vi.fn()
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(403, 40301, '账号不可用'))
    })

    const allowed = await guardActivePageAccess(store, {
      reLaunch,
      showToast: vi.fn(),
    })

    expect(allowed).toBe(false)
    expect(reLaunch).toHaveBeenCalledWith({ url: '/pages/auth/index?view=disabled' })
    expect(store.token).toBeNull()
    expect(store.account).toBeNull()
    store.$dispose()
  })

  it('keeps the existing token when a public request receives 401 without sending Authorization', async () => {
    vi.mocked(getToken).mockReturnValue('existing-token')
    mockRequest.mockImplementation((opts: any) => {
      expect(opts.header.Authorization).toBeUndefined()
      opts.success(mockError(401, 40100, '未登录'))
    })

    await expect(http.get('/public', undefined, false)).rejects.toThrow('未登录')

    expect(clearToken).not.toHaveBeenCalled()
  })

  it('does not clear token state when an authenticated request sent no Authorization header', async () => {
    vi.mocked(getToken).mockReturnValue(null)
    mockRequest.mockImplementation((opts: any) => {
      expect(opts.header.Authorization).toBeUndefined()
      opts.success(mockError(401, 40100, '未登录'))
    })

    await expect(http.get('/users')).rejects.toThrow('未登录')

    expect(clearToken).not.toHaveBeenCalled()
  })

  it('should reject on 403 with the backend response code', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(403, 40300, '无权限'))
    })
    await expect(http.get('/users')).rejects.toThrow('无权限')
  })

  it('should reject on 404 with the backend response code', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(404, 40400, '不存在'))
    })
    await expect(http.get('/users/123')).rejects.toThrow('不存在')
  })

  it('should reject on 409 with the backend response code', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(409, 40900, '冲突'))
    })
    await expect(http.post('/users', {})).rejects.toThrow('冲突')
  })

  it('should reject on 429 with the backend response code', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(429, 42900, '限流'))
    })
    await expect(http.get('/users')).rejects.toThrow('限流')
  })

  it('should preserve the backend validation code for 400', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(400, 40000, '参数错误'))
    })
    await expect(http.get('/users')).rejects.toThrow('参数错误')
  })

  it('should reject with default message when body is null', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success({ statusCode: 500, data: null })
    })
    await expect(http.get('/users')).rejects.toThrow(SAFE_RESPONSE_ERROR_MESSAGE)
  })

  it.each([
    ['a non-object body', `not-json ${PRIVATE_RESPONSE_FRAGMENT}`],
    ['an array body', [PRIVATE_RESPONSE_FRAGMENT]],
    ['a body without code', {
      message: PRIVATE_RESPONSE_FRAGMENT,
      data: null,
      timestamp: '2026-07-14T12:00:00',
    }],
    ['a body with an illegal code', {
      code: '40000',
      message: PRIVATE_RESPONSE_FRAGMENT,
      data: null,
      timestamp: '2026-07-14T12:00:00',
    }],
    ['a body without timestamp', {
      code: 40000,
      message: PRIVATE_RESPONSE_FRAGMENT,
      data: null,
    }],
  ])('rejects %s with a safe ApiError', async (_caseName, body) => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success({ statusCode: 200, data: body })
    })

    const error = await captureApiError(http.get<never>('/users'))

    expect(error).toMatchObject({
      code: 50000,
      statusCode: 200,
      message: SAFE_RESPONSE_ERROR_MESSAGE,
    })
    expect(error.message).not.toContain('internal.example')
    expect(error.message).not.toContain('secret-token')
  })

  it('should reject with NETWORK_ERROR on network failure', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.fail({ errMsg: 'request:fail https://internal.example/api/v1/users' })
    })
    const error = await http.get<never>('/users').catch((reason: unknown) => reason as ApiError)

    expect(error).toMatchObject({
      code: 'NETWORK_ERROR',
      statusCode: 0,
      message: '网络异常，请稍后重试',
    })
    expect(error.message).not.toContain('request:fail')
    expect(error.message).not.toContain('internal.example')
  })
})

describe('http.upload', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getToken).mockReturnValue('jwt-token')
  })

  it('uploads a file with only the authentication header and parses the response envelope', async () => {
    const uploaded = {
      id: 'asset-1',
      purpose: 'AVATAR',
      contentType: 'image/jpeg',
      sizeBytes: 1024,
      width: 320,
      height: 320,
    }
    mockUploadFile.mockImplementation((opts: any) => {
      expect(opts.header).toEqual({ Authorization: 'Bearer jwt-token' })
      opts.success({
        statusCode: 200,
        data: JSON.stringify(mockSuccess(uploaded).data),
      })
    })

    const result = await http.upload('/users/me/avatar', '/tmp/avatar.jpg')

    expect(result).toEqual(uploaded)
    expect(mockUploadFile).toHaveBeenCalledWith(expect.objectContaining({
      url: '/api/v1/users/me/avatar',
      filePath: '/tmp/avatar.jpg',
      name: 'file',
      header: { Authorization: 'Bearer jwt-token' },
    }))
  })

  it('passes form data without adding a JSON content type', async () => {
    mockUploadFile.mockImplementation((opts: any) => {
      opts.success({
        statusCode: 200,
        data: JSON.stringify(mockSuccess({ id: 'asset-1' }).data),
      })
    })

    await http.upload('/media', '/tmp/site.png', 'image', { purpose: 'SITE_IMAGE' })

    expect(mockUploadFile).toHaveBeenCalledWith(expect.objectContaining({
      name: 'image',
      formData: { purpose: 'SITE_IMAGE' },
      header: { Authorization: 'Bearer jwt-token' },
    }))
  })

  it('rejects a non-success business response with ApiError', async () => {
    mockUploadFile.mockImplementation((opts: any) => {
      opts.success({
        statusCode: 200,
        data: JSON.stringify(mockError(200, 40000, '头像格式不支持').data),
      })
    })

    await expect(http.upload('/users/me/avatar', '/tmp/avatar.txt')).rejects.toMatchObject({
      name: 'ApiError',
      code: 40000,
      statusCode: 200,
      message: '头像格式不支持',
    })
  })

  it('clears the token when an upload receives 401', async () => {
    const listener = vi.fn()
    const unsubscribe = subscribeSessionInvalidation(listener)
    mockUploadFile.mockImplementation((opts: any) => {
      opts.success({
        statusCode: 401,
        data: JSON.stringify(mockError(401, 40100, '登录状态已失效').data),
      })
    })

    await expect(http.upload('/users/me/avatar', '/tmp/avatar.jpg')).rejects.toThrow('登录状态已失效')
    expect(listener).toHaveBeenCalledOnce()
    const [event] = listener.mock.calls[0]
    expect(event.code).toBe(40100)
    expect(event.token === 'jwt-token').toBe(true)
    unsubscribe()
  })

  it('does not clear token state when an upload sent no Authorization header', async () => {
    vi.mocked(getToken).mockReturnValue(null)
    mockUploadFile.mockImplementation((opts: any) => {
      expect(opts.header.Authorization).toBeUndefined()
      opts.success({
        statusCode: 401,
        data: JSON.stringify(mockError(401, 40100, '未登录').data),
      })
    })

    await expect(http.upload('/users/me/avatar', '/tmp/avatar.jpg')).rejects.toThrow('未登录')

    expect(clearToken).not.toHaveBeenCalled()
  })

  it.each([
    ['malformed JSON', `{"code":40000,"message":"${PRIVATE_RESPONSE_FRAGMENT}`],
    ['a non-object JSON value', JSON.stringify([PRIVATE_RESPONSE_FRAGMENT])],
    ['an envelope without code', JSON.stringify({
      message: PRIVATE_RESPONSE_FRAGMENT,
      data: null,
      timestamp: '2026-07-14T12:00:00',
    })],
    ['an envelope with an illegal code', JSON.stringify({
      code: '40000',
      message: PRIVATE_RESPONSE_FRAGMENT,
      data: null,
      timestamp: '2026-07-14T12:00:00',
    })],
    ['an envelope without timestamp', JSON.stringify({
      code: 40000,
      message: PRIVATE_RESPONSE_FRAGMENT,
      data: null,
    })],
  ])('rejects %s with a safe ApiError', async (_caseName, responseData) => {
    mockUploadFile.mockImplementation((opts: any) => {
      opts.success({ statusCode: 200, data: responseData })
    })

    const error = await captureApiError(
      http.upload<never>('/users/me/avatar', '/tmp/avatar.jpg'),
    )

    expect(error).toMatchObject({
      code: 50000,
      statusCode: 200,
      message: SAFE_RESPONSE_ERROR_MESSAGE,
    })
    expect(error.message).not.toContain('internal.example')
    expect(error.message).not.toContain('secret-token')
  })

  it('converts upload transport failures to a safe ApiError without exposing errMsg', async () => {
    mockUploadFile.mockImplementation((opts: any) => {
      opts.fail({ errMsg: 'uploadFile:fail https://private-storage.example/avatar.jpg' })
    })

    const error = await http.upload<never>('/users/me/avatar', '/tmp/avatar.jpg')
      .catch((reason: unknown) => reason as ApiError)

    expect(error).toMatchObject({
      name: 'ApiError',
      code: 'NETWORK_ERROR',
      statusCode: 0,
      message: '网络异常，请稍后重试',
    })
    expect(error.message).not.toContain('uploadFile:fail')
    expect(error.message).not.toContain('private-storage.example')
  })
})

describe('http.post', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('should send POST request with data', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockSuccess({ id: 1 }))
    })
    const result = await http.post('/users', { name: 'test' })
    expect(result).toEqual({ id: 1 })
    expect(mockRequest.mock.calls[0][0].method).toBe('POST')
    expect(mockRequest.mock.calls[0][0].data).toEqual({ name: 'test' })
  })

  it('should send POST without auth when auth=false', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockSuccess(null))
    })
    await http.post('/auth/register', { email: 'a@b.com' }, false)
    const header = mockRequest.mock.calls[0][0].header
    expect(header['Authorization']).toBeUndefined()
  })

  it('models a void endpoint response as JSON null', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success({ statusCode: 200, data: voidResponseFixture })
    })

    const result: null = await http.post<void>('/users/me/deletion-request')

    expect(result).toBeNull()
  })
})

describe('http.put', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('should send PUT request with data', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockSuccess({ id: 1, name: 'updated' }))
    })
    const result = await http.put('/users/me', { name: 'updated' })
    expect(result).toEqual({ id: 1, name: 'updated' })
    expect(mockRequest.mock.calls[0][0].method).toBe('PUT')
  })
})

describe('http.patch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('should send PATCH request with data', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockSuccess({ id: 1 }))
    })
    const result = await http.patch('/users/me', { name: 'patched' })
    expect(result).toEqual({ id: 1 })
    expect(mockRequest.mock.calls[0][0].method).toBe('PATCH')
  })
})

describe('http.delete', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('should send DELETE request', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockSuccess(null))
    })
    await http.delete('/users/123')
    expect(mockRequest.mock.calls[0][0].method).toBe('DELETE')
  })
})
