#!/usr/bin/env node

import { readFile } from 'node:fs/promises'
import path from 'node:path'

const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete'])
const FAILURE_STATUSES = new Set(['400', '401', '403', '404', '405', '409', '429', '500'])
const FAILURE_RESPONSE_REFS = {
  400: '#/components/responses/BadRequest',
  401: '#/components/responses/Unauthorized',
  403: '#/components/responses/Forbidden',
  404: '#/components/responses/NotFound',
  405: '#/components/responses/MethodNotAllowed',
  409: '#/components/responses/Conflict',
  429: '#/components/responses/TooManyRequests',
  500: '#/components/responses/InternalError',
}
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
    responseContracts: responseContractIssues(api, [
      ...(manifest?.canonicalOperations ?? []),
      ...(manifest?.compatibilityOperations ?? []),
    ]),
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
  if ([...canonicalEntries, ...compatibilityEntries].some((entry) => !hasValidFailureResponses(entry))) {
    issues.push('invalid-failure-responses')
  }

  const canonical = operationSet(canonicalEntries)
  const compatibility = operationSet(compatibilityEntries)
  if (canonical.size !== canonicalEntries.length) issues.push('duplicate-canonical-operation')
  if (compatibility.size !== compatibilityEntries.length) issues.push('duplicate-compatibility-operation')
  if ([...canonical].some((operation) => compatibility.has(operation))) issues.push('overlapping-operation-groups')
  if (manifest?.counts?.canonical !== canonical.size) issues.push('canonical-count-mismatch')
  if (manifest?.counts?.compatibility !== compatibility.size) issues.push('compatibility-count-mismatch')
  return [...new Set(issues)].sort()
}

function hasValidFailureResponses(entry) {
  if (!Array.isArray(entry?.failureResponses) || entry.failureResponses.length === 0) return false
  if (new Set(entry.failureResponses).size !== entry.failureResponses.length) return false
  if (entry.failureResponses.some((status) => typeof status !== 'string' || !FAILURE_STATUSES.has(status))) {
    return false
  }
  return entry.failureResponses.every((status, index, statuses) => index === 0 || statuses[index - 1] < status)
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

function responseContractIssues(api, entries) {
  const issues = []
  for (const entry of entries) {
    if (!isOperation(entry) || !Array.isArray(entry.failureResponses)) continue
    const key = `${entry.method.toUpperCase()} ${entry.path}`
    const operation = api?.paths?.[entry.path]?.[entry.method.toLowerCase()]
    if (!operation || typeof operation !== 'object') continue
    const responses = operation.responses && typeof operation.responses === 'object' ? operation.responses : {}
    if (!responses['200']) issues.push(`${key} missing-success-200`)

    const expectedFailures = new Set(entry.failureResponses)
    for (const statusCode of expectedFailures) {
      if (!responses[statusCode]) {
        issues.push(`${key} missing-failure-${statusCode}`)
      } else {
        if (responses[statusCode].$ref !== FAILURE_RESPONSE_REFS[statusCode]) {
          issues.push(`${key} invalid-failure-response-ref-${statusCode}`)
        }
        if (!usesVoidEnvelope(api, responses[statusCode])) {
          issues.push(`${key} invalid-failure-schema-${statusCode}`)
        }
      }
    }
    for (const statusCode of Object.keys(responses)) {
      if (/^[45]\d\d$/.test(statusCode) && !expectedFailures.has(statusCode)) {
        issues.push(`${key} unexpected-failure-${statusCode}`)
      }
    }
  }
  return issues.sort()
}

function usesVoidEnvelope(api, response) {
  const resolvedResponse = resolveReference(api, response)
  const schema = resolvedResponse?.content?.['application/json']?.schema
  if (schema?.$ref !== '#/components/schemas/ApiResponseVoid') return false
  const envelope = resolveReference(api, schema)
  if (!envelope?.properties || typeof envelope.properties !== 'object') return false
  const fields = Object.keys(envelope.properties).sort()
  const required = Array.isArray(envelope.required) ? [...envelope.required].sort() : []
  return JSON.stringify(fields) === JSON.stringify(['code', 'data', 'message', 'timestamp'])
    && JSON.stringify(required) === JSON.stringify(['code', 'data', 'message', 'timestamp'])
    && envelope.properties.code?.type === 'integer'
    && envelope.properties.timestamp?.type === 'string'
}

function resolveReference(api, value) {
  const ref = value?.$ref
  if (typeof ref !== 'string' || !ref.startsWith('#/')) return value
  return ref.slice(2).split('/').reduce((node, segment) => {
    const key = segment.replaceAll('~1', '/').replaceAll('~0', '~')
    return node?.[key]
  }, api)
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
        responseContracts: [],
      },
    })}\n`)
    process.exitCode = 1
  }
}

if (process.argv[1]?.endsWith(`${path.sep}verify-p0-api-contracts.mjs`)) {
  await main()
}
