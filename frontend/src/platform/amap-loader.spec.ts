import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

async function importLoader() {
  vi.resetModules()
  return import('./amap-loader')
}

function interceptAmapScript(onScript: (script: HTMLScriptElement) => void) {
  const appendChild = document.head.appendChild.bind(document.head)
  return vi.spyOn(document.head, 'appendChild').mockImplementation((node: Node) => {
    const result = appendChild(node)
    if (node instanceof HTMLScriptElement) onScript(node)
    return result
  })
}

function completeAmapLoad(script: HTMLScriptElement) {
  const callbacks = new URL(script.src).searchParams.getAll('callback')
  const callback = callbacks.at(-1)
  ;(window as any).AMap = { plugin: vi.fn() }
  if (callback) (window as any)[callback]?.()
}

describe('AMap SDK runtime configuration', () => {
  beforeEach(() => {
    document.head.innerHTML = ''
    delete (window as any).AMap
    delete (window as any)._AMapSecurityConfig
    delete (window as any).__YM_RUNTIME_CONFIG__
    vi.stubEnv('VITE_AMAP_WEB_KEY', 'development-web-key')
  })

  afterEach(() => {
    delete (window as any).AMap
    delete (window as any)._AMapSecurityConfig
    delete (window as any).__YM_RUNTIME_CONFIG__
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('does not load AMap when runtime configuration disables it', async () => {
    ;(window as any).__YM_RUNTIME_CONFIG__ = {
      amapEnabled: false,
      amapWebKey: '',
      amapServiceHost: '/_AMapService',
    }
    const appendSpy = interceptAmapScript((script) => {
      script.onerror?.(new Event('error'))
    })
    const { loadAmapSdk } = await importLoader()

    await expect(loadAmapSdk()).rejects.toThrow('高德地图未启用')
    expect(appendSpy).not.toHaveBeenCalled()
  })

  it('rejects an empty runtime key without falling back to the development key', async () => {
    ;(window as any).__YM_RUNTIME_CONFIG__ = {
      amapEnabled: true,
      amapWebKey: '   ',
      amapServiceHost: '/_AMapService',
    }
    const appendSpy = interceptAmapScript((script) => {
      script.onerror?.(new Event('error'))
    })
    const { loadAmapSdk } = await importLoader()

    await expect(loadAmapSdk()).rejects.toThrow('高德地图运行时配置无效')
    expect(appendSpy).not.toHaveBeenCalled()
  })

  it('prefers runtime key and service host over development variables', async () => {
    ;(window as any).__YM_RUNTIME_CONFIG__ = {
      amapEnabled: true,
      amapWebKey: 'runtime-web-key',
      amapServiceHost: '/_AMapService',
    }
    let loadedScript: HTMLScriptElement | undefined
    interceptAmapScript((script) => {
      loadedScript = script
      completeAmapLoad(script)
    })
    const { loadAmapSdk } = await importLoader()

    await loadAmapSdk()

    expect(new URL(loadedScript!.src).searchParams.get('key')).toBe('runtime-web-key')
    expect(window._AMapSecurityConfig).toEqual({
      serviceHost: '/_AMapService',
    })
  })

  it('sets only serviceHost and never exposes a securityJsCode field', async () => {
    ;(window as any).__YM_RUNTIME_CONFIG__ = {
      amapEnabled: true,
      amapWebKey: 'runtime-web-key',
      amapServiceHost: '/_AMapService',
    }
    interceptAmapScript(completeAmapLoad)
    const { loadAmapSdk } = await importLoader()

    await loadAmapSdk()

    expect(window._AMapSecurityConfig).toEqual({
      serviceHost: '/_AMapService',
    })
    expect(window._AMapSecurityConfig).not.toHaveProperty('securityJsCode')
  })

  it.each([
    ['null', null],
    ['array', []],
    ['string', 'enabled'],
    ['non-boolean enabled flag', {
      amapEnabled: 'true',
      amapWebKey: 'runtime-web-key',
      amapServiceHost: '/_AMapService',
    }],
    ['non-string key', {
      amapEnabled: true,
      amapWebKey: 42,
      amapServiceHost: '/_AMapService',
    }],
    ['query-injecting key', {
      amapEnabled: true,
      amapWebKey: 'runtime-key&callback=attacker',
      amapServiceHost: '/_AMapService',
    }],
    ['absolute service host', {
      amapEnabled: true,
      amapWebKey: 'runtime-web-key',
      amapServiceHost: 'https://attacker.example/_AMapService',
    }],
    ['protocol-relative service host', {
      amapEnabled: true,
      amapWebKey: 'runtime-web-key',
      amapServiceHost: '//attacker.example/_AMapService',
    }],
    ['different same-origin path', {
      amapEnabled: true,
      amapWebKey: 'runtime-web-key',
      amapServiceHost: '/api/_AMapService',
    }],
    ['nested service path', {
      amapEnabled: true,
      amapWebKey: 'runtime-web-key',
      amapServiceHost: '/_AMapService/attacker',
    }],
    ['non-string service host', {
      amapEnabled: true,
      amapWebKey: 'runtime-web-key',
      amapServiceHost: 7,
    }],
  ])('rejects malformed runtime configuration: %s', async (_name, runtimeConfig) => {
    ;(window as any).__YM_RUNTIME_CONFIG__ = runtimeConfig
    const appendSpy = interceptAmapScript(completeAmapLoad)
    const { loadAmapSdk } = await importLoader()

    let loadPromise: Promise<unknown> | undefined
    expect(() => {
      loadPromise = loadAmapSdk()
    }).not.toThrow()
    await expect(loadPromise).rejects.toThrow('高德地图运行时配置无效')
    expect(appendSpy).not.toHaveBeenCalled()
  })

  it('falls back in development to the public Web Key and same-origin service proxy', async () => {
    let loadedScript: HTMLScriptElement | undefined
    interceptAmapScript((script) => {
      loadedScript = script
      completeAmapLoad(script)
    })
    const { loadAmapSdk } = await importLoader()

    await loadAmapSdk()

    expect(new URL(loadedScript!.src).searchParams.get('key')).toBe('development-web-key')
    expect(window._AMapSecurityConfig).toEqual({
      serviceHost: '/_AMapService',
    })
  })
})
