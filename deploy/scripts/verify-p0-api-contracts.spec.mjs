import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..', '..')
const script = path.join(import.meta.dirname, 'verify-p0-api-contracts.mjs')
const manifestPath = path.join(root, 'config', 'p0-api-contracts.json')
const module = await import(`${new URL(`file://${script}`)}?test-suite`)
const failureResponseComponents = {
  400: 'BadRequest',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'NotFound',
  405: 'MethodNotAllowed',
  409: 'Conflict',
  429: 'TooManyRequests',
  500: 'InternalError',
}

test('accepts a matching OpenAPI document from a file path', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'p0-api-contracts-'))
  try {
    const documentPath = path.join(directory, 'openapi.json')
    await writeFile(documentPath, JSON.stringify(await matchingDocument()), 'utf8')

    const [document, manifest] = await Promise.all([
      module.loadApiDocument(documentPath),
      module.loadApiDocument(manifestPath),
    ])
    const report = module.evaluateContract(document, manifest)

    assert.equal(report.status, 'ok')
    assert.deepEqual(report.counts, {
      canonicalExpected: 33,
      compatibilityExpected: 4,
      documented: 37,
    })
    assert.deepEqual(report.gaps, {
      manifest: [],
      missingCanonical: [],
      missingCompatibility: [],
      unexpected: [],
      responseContracts: [],
    })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('loads an OpenAPI document from a URL without embedding a host', async () => {
  const document = await matchingDocument()
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input) => {
    assert.equal(input, 'https://api.example.invalid/v3/api-docs')
    return new Response(JSON.stringify(document), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
  try {
    assert.deepEqual(
      await module.loadApiDocument('https://api.example.invalid/v3/api-docs'),
      document,
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('reports only operation gaps when verification fails', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'p0-api-contracts-'))
  const document = await matchingDocument()
  const removed = document.paths['/api/v1/auth/me']
  delete document.paths['/api/v1/auth/me']
  document.paths['/api/v1/not-in-manifest'] = removed
  document.components = {
    schemas: {
      SecretCanary: {
        example: 'never-print-email@example.invalid password-canary signed-url-canary',
      },
    },
  }

  try {
    const documentPath = path.join(directory, 'openapi-with-secret.json')
    await writeFile(documentPath, JSON.stringify(document), 'utf8')
    const manifest = await module.loadApiDocument(manifestPath)
    const report = module.evaluateContract(await module.loadApiDocument(documentPath), manifest)
    const output = JSON.stringify(report)
    assert.equal(report.status, 'fail')
    assert.deepEqual(report.gaps.missingCanonical, ['GET /api/v1/auth/me'])
    assert.deepEqual(report.gaps.unexpected, ['GET /api/v1/not-in-manifest'])
    assert.doesNotMatch(output, /never-print|password-canary|signed-url-canary/)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('rejects missing or non-envelope failure responses for a manifest operation', async () => {
  const document = await matchingDocument()
  delete document.paths['/api/v1/auth/me'].get.responses['401']
  document.paths['/api/v1/auth/login'].post.responses['400'] = {
    content: {
      'application/json': {
        schema: {
          type: 'object',
          properties: { leakedDetail: { type: 'string' } },
        },
      },
    },
  }

  const manifest = await module.loadApiDocument(manifestPath)
  const report = module.evaluateContract(document, manifest)

  assert.equal(report.status, 'fail')
  assert.deepEqual(report.gaps.responseContracts, [
    'GET /api/v1/auth/me missing-failure-401',
    'POST /api/v1/auth/login invalid-failure-response-ref-400',
    'POST /api/v1/auth/login invalid-failure-schema-400',
  ])
})

test('rejects a failure response that references the component for a different status', async () => {
  const document = await matchingDocument()
  document.paths['/api/v1/auth/login'].post.responses['400'] = {
    $ref: '#/components/responses/NotFound',
  }

  const manifest = await module.loadApiDocument(manifestPath)
  const report = module.evaluateContract(document, manifest)

  assert.equal(report.status, 'fail')
  assert.deepEqual(report.gaps.responseContracts, [
    'POST /api/v1/auth/login invalid-failure-response-ref-400',
  ])
})

async function matchingDocument() {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  const paths = {}
  for (const operation of [...manifest.canonicalOperations, ...manifest.compatibilityOperations]) {
    paths[operation.path] ??= {}
    const responses = {
      200: {
        description: 'OK',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiResponseVoid' } } },
      },
    }
    for (const statusCode of operation.failureResponses ?? []) {
      responses[statusCode] = {
        $ref: `#/components/responses/${failureResponseComponents[statusCode]}`,
      }
    }
    paths[operation.path][operation.method.toLowerCase()] = { responses }
  }
  return {
    openapi: '3.1.0',
    paths,
    components: {
      responses: Object.fromEntries(Object.values(failureResponseComponents).map((componentName) => [
        componentName,
        {
          description: 'Error',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiResponseVoid' } } },
        },
      ])),
      schemas: {
        ApiResponseVoid: {
          type: 'object',
          properties: {
            code: { type: 'integer' },
            message: { type: 'string' },
            data: { anyOf: [{}, { type: 'null' }] },
            timestamp: { type: 'string' },
          },
          required: ['code', 'message', 'data', 'timestamp'],
        },
      },
    },
  }
}
