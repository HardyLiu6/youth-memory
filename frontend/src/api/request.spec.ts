import { describe, it, expect, vi, beforeEach } from 'vitest'
import { http, ApiError } from './request'
import { getToken, clearToken } from '@/utils'
import type { ResponseCode } from '@/types'

// Mock uni.request
const mockRequest = vi.fn()
;(globalThis as any).uni = {
  request: mockRequest,
  getStorageSync: vi.fn(() => ''),
  setStorageSync: vi.fn(),
  removeStorageSync: vi.fn(),
  getSystemInfoSync: () => ({ statusBarHeight: 0 }),
}

// Mock storage utils
vi.mock('@/utils', () => ({
  getToken: vi.fn(() => 'test-token'),
  clearToken: vi.fn(),
  setToken: vi.fn(),
  isTokenExpired: vi.fn(() => false),
  getStatusBarHeight: vi.fn(() => 0),
  getNavBarHeight: vi.fn(() => 44),
}))

// Stub import.meta.env
vi.stubEnv('VITE_API_BASE_URL', '/api/v1')

function mockSuccess(data: unknown, code: ResponseCode = 'OK') {
  return {
    statusCode: 200,
    data: { code, message: 'ok', data },
  }
}

function mockError(statusCode: number, code: string, message: string) {
  return {
    statusCode,
    data: { code, message, data: null },
  }
}

describe('ApiError', () => {
  it('should create an ApiError with code and statusCode', () => {
    const err = new ApiError('VALIDATION_ERROR', '参数错误', 400)
    expect(err).toBeInstanceOf(Error)
    expect(err.name).toBe('ApiError')
    expect(err.code).toBe('VALIDATION_ERROR')
    expect(err.statusCode).toBe(400)
    expect(err.message).toBe('参数错误')
  })
})

describe('http.get', () => {
  beforeEach(() => {
    vi.clearAllMocks()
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

  it('should not include Authorization header when auth is false', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockSuccess({}))
    })
    await http.get('/auth/login', undefined, false)
    const header = mockRequest.mock.calls[0][0].header
    expect(header['Authorization']).toBeUndefined()
  })

  it('should reject with ApiError when body code is not OK', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(200, 'VALIDATION_ERROR', '参数错误'))
    })
    await expect(http.get('/users')).rejects.toThrow('参数错误')
  })

  it('should clear token and reject on 401', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(401, 'UNAUTHENTICATED', '未登录'))
    })
    await expect(http.get('/users')).rejects.toThrow('未登录')
    expect(clearToken).toHaveBeenCalled()
  })

  it('should reject on 403 with FORBIDDEN code', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(403, 'FORBIDDEN', '无权限'))
    })
    await expect(http.get('/users')).rejects.toThrow('无权限')
  })

  it('should reject on 404 with RESOURCE_NOT_FOUND code', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(404, 'RESOURCE_NOT_FOUND', '不存在'))
    })
    await expect(http.get('/users/123')).rejects.toThrow('不存在')
  })

  it('should reject on 409 with CONFLICT code', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(409, 'CONFLICT', '冲突'))
    })
    await expect(http.post('/users', {})).rejects.toThrow('冲突')
  })

  it('should reject on 429 with RATE_LIMITED code', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(429, 'RATE_LIMITED', '限流'))
    })
    await expect(http.get('/users')).rejects.toThrow('限流')
  })

  it('should use VALIDATION_ERROR for other status codes', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success(mockError(400, 'VALIDATION_ERROR', '参数错误'))
    })
    await expect(http.get('/users')).rejects.toThrow('参数错误')
  })

  it('should reject with default message when body is null', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.success({ statusCode: 500, data: null })
    })
    await expect(http.get('/users')).rejects.toThrow('请求失败')
  })

  it('should reject with RATE_LIMITED on network failure', async () => {
    mockRequest.mockImplementation((opts: any) => {
      opts.fail({ errMsg: 'request:fail' })
    })
    await expect(http.get('/users')).rejects.toThrow('网络异常')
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
