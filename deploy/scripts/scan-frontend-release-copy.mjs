#!/usr/bin/env node

import { readFile, readdir, stat } from 'node:fs/promises'
import path from 'node:path'

const DEFAULT_SOURCE_ROOT = path.resolve(import.meta.dirname, '..', '..', 'frontend', 'src')
const SOURCE_EXTENSIONS = new Set(['.ts', '.vue'])
const EXCLUDED_DIRECTORIES = new Set(['__tests__', 'test', 'tests'])
const EXCLUDED_FILE_PATTERN = /\.(?:spec|test)\.(?:ts|vue)$/u
const ALWAYS_FORBIDDEN = [
  'VITE_USE_MOCK',
  'mock-data',
  'FALLBACK_',
  '待实现',
  '示意数据',
  '待接入后端',
  '后端未就绪',
  '后端接通后',
  '已使用演示数据',
  'Tweaks',
  '设计要点',
  '高德底图加载后替换示意图',
]
const USER_COPY_FORBIDDEN = ['mock', 'fallback', '联调', '调试']
// 以下三条静态正则是补充防线（AGENTS.md §8.1 规则 6），只针对历史原型代码中确凿出现过的写法，
// 不能代替组件行为测试；每条规则的误报与等价绕过边界见 scan-frontend-release-copy.spec.mjs。
// 静态数字徽标：忽略大小写，并容纳 '99+'、'18人' 等以数字开头的字符串字面量；
// 动态绑定（badge: unreadCount）、布尔开关（badge: true）与模板插值（`${count}`）不命中。
const STATIC_NUMERIC_BADGE_PATTERN = /\bbadge\s*:\s*(?:(['"`])\d+[^'"`\n]*\1|\d+)(?![\w.])/giu
// 历史样式哨兵：只匹配原型代码中出现过的两个固定状态戳字面量；扩展文案（如「欢迎约饭啦」）
// 属于已知绕过——「欢迎约饭」本身是合法业务文案（label/placeholder 场景），放宽匹配会误伤，保持现状。
const STATIC_BUSINESS_STAMP_PATTERN = /\bstamp\s*:\s*(['"`])(?:欢迎约饭|已授权)\1/gu
// 历史样式哨兵：按 `ready: true/false` 冒号字面量匹配；`ready = true` 赋值形式属于已知绕过；
// reactive({ ready: false }) 的运行时初始值也会命中，属于已知误报面（生产源码当前无此写法，见 spec）。
const STATIC_READINESS_FLAG_PATTERN = /\bready\s*:\s*(?:true|false)\b/gu

/**
 * Scan production Vue and TypeScript sources for release-blocking engineering copy.
 *
 * @param {string} sourceRoot source directory to scan
 * @returns {Promise<object>} structured scan report
 */
export async function scanFrontendReleaseCopy(sourceRoot = DEFAULT_SOURCE_ROOT) {
  const absoluteRoot = path.resolve(sourceRoot)
  const rootStat = await stat(absoluteRoot)
  if (!rootStat.isDirectory()) throw new Error('source-root-unreadable')

  const files = await collectSourceFiles(absoluteRoot)
  const findings = []
  for (const file of files) {
    const source = await readFile(file, 'utf8')
    findings.push(...scanSource(source, path.relative(absoluteRoot, file).split(path.sep).join('/'), file))
  }
  findings.sort(compareFindings)

  return {
    status: findings.length === 0 ? 'PASS' : 'FAIL',
    sourceRoot: absoluteRoot,
    scannedFileCount: files.length,
    findingCount: findings.length,
    findings,
  }
}

async function collectSourceFiles(root) {
  const files = []
  await visit(root)
  return files.sort()

  async function visit(directory) {
    const entries = await readdir(directory, { withFileTypes: true })
    entries.sort((left, right) => left.name.localeCompare(right.name))
    for (const entry of entries) {
      const target = path.join(directory, entry.name)
      if (entry.isDirectory()) {
        if (!EXCLUDED_DIRECTORIES.has(entry.name)) await visit(target)
      } else if (
        entry.isFile()
        && SOURCE_EXTENSIONS.has(path.extname(entry.name))
        && !EXCLUDED_FILE_PATTERN.test(entry.name)
      ) {
        files.push(target)
      }
    }
  }
}

function scanSource(source, relativeFile, absoluteFile) {
  const lineStarts = buildLineStarts(source)
  const findings = new Map()

  for (const term of ALWAYS_FORBIDDEN) {
    addTermMatches({ source, term, rangeStart: 0, rangeEnd: source.length })
  }
  addPatternMatches(STATIC_NUMERIC_BADGE_PATTERN, 'static-numeric-badge')
  addPatternMatches(STATIC_BUSINESS_STAMP_PATTERN, 'static-business-stamp')
  addPatternMatches(STATIC_READINESS_FLAG_PATTERN, 'static-readiness-flag')

  for (const [rangeStart, rangeEnd] of userCopyRanges(source, absoluteFile)) {
    for (const term of USER_COPY_FORBIDDEN) {
      addTermMatches({ source, term, rangeStart, rangeEnd, wordBounded: /^[a-z]+$/iu.test(term) })
    }
  }

  return [...findings.values()]

  function addTermMatches({ source: content, term, rangeStart, rangeEnd, wordBounded = false }) {
    const haystack = content.toLocaleLowerCase('en-US')
    const needle = term.toLocaleLowerCase('en-US')
    let cursor = rangeStart
    while (cursor < rangeEnd) {
      const index = haystack.indexOf(needle, cursor)
      if (index === -1 || index + needle.length > rangeEnd) break
      cursor = index + Math.max(needle.length, 1)
      if (wordBounded && !hasWordBoundaries(content, index, needle.length)) continue

      const location = locateIndex(lineStarts, index)
      const key = `${location.line}:${location.column}:${term}`
      if (findings.has(key)) continue
      findings.set(key, {
        file: relativeFile,
        line: location.line,
        column: location.column,
        term,
        excerpt: excerptAt(source, lineStarts, location.line),
      })
    }
  }

  function addPatternMatches(pattern, term) {
    for (const match of source.matchAll(pattern)) {
      const location = locateIndex(lineStarts, match.index)
      const key = `${location.line}:${location.column}:${term}`
      findings.set(key, {
        file: relativeFile,
        line: location.line,
        column: location.column,
        term,
        excerpt: excerptAt(source, lineStarts, location.line),
      })
    }
  }
}

function userCopyRanges(source, absoluteFile) {
  const ranges = stringLiteralRanges(source).filter(([start, end]) =>
    isPotentialUserCopy(source.slice(start, end)))
  if (path.extname(absoluteFile) === '.vue') ranges.push(...vueTemplateTextRanges(source))
  return ranges
}

function stringLiteralRanges(source) {
  const ranges = []
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === '/' && source[index + 1] === '/') {
      const lineEnd = source.indexOf('\n', index + 2)
      if (lineEnd === -1) break
      index = lineEnd
      continue
    }
    if (source[index] === '/' && source[index + 1] === '*') {
      const commentEnd = source.indexOf('*/', index + 2)
      if (commentEnd === -1) break
      index = commentEnd + 1
      continue
    }
    const quote = source[index]
    if (quote !== "'" && quote !== '"' && quote !== '`') continue
    const start = index + 1
    index += 1
    while (index < source.length) {
      if (source[index] === '\\') {
        index += 2
        continue
      }
      if (source[index] === quote) {
        ranges.push([start, index])
        break
      }
      index += 1
    }
  }
  return ranges
}

function isPotentialUserCopy(value) {
  const trimmed = value.trim().toLocaleLowerCase('en-US')
  return trimmed === 'mock'
    || trimmed === 'fallback'
    || /[\p{Script=Han}\s]/u.test(value)
}

function vueTemplateTextRanges(source) {
  const ranges = []
  const templatePattern = /<template\b[^>]*>([\s\S]*?)<\/template>/giu
  for (const match of source.matchAll(templatePattern)) {
    const content = match[1]
    const contentStart = match.index + match[0].indexOf(content)
    const hiddenPattern = /<!--[\s\S]*?-->|<[^>]*>|\{\{[\s\S]*?\}\}/gu
    let cursor = 0
    for (const hidden of content.matchAll(hiddenPattern)) {
      if (hidden.index > cursor) ranges.push([contentStart + cursor, contentStart + hidden.index])
      cursor = hidden.index + hidden[0].length
    }
    if (cursor < content.length) ranges.push([contentStart + cursor, contentStart + content.length])
  }
  return ranges
}

function hasWordBoundaries(source, index, length) {
  const word = /[A-Za-z0-9_]/u
  const before = index === 0 ? '' : source[index - 1]
  const after = index + length >= source.length ? '' : source[index + length]
  return !word.test(before) && !word.test(after)
}

function buildLineStarts(source) {
  const starts = [0]
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === '\n') starts.push(index + 1)
  }
  return starts
}

function locateIndex(lineStarts, index) {
  let low = 0
  let high = lineStarts.length
  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2)
    if (lineStarts[middle] <= index) low = middle
    else high = middle
  }
  return { line: low + 1, column: index - lineStarts[low] + 1 }
}

