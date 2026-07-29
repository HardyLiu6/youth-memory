// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import viteConfig, { resolveApiProxyTarget } from './vite.config'

const relevantEnvironmentNames = [
  'API_PROXY_TARGET',
  'VITE_API_PROXY_TARGET',
  'AMAP_SECURITY_CODE',
] as const
const originalEnvironment = new Map<string, string | undefined>()
let fixtureDirectory = ''

beforeEach(() => {
  for (const name of relevantEnvironmentNames) {
    originalEnvironment.set(name, process.env[name])
    delete process.env[name]
  }
  fixtureDirectory = mkdtempSync(join(tmpdir(), 'youth-memory-vite-proxy-'))
  writeFileSync(
    join(fixtureDirectory, '.env.proxy-test'),
    'API_PROXY_TARGET=http://mode-file.example.test:19090\n',
  )
  writeFileSync(
    join(fixtureDirectory, '.env.legacy-proxy-test'),
    'VITE_API_PROXY_TARGET=http://legacy-mode-file.example.test:49090\n',
  )
})

afterEach(() => {
  rmSync(fixtureDirectory, { recursive: true, force: true })
  for (const name of relevantEnvironmentNames) {
    const value = originalEnvironment.get(name)
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
  originalEnvironment.clear()
})

describe('resolveApiProxyTarget', () => {
  it('loads API_PROXY_TARGET from the mode file and lets the shell override it', () => {
    expect(resolveApiProxyTarget('proxy-test', fixtureDirectory, {}))
      .toBe('http://mode-file.example.test:19090')
    expect(resolveApiProxyTarget('proxy-test', fixtureDirectory, {
      API_PROXY_TARGET: 'http://shell.example.test:29090',
    })).toBe('http://shell.example.test:29090')
    expect(resolveApiProxyTarget('proxy-test', fixtureDirectory, {
      VITE_API_PROXY_TARGET: 'http://legacy-shell.example.test:39090',
    })).toBe('http://mode-file.example.test:19090')
    expect(resolveApiProxyTarget('legacy-proxy-test', fixtureDirectory, {}))
      .toBe('http://legacy-mode-file.example.test:49090')
    expect(resolveApiProxyTarget('missing-proxy-test', fixtureDirectory, {}))
      .toBe('http://127.0.0.1:8080')
  })
})

async function resolveDevelopmentServerConfig() {
  if (typeof viteConfig !== 'function') throw new Error('Vite config factory is unavailable')
  const config = await viteConfig({
    command: 'serve',
    mode: 'test',
    isSsrBuild: false,
    isPreview: false,
  })
  return config.server?.proxy as Record<string, {
    target?: string,
    changeOrigin?: boolean,
    rewrite?: (path: string) => string,
    bypass?: (
      request: { method?: string, url?: string },
      response?: {
        statusCode: number,
        writableEnded?: boolean,
        setHeader: (name: string, value: string) => void,
        end: (body?: string) => void,
      },
    ) => unknown,
  }>
}

describe('AMap development proxy', () => {
  it('routes style and REST requests to their dedicated AMap upstreams', async () => {
    process.env.AMAP_SECURITY_CODE = 'server-side-test-code'
    const proxy = await resolveDevelopmentServerConfig()

    expect(proxy['/_AMapService/v4/map/styles']).toMatchObject({
      target: 'https://webapi.amap.com',
      changeOrigin: true,
    })
    expect(proxy['/_AMapService/']).toMatchObject({
      target: 'https://restapi.amap.com',
      changeOrigin: true,
    })
  })

  it('removes the service prefix and injects the server-side security code', async () => {
    process.env.AMAP_SECURITY_CODE = 'server-side-test-code'
    const proxy = await resolveDevelopmentServerConfig()
    const styleRewrite = proxy['/_AMapService/v4/map/styles']?.rewrite
    const restRewrite = proxy['/_AMapService/']?.rewrite

    expect(styleRewrite).toBeTypeOf('function')
    expect(restRewrite).toBeTypeOf('function')
    if (!styleRewrite || !restRewrite) return

    const styleUrl = new URL(
      styleRewrite('/_AMapService/v4/map/styles?styleid=fresh&jscode=client-value'),
      'https://webapi.amap.com',
    )
    const restUrl = new URL(
      restRewrite('/_AMapService/v3/geocode/regeo?location=1,2'),
      'https://restapi.amap.com',
    )

    expect(styleUrl.pathname).toBe('/v4/map/styles')
    expect(styleUrl.searchParams.get('styleid')).toBe('fresh')
    expect(styleUrl.searchParams.get('jscode')).toBe('server-side-test-code')
    expect(restUrl.pathname).toBe('/v3/geocode/regeo')
    expect(restUrl.searchParams.get('location')).toBe('1,2')
    expect(restUrl.searchParams.get('jscode')).toBe('server-side-test-code')
  })

  it.each([
    ['missing', undefined],
    ['too short', 'short'],
    ['query delimiter', 'server-code&admin=true'],
    ['whitespace padded', ' server-side-test-code '],
  ])('does not register AMap routes when the server-side security code is %s', async (_name, securityCode) => {
    if (securityCode !== undefined) process.env.AMAP_SECURITY_CODE = securityCode
    const proxy = await resolveDevelopmentServerConfig()

    expect(proxy['/_AMapService/v4/map/styles']).toBeUndefined()
    expect(proxy['/_AMapService/']).toBeUndefined()
  })

  it('allows only GET and HEAD through the AMap proxy', async () => {
    process.env.AMAP_SECURITY_CODE = 'server-side-test-code'
    const proxy = await resolveDevelopmentServerConfig()
    const bypass = proxy['/_AMapService/']?.bypass
    const headers = new Map<string, string>()
    const response = {
      statusCode: 200,
      writableEnded: false,
      setHeader(name: string, value: string) {
        headers.set(name, value)
      },
      end() {
        this.writableEnded = true
      },
    }

    expect(bypass).toBeTypeOf('function')
    if (!bypass) return
    expect(bypass({ method: 'GET', url: '/_AMapService/v3/config/district' }, response))
      .toBeUndefined()
    expect(bypass({ method: 'HEAD', url: '/_AMapService/v3/config/district' }, response))
      .toBeUndefined()
    expect(response.writableEnded).toBe(false)

    expect(bypass({ method: 'POST', url: '/_AMapService/v3/config/district' }, response))
      .toBe('/_AMapService/v3/config/district')
    expect(response.statusCode).toBe(405)
    expect(headers.get('Allow')).toBe('GET, HEAD')
    expect(response.writableEnded).toBe(true)
  })
})

describe('E2E web server environment', () => {
  it('derives the strict local web server URL and command from a dynamic E2E port', async () => {
    const configModule = await import('./playwright.e2e.config') as Record<string, unknown>
    const resolver = configModule.resolveE2EWebServer

    expect(resolver).toBeTypeOf('function')
    if (typeof resolver !== 'function') return
    const resolved = resolver('http://127.0.0.1:43174') as {
      baseURL: string
      command: string
    }

    expect(resolved.baseURL).toBe('http://127.0.0.1:43174')
    expect(resolved.command).toContain('--host 127.0.0.1')
    expect(resolved.command).toContain('--port 43174')
    expect(resolved.command).toContain('--strictPort')
  })

  it('rejects remote, credential-bearing and non-origin E2E base URLs', async () => {
    const configModule = await import('./playwright.e2e.config') as Record<string, unknown>
    const resolver = configModule.resolveE2EWebServer

    expect(resolver).toBeTypeOf('function')
    if (typeof resolver !== 'function') return
    for (const candidate of [
      'https://127.0.0.1:43174',
      'http://example.com:43174',
      'http://user:password@127.0.0.1:43174',
      'http://127.0.0.1:43174/path',
      'http://127.0.0.1:43174?query=1',
      'http://127.0.0.1:43174#fragment',
      'http://127.0.0.1',
      'http://127.0.0.1:0',
      'http://127.0.0.1:65536',
    ]) expect(() => resolver(candidate)).toThrow(/loopback|base URL|port/i)
  })

  it('removes Playwright control secrets while inheriting the API proxy target', async () => {
    const configModule = await import('./playwright.e2e.config') as Record<string, unknown>
    const command = configModule.E2E_WEB_SERVER_COMMAND

    expect(command).toBeTypeOf('string')
    if (typeof command !== 'string') return

    for (const name of [
      'E2E_ADMIN_EMAIL',
      'E2E_ADMIN_PASSWORD',
      'E2E_MAILPIT_URL',
      'E2E_BASE_URL',
    ]) {
      expect(command).toContain(`-u ${name}`)
    }
    expect(command).not.toContain('API_PROXY_TARGET')
    expect(command).toContain('pnpm exec uni')
  })

  it('keeps one tracked frontend environment template and no mode defaults', () => {
    const environmentTemplate = readFileSync(
      join(import.meta.dirname, '.env.example'),
      'utf8',
    )

    expect(environmentTemplate).toContain('VITE_API_BASE_URL=/api/v1')
    expect(environmentTemplate).toContain('VITE_AMAP_WEB_KEY=')
    expect(environmentTemplate).toContain('AMAP_SECURITY_CODE=')
    expect(environmentTemplate).not.toContain('VITE_USE_MOCK')
    expect(environmentTemplate).not.toContain('mock 数据演示')
    expect(existsSync(join(import.meta.dirname, '.env.development'))).toBe(false)
    expect(existsSync(join(import.meta.dirname, '.env.production'))).toBe(false)
  })

  it('keeps production AMap public configuration out of the root build environment', () => {
    const rootEnvironmentExample = readFileSync(
      join(import.meta.dirname, '..', '.env.example'),
      'utf8',
    )

    expect(rootEnvironmentExample).not.toContain('VITE_AMAP_WEB_KEY')
  })
})
