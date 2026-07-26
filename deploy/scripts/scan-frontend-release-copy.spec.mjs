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

test('reports production prototype panels, placeholder maps and static numeric business badges', async () => {
  const sourceRoot = await createSourceRoot()
  await writeSource(sourceRoot, 'components/topnav.vue', [
    '<template>',
    '  <view>Tweaks 设计要点 高德底图加载后替换示意图</view>',
    '</template>',
    '<script setup lang="ts">',
    "const links = [{ text: '蹭饭地图', badge: '18' }]",
    "const modules = [{ stamp: '已授权', ready: false }]",
    '</script>',
    '',
  ].join('\n'))

  const result = await runScanner(sourceRoot)

  assert.equal(result.exitCode, 1)
  assert.equal(result.report.status, 'FAIL')
  assert.deepEqual(
    result.report.findings.map(({ term }) => term),
    [
      'Tweaks',
      '设计要点',
      '高德底图加载后替换示意图',
      'static-numeric-badge',
      'static-business-stamp',
      'static-readiness-flag',
    ],
  )
})

test('reports case-insensitive and decorated static numeric badges after the rule tightening', async () => {
  const sourceRoot = await createSourceRoot()
  // 收紧点（应命中）：badge 规则加 i 标志并容纳 '99+'、'18人' 等以数字开头的字符串字面量，
  // 这三种写法在收紧前都是等价绕过。
  await writeSource(sourceRoot, 'components/static-badges.ts', [
    'export const links = [',
    "  { text: '蹭饭地图', badge: '99+' },",
    "  { text: '同学录', Badge: 18 },",
    "  { text: '回忆墙', badge: '18人' },",
    ']',
    '',
  ].join('\n'))

  const result = await runScanner(sourceRoot)

  assert.equal(result.exitCode, 1)
  assert.equal(result.report.findingCount, 3)
  assert.deepEqual(
    result.report.findings.map(({ term, line }) => ({ term, line })),
    [
      { term: 'static-numeric-badge', line: 2 },
      { term: 'static-numeric-badge', line: 3 },
      { term: 'static-numeric-badge', line: 4 },
    ],
  )
})

test('stays silent on dynamic badges, runtime bindings and stamp or ready style hooks', async () => {
  const sourceRoot = await createSourceRoot()
  // 误报防线（不应命中）：动态绑定、布尔开关、模板插值和 CSS 样式钩子都是正常代码；
  // 其中 badge: true 与 .stamp::before 正对应当前生产源码里的真实写法，规则改动不得让它们变成命中。
  await writeSource(sourceRoot, 'components/dynamic-status.vue', [
    '<template>',
    '  <view :class="{ stamp: isAuthorized }">',
    '    <text class="badge">{{ unreadCount }}</text>',
    '  </view>',
    '</template>',
    '<script setup lang="ts">',
    'const nav = { badge: unreadCount, dot: true }',
    'const tabbar = { badge: true }',
    'const chip = { badge: `${unreadCount}` }',
    'const status = { stamp: stampLabel, ready: isLoaded }',
    '</script>',
    '<style scoped>',
    ".stamp::before { content: ''; width: 5px; }",
    '.badge { min-width: 32rpx; }',
    '</style>',
    '',
  ].join('\n'))

  const result = await runScanner(sourceRoot)

  assert.equal(result.exitCode, 0)
  assert.equal(result.report.findingCount, 0)
})

test('documents known equivalent bypasses the sentinels intentionally do not match', async () => {
  const sourceRoot = await createSourceRoot()
  // 已知绕过的文档化（AGENTS.md §8.1 规则 6）：
  // 1. stamp 是历史样式哨兵，只匹配两个历史字面量；扩展文案不命中——「欢迎约饭」本身是合法
  //    业务文案（生产中的 label/placeholder），放宽匹配会引入误报，保持现状；
  // 2. ready 是历史样式哨兵，只匹配冒号字面量；`ready = true` 赋值形式不命中——赋值是常规
  //    运行时状态写法，收紧会大面积误报，保持现状；
  // 3. badge 收紧后，模板插值等价形式（`${18}`）仍不命中——继续收紧无法与动态插值区分。
  await writeSource(sourceRoot, 'components/known-bypass.ts', [
    "export const stampCard = { stamp: '欢迎约饭啦' }",
    'export let ready = false',
    'ready = true',
    'export const chip = { badge: `${18}` }',
    '',
  ].join('\n'))

  const result = await runScanner(sourceRoot)

  assert.equal(result.exitCode, 0)
  assert.equal(result.report.findingCount, 0)
})

test('keeps flagging literal readiness flags even inside reactive runtime state', async () => {
  const sourceRoot = await createSourceRoot()
  // 已知误报面（应命中，属于已接受的哨兵边界）：ready 哨兵按字面量匹配，无法区分
  // 「可变运行时状态的初始值」与「静态展示配置」，reactive({ ready: false }) 也会命中。
  // 生产源码当前无此写法；若确需该运行时状态，应改用 isReady/loaded 等命名，
  // 或由维护者显式调整规则，不得静默放宽哨兵。
  await writeSource(sourceRoot, 'stores/runtime-state.ts', [
    "import { reactive } from 'vue'",
    'export const state = reactive({ ready: false })',
    '',
  ].join('\n'))

  const result = await runScanner(sourceRoot)

  assert.equal(result.exitCode, 1)
  assert.deepEqual(result.report.findings.map(({ term }) => term), ['static-readiness-flag'])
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