function excerptAt(source, lineStarts, line) {
  const start = lineStarts[line - 1]
  const end = source.indexOf('\n', start)
  const value = source.slice(start, end === -1 ? source.length : end).trim()
  return value.length <= 160 ? value : `${value.slice(0, 157)}...`
}

function compareFindings(left, right) {
  return left.file.localeCompare(right.file)
    || left.line - right.line
    || left.column - right.column
    || left.term.localeCompare(right.term)
}

/**
 * Run the CLI contract and return the intended process exit code.
 *
 * @param {string[]} argv CLI arguments after the script path
 * @param {(chunk: string) => void} write structured-output sink
 * @returns {Promise<number>} 0 for pass, 1 for findings, 2 for scan errors
 */
export async function runCli(argv, write = (chunk) => process.stdout.write(chunk)) {
  const sourceRoot = argv[0] ?? DEFAULT_SOURCE_ROOT
  if (argv.length > 1) {
    write(`${JSON.stringify(errorReport(sourceRoot))}\n`)
    return 2
  }

  try {
    const report = await scanFrontendReleaseCopy(sourceRoot)
    write(`${JSON.stringify(report)}\n`)
    return report.status === 'PASS' ? 0 : 1
  } catch {
    write(`${JSON.stringify(errorReport(sourceRoot))}\n`)
    return 2
  }
}

function errorReport(sourceRoot) {
  return {
    status: 'ERROR',
    sourceRoot: path.resolve(sourceRoot),
    scannedFileCount: 0,
    findingCount: 0,
    findings: [],
    error: 'source-root-unreadable',
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  process.exitCode = await runCli(process.argv.slice(2))
}
