// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveApiProxyTarget } from './vite.config'

const relevantEnvironmentNames = ['API_PROXY_TARGET', 'VITE_API_PROXY_TARGET'] as const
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
