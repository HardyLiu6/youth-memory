#!/usr/bin/env node

import {
  lstat,
  mkdir,
  open,
  readFile,
  rename,
  rm,
} from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { randomUUID } from 'node:crypto'

const AMAP_TOKEN_PATTERN = /^[A-Za-z0-9_-]{8,128}$/
const SOURCE_KEYS = new Set([
  'VITE_API_BASE_URL',
  'API_PROXY_TARGET',
  'VITE_AMAP_WEB_KEY',
  'AMAP_SECURITY_CODE',
  'VITE_AMAP_DEBUG',
])
const TARGET_KEYS = [
  'VITE_API_BASE_URL',
  'API_PROXY_TARGET',
  'AMAP_ENABLED',
  'AMAP_WEB_KEY',
  'AMAP_SECURITY_CODE_FILE',
  'VITE_AMAP_DEBUG',
]

function parseArguments(argv) {
  const repositoryRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)))
  const options = {
    sourcePath: resolve(repositoryRoot, 'frontend/.env.development.local'),
    envFilePath: resolve(repositoryRoot, '.env'),
    secretFilePath: resolve(repositoryRoot, '.secrets/amap-security-code'),
    removeSource: false,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    const value = argv[index + 1]
    if (argument === '--source' && value) {
      options.sourcePath = resolve(value)
      index += 1
    } else if (argument === '--env-file' && value) {
      options.envFilePath = resolve(value)
      index += 1
    } else if (argument === '--secret-file' && value) {
      options.secretFilePath = resolve(value)
      index += 1
    } else if (argument === '--remove-source') {
      options.removeSource = true
    } else if (argument === '--help') {
      return { ...options, help: true }
    } else {
      throw new Error(`Unknown or incomplete argument: ${argument}`)
    }
  }
  return options
}

async function requireRegularFile(path, label) {
  let stats
  try {
    stats = await lstat(path)
  } catch {
    throw new Error(`${label} is missing`)
  }
  if (stats.isSymbolicLink() || !stats.isFile()) {
    throw new Error(`${label} must be a regular file and not a symbolic link`)
  }
  return stats
}

async function rejectUnsafeExistingTarget(path, label) {
  try {
    const stats = await lstat(path)
    if (stats.isSymbolicLink() || !stats.isFile()) {
      throw new Error(`${label} must be a regular file and not a symbolic link`)
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
}

function parseEnvironment(content) {
  const values = new Map()
  for (const rawLine of content.split(/\r?\n/u)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const separator = line.indexOf('=')
    if (separator <= 0) throw new Error('Legacy frontend environment contains an invalid line')
    const key = line.slice(0, separator)
    const value = line.slice(separator + 1)
    if (!SOURCE_KEYS.has(key)) {
      throw new Error(`Legacy frontend environment contains an unknown key: ${key}`)
    }
    if (values.has(key)) {
      throw new Error(`Legacy frontend environment contains a duplicate key: ${key}`)
    }
    values.set(key, value)
  }
  return values
}

function renderSecretReference(envFilePath, secretFilePath) {
  const relativePath = relative(dirname(envFilePath), secretFilePath)
  if (!relativePath.startsWith('..') && !isAbsolute(relativePath)) {
    return relativePath.startsWith('.') ? relativePath : `./${relativePath}`
  }
  return secretFilePath
}

function updateEnvironment(content, replacements) {
  const seen = new Set()
  const lines = content.replace(/\n$/u, '').split(/\r?\n/u).map((line) => {
    const separator = line.indexOf('=')
    if (separator <= 0) return line
    const key = line.slice(0, separator)
    if (!TARGET_KEYS.includes(key)) return line
    if (seen.has(key)) throw new Error(`Root environment contains a duplicate key: ${key}`)
    seen.add(key)
    return `${key}=${replacements[key]}`
  })
  for (const key of TARGET_KEYS) {
    if (!seen.has(key)) lines.push(`${key}=${replacements[key]}`)
  }
  return `${lines.join('\n')}\n`
}

async function writeAtomic(path, content, mode) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const temporaryPath = `${path}.tmp.${randomUUID()}`
  let handle
  try {
    handle = await open(temporaryPath, 'wx', mode)
    await handle.writeFile(content, 'utf8')
    await handle.sync()
    await handle.close()
    handle = undefined
    await rename(temporaryPath, path)
  } finally {
    await handle?.close()
    await rm(temporaryPath, { force: true })
  }
}

export async function configureLocalAmap(options) {
  const sourceStats = await requireRegularFile(options.sourcePath, 'Legacy frontend environment')
  const envStats = await requireRegularFile(options.envFilePath, 'Root environment')
  await rejectUnsafeExistingTarget(options.secretFilePath, 'AMap secret target')
  const values = parseEnvironment(await readFile(options.sourcePath, 'utf8'))
  const webKey = values.get('VITE_AMAP_WEB_KEY') || ''
  const securityCode = values.get('AMAP_SECURITY_CODE') || ''
  if (!AMAP_TOKEN_PATTERN.test(webKey)) throw new Error('Legacy AMap Web Key is missing or invalid')
  if (!AMAP_TOKEN_PATTERN.test(securityCode)) throw new Error('Legacy AMap security code is missing or invalid')

  const originalEnvironment = await readFile(options.envFilePath, 'utf8')
  const updatedEnvironment = updateEnvironment(originalEnvironment, {
    VITE_API_BASE_URL: values.get('VITE_API_BASE_URL') || '/api/v1',
    API_PROXY_TARGET: values.get('API_PROXY_TARGET') || 'http://127.0.0.1:8080',
    AMAP_ENABLED: 'true',
    AMAP_WEB_KEY: webKey,
    AMAP_SECURITY_CODE_FILE: renderSecretReference(
      options.envFilePath,
      options.secretFilePath,
    ),
    VITE_AMAP_DEBUG: values.get('VITE_AMAP_DEBUG') || 'false',
  })
  await writeAtomic(options.secretFilePath, `${securityCode}\n`, 0o600)
  await writeAtomic(options.envFilePath, updatedEnvironment, envStats.mode & 0o777)
  if (options.removeSource) {
    await rm(options.sourcePath)
  }
  return {
    sourcePath: options.sourcePath,
    envFilePath: options.envFilePath,
    secretFilePath: options.secretFilePath,
    removedSource: options.removeSource,
    sourceMode: sourceStats.mode & 0o777,
  }
}

async function main() {
  const options = parseArguments(process.argv.slice(2))
  if (options.help) {
    process.stdout.write(
      'Usage: configure-local-amap.mjs [--source <path>] [--env-file <path>] '
      + '[--secret-file <path>] [--remove-source]\n',
    )
    return
  }
  const result = await configureLocalAmap(options)
  process.stdout.write(
    `AMap local configuration updated: env=${result.envFilePath}, `
    + `secret=${result.secretFilePath}, legacySourceRemoved=${result.removedSource}\n`,
  )
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
