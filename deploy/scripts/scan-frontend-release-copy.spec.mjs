import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import { pathToFileURL } from 'node:url'

const script = path.join(import.meta.dirname, 'scan-frontend-release-copy.mjs')
const scanner = await import(`${pathToFileURL(script)}?test-suite`)
const temporaryPaths = new Set()

after(async () => {
  await Promise.all([...temporaryPaths].map((entry) => rm(entry, { recursive: true, force: true })))
})

test('reports release-blocking engineering copy in production Vue and TypeScript sources', async () => {
  const sourceRoot = await createSourceRoot()
  await writeSource(sourceRoot, 'pages/index.vue', [
    '<template>',
    '  <view>当前为 mock fallback，正在联调调试，后端未就绪</view>',
    '</template>',
    '<script setup lang="ts">',
    '// 示意数据（待接入后端）',
    "const notice = '后端接通后再开放'",
    '</script>',
    '',
  ].join('\n'))

  const result = await runScanner(sourceRoot)

  assert.equal(result.exitCode, 1)
  assert.equal(result.report.status, 'FAIL')
  assert.equal(result.report.findingCount, 8)
  assert.deepEqual(
    result.report.findings.map(({ term }) => term),
    ['mock', 'fallback', '联调', '调试', '后端未就绪', '示意数据', '待接入后端', '后端接通后'],
  )
  assert.ok(result.report.findings.every(({ file }) => file === 'pages/index.vue'))
  assert.ok(result.report.findings.every(({ excerpt }) => excerpt.length <= 160))
})

test('excludes spec files and test directories while scanning only Vue and TypeScript files', async () => {
  const sourceRoot = await createSourceRoot()
  await Promise.all([
    writeSource(sourceRoot, 'pages/index.spec.ts', "const copy = '待接入后端'\n"),
    writeSource(sourceRoot, 'pages/index.test.ts', "const copy = 'mock fallback'\n"),
    writeSource(sourceRoot, 'tests/helper.ts', "export const copy = '联调调试'\n"),
    writeSource(sourceRoot, '__tests__/helper.vue', '<template>后端未就绪</template>\n'),
    writeSource(sourceRoot, 'pages/notes.md', '示意数据\n'),
    writeSource(sourceRoot, 'pages/index.ts', [
      '// Resolve the stable fallback chain; 是否输出调试日志。',
      'export function choose(fallback: string) { return fallback }',
      "export const technicalAttribute = 'data-focus-fallback-card'",
      "export const title = '青春档案馆'",
      '',
    ].join('\n')),
  ])

  const result = await runScanner(sourceRoot)

  assert.equal(result.exitCode, 0)
  assert.deepEqual(result.report, {
    status: 'PASS',
    sourceRoot: path.resolve(sourceRoot),
    scannedFileCount: 1,
    findingCount: 0,
    findings: [],
  })
})

test('fails closed with structured JSON when the source root cannot be scanned', async () => {
  const missingRoot = path.join(os.tmpdir(), `ym-missing-release-copy-${crypto.randomUUID()}`)
  const result = await runScanner(missingRoot)

  assert.equal(result.exitCode, 2)
  assert.deepEqual(result.report, {
    status: 'ERROR',
    sourceRoot: path.resolve(missingRoot),
    scannedFileCount: 0,
    findingCount: 0,
    findings: [],
    error: 'source-root-unreadable',
  })
})

async function createSourceRoot() {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ym-release-copy-'))
  temporaryPaths.add(directory)
  return directory
}

async function writeSource(root, relativePath, content) {
  const target = path.join(root, relativePath)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, content, 'utf8')
}

async function runScanner(sourceRoot) {
  let stdout = ''
  const exitCode = await scanner.runCli([sourceRoot], (chunk) => {
    stdout += chunk
  })
  return { exitCode, report: JSON.parse(stdout) }
}
