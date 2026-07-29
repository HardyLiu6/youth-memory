#!/usr/bin/env node

import { execFile } from 'node:child_process'
import { lstat, readFile, readdir } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const AMAP_TOKEN_PATTERN = /^[A-Za-z0-9_-]{8,128}$/
const TRACKED_SECRET_ASSIGNMENT = /^(VITE_AMAP_SECURITY_CODE|AMAP_SECURITY_CODE)\s*=\s*(\S.*)$/
const TRACKED_PUBLIC_KEY_ASSIGNMENT = /^(VITE_AMAP_WEB_KEY|AMAP_WEB_KEY)\s*=\s*(\S.*)$/
const CLIENT_SECRET_REFERENCES = [
  'VITE_AMAP_SECURITY_CODE',
  'securityJsCode',
]

/**
 * 检查被 Git 跟踪的配置边界；结果只包含路径与规则名，不包含匹配值。
 */
export async function findTrackedBoundaryViolations(repositoryRoot, trackedFiles) {
  const violations = []
  for (const relativePath of trackedFiles) {
    const absolutePath = join(repositoryRoot, relativePath)
    let content
    try {
      content = await readFile(absolutePath, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') continue
      throw error
    }

    if (basename(relativePath).startsWith('.env')) {
      content.split(/\r?\n/).forEach((line, index) => {
        if (TRACKED_SECRET_ASSIGNMENT.test(line)) {
          violations.push(`${relativePath}:${index + 1}: tracked AMap security value`)
        }
        if (TRACKED_PUBLIC_KEY_ASSIGNMENT.test(line)) {
          violations.push(`${relativePath}:${index + 1}: tracked AMap Web Key value`)
        }
      })
    }

    const isProductionClient = relativePath.startsWith('frontend/src/')
      && !relativePath.includes('.spec.')
      && !relativePath.includes('/tests/')
    if (isProductionClient) {
      for (const forbidden of CLIENT_SECRET_REFERENCES) {
        if (content.includes(forbidden)) {
          violations.push(`${relativePath}: client references forbidden AMap secret field`)
        }
      }
    }

    if (relativePath.endsWith('Dockerfile')
      && /^(?:ARG|ENV)\s+[^\r\n]*AMAP_SECURITY_CODE/m.test(content)) {
      violations.push(`${relativePath}: Docker build metadata references AMap security code`)
    }
    if (/^docker-compose(?:\.[^/]+)?\.ya?ml$/u.test(relativePath)
      && /\bAMAP_SECURITY_CODE\b/u.test(content)) {
      violations.push(`${relativePath}: Compose references an AMap security value`)
    }
  }
  return violations
}

/** 扫描构建目录等公开产物；只返回命中的文件路径。 */
export async function scanArtifactsForSecret(artifactPaths, secret) {
  if (!AMAP_TOKEN_PATTERN.test(secret)) {
    throw new Error('AMap secret scan requires a valid token')
  }
  const needle = Buffer.from(secret)
  const violations = []
  for (const artifactPath of artifactPaths) {
    await scanPath(resolve(artifactPath), needle, violations)
  }
  return violations.sort()
}

async function scanPath(path, needle, violations) {
  let stats
  try {
    stats = await lstat(path)
  } catch (error) {
    if (error?.code === 'ENOENT') throw new Error(`Artifact path does not exist: ${path}`)
    throw error
  }
  if (stats.isSymbolicLink()) return
  if (stats.isDirectory()) {
    const entries = await readdir(path, { withFileTypes: true })
    for (const entry of entries) {
      await scanPath(join(path, entry.name), needle, violations)
    }
    return
  }
  if (!stats.isFile()) return
  const content = await readFile(path)
  if (content.includes(needle)) violations.push(path)
}

async function trackedFiles(repositoryRoot) {
  const { stdout } = await execFileAsync('git', ['ls-files', '-z'], {
    cwd: repositoryRoot,
    encoding: 'buffer',
    maxBuffer: 16 * 1024 * 1024,
  })
  return stdout.toString('utf8').split('\0').filter(Boolean)
}

async function scanImageForSecret(image, secret) {
  const commands = [
    ['image', 'inspect', image],
    ['history', '--no-trunc', image],
  ]
  for (const args of commands) {
    const { stdout, stderr } = await execFileAsync('docker', args, {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    })
    if (stdout.includes(secret) || stderr.includes(secret)) return true
  }
  return false
}

function parseArguments(argv) {
  const options = {
    repository: resolve(new URL('../..', import.meta.url).pathname),
    artifacts: [],
    secretFile: '',
    image: '',
  }
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    const value = argv[index + 1]
    if (argument === '--repository' && value) {
      options.repository = resolve(value)
      index += 1
    } else if (argument === '--artifact' && value) {
      options.artifacts.push(resolve(value))
      index += 1
    } else if (argument === '--secret-file' && value) {
      options.secretFile = resolve(value)
      index += 1
    } else if (argument === '--image' && value) {
      options.image = value
      index += 1
    } else if (argument === '--help') {
      return { ...options, help: true }
    } else {
      throw new Error(`Unknown or incomplete argument: ${argument}`)
    }
  }
  return options
}

async function main() {
  const options = parseArguments(process.argv.slice(2))
  if (options.help) {
    process.stdout.write(
      'Usage: scan-amap-secret-boundary.mjs [--repository <path>] '
      + '[--secret-file <path> --artifact <path> ...] [--image <name>]\n',
    )
    return
  }

  const violations = await findTrackedBoundaryViolations(
    options.repository,
    await trackedFiles(options.repository),
  )

  if (options.secretFile) {
    const secret = (await readFile(options.secretFile, 'utf8')).trim()
    violations.push(...await scanArtifactsForSecret(options.artifacts, secret))
    if (options.image && await scanImageForSecret(options.image, secret)) {
      violations.push(`docker-image:${options.image}: AMap secret found in image metadata`)
    }
  } else if (options.artifacts.length || options.image) {
    throw new Error('--artifact and --image require --secret-file')
  }

  if (violations.length) {
    for (const violation of violations) process.stderr.write(`${violation}\n`)
    process.exitCode = 1
    return
  }
  process.stdout.write('AMap secret boundary scan passed.\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
