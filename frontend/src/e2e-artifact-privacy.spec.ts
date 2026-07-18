// @vitest-environment node

import { describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

describe('real E2E artifact privacy guard', () => {
  it('blocks Playwright error context before a failure can persist a sentinel', () => {
    const fixture = mkdtempSync(join(tmpdir(), 'youth-memory-e2e-guard-'))
    const protectedPath = join(fixture, '.playwright', 'e2e-results', 'failed-case', 'error-context.md')
    const allowedPath = join(fixture, '.playwright', 'e2e-results', 'allowed.txt')
    const guardPath = join(import.meta.dirname, '..', 'scripts', 'playwright-error-context-guard.mjs')
    const sentinel = 'SHOULD_NOT_REACH_DISK'
    const child = [
      "import { mkdir, writeFile } from 'node:fs/promises'",
      "import { dirname } from 'node:path'",
      'const [protectedPath, allowedPath, sentinel] = process.argv.slice(1)',
      'await mkdir(dirname(protectedPath), { recursive: true })',
      'await writeFile(protectedPath, sentinel)',
      "await writeFile(allowedPath, 'allowed')",
      'process.exitCode = 17',
    ].join(';')

    try {
      const result = spawnSync(process.execPath, ['--import', guardPath, '-e', child,
        protectedPath, allowedPath, sentinel], {
        env: { ...process.env, YOUTH_MEMORY_E2E_ARTIFACT_GUARD: '1' },
        encoding: 'utf8',
      })

      expect(result.status).toBe(17)
      expect(existsSync(protectedPath)).toBe(false)
      expect(readFileSync(allowedPath, 'utf8')).toBe('allowed')
      const persisted = readdirSync(fixture, { recursive: true, encoding: 'utf8' })
        .filter(entry => !entry.endsWith('allowed.txt'))
        .map(entry => join(fixture, entry))
        .filter(path => existsSync(path) && !path.endsWith('error-context.md'))
        .filter(path => {
          try { return readFileSync(path, 'utf8').includes(sentinel) } catch { return false }
        })
      expect(persisted).toEqual([])
    } finally {
      rmSync(fixture, { recursive: true, force: true })
    }
  })

  it('applies the same guard to release-smoke failures', () => {
    const fixture = mkdtempSync(join(tmpdir(), 'youth-memory-release-guard-'))
    const protectedPath = join(fixture, '.playwright', 'release-results', 'failed-case', 'error-context.md')
    const guardPath = join(import.meta.dirname, '..', 'scripts', 'playwright-error-context-guard.mjs')
    const child = [
      "import { mkdir, writeFile } from 'node:fs/promises'",
      "import { dirname } from 'node:path'",
      'const [protectedPath] = process.argv.slice(1)',
      'await mkdir(dirname(protectedPath), { recursive: true })',
      "await writeFile(protectedPath, 'RELEASE_SECRET_SENTINEL')",
    ].join(';')

    try {
      const result = spawnSync(process.execPath, ['--import', guardPath, '-e', child, protectedPath], {
        env: { ...process.env, YOUTH_MEMORY_E2E_ARTIFACT_GUARD: '1' },
        encoding: 'utf8',
      })
      expect(result.status).toBe(0)
      expect(existsSync(protectedPath)).toBe(false)
    } finally {
      rmSync(fixture, { recursive: true, force: true })
    }
  })

  it('pins the audited Playwright version and routes real E2E through the guarded runner', () => {
    const packageJson = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8')) as {
      scripts: Record<string, string>
      devDependencies: Record<string, string>
    }

    expect(packageJson.devDependencies['@playwright/test']).toBe('1.61.1')
    expect(packageJson.scripts['test:e2e']).toBe('node scripts/run-real-e2e.mjs')
  })
})
