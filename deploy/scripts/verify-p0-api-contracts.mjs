#!/usr/bin/env node

import { readFile } from 'node:fs/promises'
import path from 'node:path'

const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete'])
const defaultManifestPath = path.resolve(import.meta.dirname, '..', '..', 'config', 'p0-api-contracts.json')

/**
 * Load an OpenAPI JSON document from a local path or HTTP(S) URL.
 *
 * @param {string} source local JSON path or HTTP(S) URL
 * @returns {Promise<object>} parsed OpenAPI document
 */
export async function loadApiDocument(source) {
  if (/^https?:\/\//i.test(source)) {
    const response = await fetch(source, {
      headers: { accept: 'application/json' },
      redirect: 'error',
    })
    if (!response.ok) {
      throw new Error('OpenAPI URL request failed')
    }
    return response.json()
  }
  return JSON.parse(await readFile(path.resolve(source), 'utf8'))
}

/**
 * Compare one OpenAPI document with the canonical and compatibility manifests.
 *
 * @param {object} api OpenAPI document
 * @param {object} manifest P0 operation manifest
 * @returns {{status: string, counts: object, gaps: object}} secret-free verification report
 */
export function evaluateContract(api, manifest) {
  const manifestIssues = validateManifest(manifest)
  const canonical = operationSet(manifest?.canonicalOperations)
  const compatibility = operationSet(manifest?.compatibilityOperations)
  const documented = documentedOperations(api, manifest?.basePath)
  const expected = new Set([...canonical, ...compatibility])

  const gaps = {
    manifest: manifestIssues,
    missingCanonical: difference(canonical, documented),
    missingCompatibility: difference(compatibility, documented),
    unexpected: difference(documented, expected),
  }
  const status = Object.values(gaps).every((entries) => entries.length === 0) ? 'ok' : 'fail'

  return {
    status,
    counts: {
      canonicalExpected: canonical.size,
      compatibilityExpected: compatibility.size,
      documented: documented.size,
    },
    gaps,
  }
}

function validateManifest(manifest) {
  const issues = []
  if (!manifest || typeof manifest !== 'object' || !String(manifest.basePath ?? '').startsWith('/')) {
    issues.push('invalid-base-path')
  }

  const canonicalEntries = Array.isArray(manifest?.canonicalOperations) ? manifest.canonicalOperations : []
  const compatibilityEntries = Array.isArray(manifest?.compatibilityOperations) ? manifest.compatibilityOperations : []
  if (canonicalEntries.some((entry) => !isOperation(entry))) issues.push('invalid-canonical-operation')
  if (compatibilityEntries.some((entry) => !isOperation(entry))) issues.push('invalid-compatibility-operation')

  const canonical = operationSet(canonicalEntries)
  const compatibility = operationSet(compatibilityEntries)
  if (canonical.size !== canonicalEntries.length) issues.push('duplicate-canonical-operation')
  if (compatibility.size !== compatibilityEntries.length) issues.push('duplicate-compatibility-operation')
  if ([...canonical].some((operation) => compatibility.has(operation))) issues.push('overlapping-operation-groups')
  if (manifest?.counts?.canonical !== canonical.size) issues.push('canonical-count-mismatch')
  if (manifest?.counts?.compatibility !== compatibility.size) issues.push('compatibility-count-mismatch')
  return [...new Set(issues)].sort()
}

function isOperation(entry) {
  return entry
    && typeof entry.method === 'string'
    && HTTP_METHODS.has(entry.method.toLowerCase())
    && typeof entry.path === 'string'
    && entry.path.startsWith('/')
}

function operationSet(entries) {
  if (!Array.isArray(entries)) return new Set()
  return new Set(entries.filter(isOperation).map(({ method, path: operationPath }) =>
    `${method.toUpperCase()} ${operationPath}`))
}

function documentedOperations(api, basePath) {
  const operations = new Set()
  if (!api?.paths || typeof api.paths !== 'object' || typeof basePath !== 'string') return operations
  for (const [operationPath, pathItem] of Object.entries(api.paths)) {
    if (!operationPath.startsWith(basePath) || !pathItem || typeof pathItem !== 'object') continue
    for (const method of Object.keys(pathItem)) {
      if (HTTP_METHODS.has(method.toLowerCase())) {
        operations.add(`${method.toUpperCase()} ${operationPath}`)
      }
    }
  }
  return operations
}

function difference(left, right) {
  return [...left].filter((value) => !right.has(value)).sort()
}

function parseArguments(argv) {
  let source
  let manifestPath = defaultManifestPath
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === '--manifest') {
      manifestPath = argv[index + 1]
      index += 1
    } else if (!source) {
      source = argument
    } else {
      throw new Error('Unexpected argument')
    }
  }
  if (!source || !manifestPath) throw new Error('OpenAPI source is required')
  return { source, manifestPath }
}

async function main() {
  try {
    const { source, manifestPath } = parseArguments(process.argv.slice(2))
    const [api, manifest] = await Promise.all([
      loadApiDocument(source),
      loadApiDocument(manifestPath),
    ])
    const report = evaluateContract(api, manifest)
    process.stdout.write(`${JSON.stringify({ counts: report.counts, gaps: report.gaps })}\n`)
    if (report.status !== 'ok') process.exitCode = 1
  } catch {
    process.stdout.write(`${JSON.stringify({
      counts: { canonicalExpected: 0, compatibilityExpected: 0, documented: 0 },
      gaps: {
        manifest: ['input-unreadable'],
        missingCanonical: [],
        missingCompatibility: [],
        unexpected: [],
      },
    })}\n`)
    process.exitCode = 1
  }
}

if (process.argv[1]?.endsWith(`${path.sep}verify-p0-api-contracts.mjs`)) {
  await main()
}
