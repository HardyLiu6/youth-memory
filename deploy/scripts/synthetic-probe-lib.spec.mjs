import assert from 'node:assert/strict'
import { chmod, lstat, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  FAILURE_CLASSES,
  assertSyntheticCandidate,
  classifyHttpStatus,
  createPublicProbeReport,
  runSyntheticProbe,
  validateCitiesEnvelope,
  validateHealthPayload,
  validateLoginEnvelope,
  writeSyntheticProbeReport,
} from './synthetic-probe-lib.mjs'

const SHA = '1'.repeat(40)
const SHA_256 = '2'.repeat(64)
const START = '2026-07-18T08:00:00.000Z'
const END = '2026-07-18T08:00:01.000Z'
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))

function envelope(data, overrides = {}) {
  return {
    code: 0,
    message: '操作成功',
    data,
    timestamp: '2026-07-18T16:00:00.000000',
    ...overrides,
  }
}

function city(overrides = {}) {
  return {
    cityCode: '310100',
    cityName: '上海市',
    provinceName: '上海市',
    provinceAdcode: '310000',
    cityAdcode: '310100',
    longitude: 121.4737,
    latitude: 31.2304,
    visibleMemberCount: 2,
    openToMeetCount: 1,
    coffeeCount: 1,
    ...overrides,
  }
}

function response(status, body, contentType = 'application/json') {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': contentType },
  })
}

function resultItems(overrides = {}) {
  return ['login', 'health', 'food-map-cities'].map(id => ({
    id,
    status: 'PASS',
    durationMs: 1,
    failureClass: null,
    planned: 1,
    succeeded: 1,
    ...(overrides[id] ?? {}),
  }))
}

function scriptedFetch(steps) {
  const calls = []
  const fetchImpl = async (input, init = {}) => {
    calls.push({ input: String(input), init })
    const next = steps.shift()
    assert.ok(next, 'unexpected network request')
    return typeof next === 'function' ? next(input, init) : next
  }
  return { calls, fetchImpl }
}

function cleanGitRunner(repositoryRoot, { objectFormat = 'sha1', head = SHA, status = '' } = {}) {
  return async (command, args) => {
    assert.equal(command, 'git')
    const operation = args.join(' ')
    if (operation === 'rev-parse --show-toplevel') return { stdout: `${repositoryRoot}\n` }
    if (operation === 'rev-parse --show-object-format') return { stdout: `${objectFormat}\n` }
    if (operation === 'rev-parse HEAD') return { stdout: `${head}\n` }
    if (operation === 'status --porcelain=v1 --untracked-files=all') return { stdout: status }
    throw new Error('unexpected git operation')
  }
}

test('classifies 401 and 5xx without retaining a response body', () => {
  assert.equal(classifyHttpStatus(401), FAILURE_CLASSES.AUTHENTICATION_REJECTED)
  assert.equal(classifyHttpStatus(500), FAILURE_CLASSES.UPSTREAM_5XX)
  assert.equal(classifyHttpStatus(503), FAILURE_CLASSES.UPSTREAM_5XX)
  assert.equal(classifyHttpStatus(418), FAILURE_CLASSES.UNEXPECTED_HTTP_STATUS)
})

test('validates exact login, health and city response contracts', () => {
  assert.equal(validateLoginEnvelope(envelope({
    accessToken: 'header.payload.signature',
    expiresAt: '2026-07-18T18:00:00+08:00',
  })), 'header.payload.signature')
  assert.deepEqual(validateHealthPayload({ status: 'UP' }), { status: 'UP' })
  assert.deepEqual(validateCitiesEnvelope(envelope([city()])), [city()])

  assert.throws(
    () => validateLoginEnvelope(envelope({
      accessToken: 'header.payload.signature',
      expiresAt: '2026-07-18T18:00:00+08:00',
    }, { debug: 'internal response body' })),
    error => error.failureClass === FAILURE_CLASSES.MALFORMED_RESPONSE,
  )
  assert.throws(
    () => validateHealthPayload({ status: 'UP', details: { database: 'UP' } }),
    error => error.failureClass === FAILURE_CLASSES.MALFORMED_RESPONSE,
  )
  assert.throws(
    () => validateCitiesEnvelope(envelope([city({ password: 'must-not-exist' })])),
    error => error.failureClass === FAILURE_CLASSES.MALFORMED_RESPONSE,
  )
})

test('accepts only the two exact Spring Boot health response shapes', () => {
  for (const payload of [
    { status: 'UP' },
    { status: 'UP', groups: ['liveness', 'readiness'] },
    { status: 'UP', groups: ['readiness', 'liveness'] },
  ]) {
    assert.deepEqual(validateHealthPayload(payload), { status: 'UP' })
  }

  for (const payload of [
    { status: 'DOWN', groups: ['liveness', 'readiness'] },
    { status: 'UP', groups: 'liveness,readiness' },
    { status: 'UP', groups: [] },
    { status: 'UP', groups: ['liveness'] },
    { status: 'UP', groups: ['liveness', 'readiness', 'startup'] },
    { status: 'UP', groups: ['liveness', 'liveness'] },
    { status: 'UP', groups: ['liveness', 1] },
    { status: 'UP', groups: ['liveness', 'readiness'], details: {} },
  ]) {
    assert.throws(
      () => validateHealthPayload(payload),
      error => error.failureClass === FAILURE_CLASSES.MALFORMED_RESPONSE,
    )
  }
})

test('accepts only real backend LocalDateTime and OffsetDateTime calendar values', () => {
  for (const timestamp of [
    'July 18, 2026 16:00:00',
    '2026-99-99T16:00:00',
    '2026-02-30T16:00:00',
    '2026-07-18T16:00:00Z',
  ]) {
    assert.throws(
      () => validateCitiesEnvelope(envelope([], { timestamp })),
      error => error.failureClass === FAILURE_CLASSES.MALFORMED_RESPONSE,
    )
  }
  for (const expiresAt of [
    'July 18, 2026 18:00:00',
    '2026-99-99T18:00:00+08:00',
    '2026-02-30T18:00:00+08:00',
    '2026-07-18T18:00:00',
    '2026-07-18T18:00:00+19:00',
  ]) {
    assert.throws(
      () => validateLoginEnvelope(envelope({ accessToken: 'header.payload.signature', expiresAt })),
      error => error.failureClass === FAILURE_CLASSES.MALFORMED_RESPONSE,
    )
  }
})

test('fails closed when a nominally safe city value contains a privacy leak', () => {
  for (const leakedValue of [
    'member@example.invalid',
    'Bearer abc.def.ghi',
    'https://objects.invalid/avatar?X-Amz-Signature=secret',
  ]) {
    assert.throws(
      () => validateCitiesEnvelope(envelope([city({ cityName: leakedValue })])),
      error => error.failureClass === FAILURE_CLASSES.SENSITIVE_DATA,
    )
  }
})

test('public report whitelists fields and removes account, JWT, response body and query data', () => {
  const items = resultItems({
    login: {
      status: 'FAIL',
      durationMs: 17,
      failureClass: FAILURE_CLASSES.AUTHENTICATION_REJECTED,
      succeeded: 0,
      email: 'member@example.invalid',
      token: 'header.payload.signature',
      responseBody: { password: 'canary' },
      url: 'https://example.invalid/api?secret=canary',
    },
  })
  const report = createPublicProbeReport({
    candidateSha: SHA,
    environment: 'acceptance',
    startedAt: START,
    endedAt: END,
    items,
  })

  assert.deepEqual(Object.keys(report), [
    'schemaVersion', 'owner', 'candidateSha', 'environment', 'startedAt', 'endedAt',
    'status', 'planned', 'succeeded', 'items',
  ])
  assert.deepEqual(Object.keys(report.items[0]), [
    'id', 'status', 'durationMs', 'failureClass', 'planned', 'succeeded',
  ])
  assert.doesNotMatch(JSON.stringify(report), /member@example|header\.payload|password|secret=|responseBody/u)
})

test('refuses to publish a partial check list as a complete probe result', () => {
  assert.throws(() => createPublicProbeReport({
    candidateSha: SHA,
    environment: 'acceptance',
    startedAt: START,
    endedAt: END,
    items: [{
      id: 'health', status: 'PASS', durationMs: 1, failureClass: null, planned: 1, succeeded: 1,
    }],
  }), /fixed check list/u)
})

test('real probe sequence logs in, checks health and calls the authenticated read-only city flow', async () => {
  const { calls, fetchImpl } = scriptedFetch([
    response(200, envelope({
      accessToken: 'header.payload.signature',
      expiresAt: '2026-07-18T18:00:00+08:00',
    })),
    response(200, {
      status: 'UP',
      groups: ['liveness', 'readiness'],
    }, 'application/vnd.spring-boot.actuator.v3+json'),
    response(200, envelope([city()])),
  ])

  const report = await runSyntheticProbe({
    baseUrl: 'http://frontend.invalid:8081',
    healthUrl: 'http://backend.invalid:8080/actuator/health',
    candidateSha: SHA,
    environment: 'acceptance',
    email: 'synthetic@example.invalid',
    password: 'not-recorded',
    timeoutMs: 1000,
    fetchImpl,
  })

  assert.equal(report.status, 'PASS')
  assert.equal(report.planned, 3)
  assert.equal(report.succeeded, 3)
  assert.deepEqual(report.items.map(item => item.id), ['login', 'health', 'food-map-cities'])
  assert.ok(report.items.every(item => item.status === 'PASS'
    && item.failureClass === null && item.planned === 1 && item.succeeded === 1))
  assert.deepEqual(calls.map(call => [call.init.method, call.input]), [
    ['POST', 'http://frontend.invalid:8081/api/v1/auth/login'],
    ['GET', 'http://backend.invalid:8080/actuator/health'],
    ['GET', 'http://frontend.invalid:8081/api/v1/food-map/cities'],
  ])
  assert.equal(calls[2].init.headers.authorization, 'Bearer header.payload.signature')
  assert.ok(calls.every(call => call.init.cache === 'no-store'))
  assert.doesNotMatch(
    JSON.stringify(report),
    /synthetic@example|not-recorded|header\.payload|frontend\.invalid|backend\.invalid|liveness|readiness/u,
  )
})

test('401 and 5xx produce fixed failure classes and never echo upstream bodies', async () => {
  const { fetchImpl } = scriptedFetch([
    response(401, { email: 'leaked@example.invalid', password: 'leaked' }),
    response(503, { error: 'jdbc:postgresql://secret-host/database?password=leaked' }),
  ])
  const report = await runSyntheticProbe({
    baseUrl: 'https://frontend.invalid',
    healthUrl: 'https://backend.invalid/actuator/health',
    candidateSha: SHA,
    environment: 'acceptance',
    email: 'synthetic@example.invalid',
    password: 'not-recorded',
    timeoutMs: 1000,
    fetchImpl,
  })

  assert.equal(report.status, 'FAIL')
  assert.deepEqual(report.items.map(item => item.failureClass), [
    FAILURE_CLASSES.AUTHENTICATION_REJECTED,
    FAILURE_CLASSES.UPSTREAM_5XX,
    FAILURE_CLASSES.AUTHENTICATION_UNAVAILABLE,
  ])
  assert.doesNotMatch(JSON.stringify(report), /leaked|synthetic@example|not-recorded|postgresql/u)
})

test('business failure, unexpected HTTP and network errors use fixed non-secret classes', async () => {
  const { fetchImpl } = scriptedFetch([
    response(200, envelope(null, { code: 40300, message: '禁止访问' })),
    response(429, { responseBody: 'member@example.invalid token=secret' }),
  ])
  const businessReport = await runSyntheticProbe({
    baseUrl: 'https://frontend.invalid',
    healthUrl: 'https://backend.invalid/actuator/health',
    candidateSha: SHA,
    environment: 'acceptance',
    email: 'synthetic@example.invalid',
    password: 'not-recorded',
    timeoutMs: 1000,
    fetchImpl,
  })
  assert.deepEqual(businessReport.items.map(item => item.failureClass), [
    FAILURE_CLASSES.BUSINESS_FAILURE,
    FAILURE_CLASSES.UNEXPECTED_HTTP_STATUS,
    FAILURE_CLASSES.AUTHENTICATION_UNAVAILABLE,
  ])
  assert.doesNotMatch(JSON.stringify(businessReport), /member@example|token=|responseBody/u)

  const networkReport = await runSyntheticProbe({
    baseUrl: 'https://frontend.invalid',
    healthUrl: 'https://backend.invalid/actuator/health',
    candidateSha: SHA,
    environment: 'acceptance',
    email: 'synthetic@example.invalid',
    password: 'not-recorded',
    timeoutMs: 1000,
    fetchImpl: async () => { throw new Error('socket member@example.invalid token=secret') },
  })
  assert.equal(networkReport.items[0].failureClass, FAILURE_CLASSES.NETWORK_ERROR)
  assert.equal(networkReport.items[1].failureClass, FAILURE_CLASSES.NETWORK_ERROR)
  assert.doesNotMatch(JSON.stringify(networkReport), /member@example|token=/u)
})

test('caller cancellation aborts and settles requests as CANCELLED', async () => {
  const controller = new AbortController()
  controller.abort()
  let settled = 0
  const report = await runSyntheticProbe({
    baseUrl: 'https://frontend.invalid',
    healthUrl: 'https://backend.invalid/actuator/health',
    candidateSha: SHA,
    environment: 'acceptance',
    email: 'synthetic@example.invalid',
    password: 'not-recorded',
    timeoutMs: 1000,
    signal: controller.signal,
    fetchImpl: (_input, init) => Promise.reject(init.signal.reason).finally(() => { settled += 1 }),
  })
  assert.equal(settled, 2)
  assert.equal(report.items[0].failureClass, FAILURE_CLASSES.CANCELLED)
  assert.equal(report.items[1].failureClass, FAILURE_CLASSES.CANCELLED)
})

test('caller cancellation wins when fetch rejects only after the request timeout', async () => {
  const controller = new AbortController()
  let started = 0
  let settled = 0
  const fetchImpl = (_input, init) => new Promise((resolve, reject) => {
    started += 1
    const rejectLater = () => setTimeout(() => reject(init.signal.reason), 30)
    if (init.signal.aborted) rejectLater()
    else init.signal.addEventListener('abort', rejectLater, { once: true })
    if (started === 1) setTimeout(() => controller.abort(), 1)
  }).finally(() => {
    settled += 1
  })

  const report = await runSyntheticProbe({
    baseUrl: 'https://frontend.invalid',
    healthUrl: 'https://backend.invalid/actuator/health',
    candidateSha: SHA,
    environment: 'acceptance',
    email: 'synthetic@example.invalid',
    password: 'not-recorded',
    timeoutMs: 10,
    signal: controller.signal,
    fetchImpl,
  })

  assert.equal(settled, 2)
  assert.equal(report.items[0].failureClass, FAILURE_CLASSES.CANCELLED)
  assert.equal(report.items[1].failureClass, FAILURE_CLASSES.CANCELLED)
})

test('timeout aborts the request and awaits settlement of the original fetch promise', async () => {
  let observedAbort = false
  let settled = false
  const fetchImpl = (_input, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener('abort', () => {
      observedAbort = true
      reject(init.signal.reason)
    }, { once: true })
  }).finally(() => {
    settled = true
  })

  const report = await runSyntheticProbe({
    baseUrl: 'https://frontend.invalid',
    healthUrl: 'https://backend.invalid/actuator/health',
    candidateSha: SHA,
    environment: 'acceptance',
    email: 'synthetic@example.invalid',
    password: 'not-recorded',
    timeoutMs: 5,
    fetchImpl,
  })

  assert.equal(observedAbort, true)
  assert.equal(settled, true)
  assert.equal(report.items[0].failureClass, FAILURE_CLASSES.TIMEOUT)
  assert.equal(report.items[1].failureClass, FAILURE_CLASSES.TIMEOUT)
  assert.equal(report.items[2].failureClass, FAILURE_CLASSES.AUTHENTICATION_UNAVAILABLE)
})

test('timeout while reading a stalled response body remains a timeout and settles the stream', async () => {
  let streamCancelled = false
  const fetchImpl = async (_input, init) => new Response(new ReadableStream({
    start(controller) {
      init.signal.addEventListener('abort', () => {
        streamCancelled = true
        controller.error(init.signal.reason)
      }, { once: true })
    },
  }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })

  const report = await runSyntheticProbe({
    baseUrl: 'https://frontend.invalid',
    healthUrl: 'https://backend.invalid/actuator/health',
    candidateSha: SHA,
    environment: 'acceptance',
    email: 'synthetic@example.invalid',
    password: 'not-recorded',
    timeoutMs: 5,
    fetchImpl,
  })

  assert.equal(streamCancelled, true)
  assert.equal(report.items[0].failureClass, FAILURE_CLASSES.TIMEOUT)
  assert.equal(report.items[1].failureClass, FAILURE_CLASSES.TIMEOUT)
})

test('malformed JSON and exact-shape violations fail without leaking response content', async () => {
  const malformed = new Response('{"email":"leaked@example.invalid"', {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
  const { fetchImpl } = scriptedFetch([
    malformed,
    response(200, { status: 'UP', databaseUrl: 'jdbc:postgresql://secret' }),
  ])
  const report = await runSyntheticProbe({
    baseUrl: 'https://frontend.invalid',
    healthUrl: 'https://backend.invalid/actuator/health',
    candidateSha: SHA,
    environment: 'acceptance',
    email: 'synthetic@example.invalid',
    password: 'not-recorded',
    timeoutMs: 1000,
    fetchImpl,
  })

  assert.deepEqual(report.items.map(item => item.failureClass), [
    FAILURE_CLASSES.MALFORMED_RESPONSE,
    FAILURE_CLASSES.MALFORMED_RESPONSE,
    FAILURE_CLASSES.AUTHENTICATION_UNAVAILABLE,
  ])
  assert.doesNotMatch(JSON.stringify(report), /leaked@example|postgresql|databaseUrl/u)
})

test('cancels unread response bodies for non-200 status and invalid content type', async () => {
  let cancelled = 0
  const unreadResponse = (status, contentType) => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('must-not-be-read'))
    },
    cancel() {
      cancelled += 1
    },
  }), {
    status,
    headers: { 'content-type': contentType },
  })
  const { fetchImpl } = scriptedFetch([
    unreadResponse(401, 'application/json'),
    unreadResponse(200, 'text/plain'),
  ])

  const report = await runSyntheticProbe({
    baseUrl: 'https://frontend.invalid',
    healthUrl: 'https://backend.invalid/actuator/health',
    candidateSha: SHA,
    environment: 'acceptance',
    email: 'synthetic@example.invalid',
    password: 'not-recorded',
    timeoutMs: 1000,
    fetchImpl,
  })

  assert.equal(cancelled, 2)
  assert.deepEqual(report.items.map(item => item.failureClass), [
    FAILURE_CLASSES.AUTHENTICATION_REJECTED,
    FAILURE_CLASSES.MALFORMED_RESPONSE,
    FAILURE_CLASSES.AUTHENTICATION_UNAVAILABLE,
  ])
})

test('cancels a response stream immediately after the 256 KiB size limit is exceeded', async () => {
  let cancelled = 0
  const oversized = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array((256 * 1024) + 1))
    },
    cancel() {
      cancelled += 1
    },
  }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
  const { fetchImpl } = scriptedFetch([
    oversized,
    response(200, { status: 'UP' }),
  ])

  const report = await runSyntheticProbe({
    baseUrl: 'https://frontend.invalid',
    healthUrl: 'https://backend.invalid/actuator/health',
    candidateSha: SHA,
    environment: 'acceptance',
    email: 'synthetic@example.invalid',
    password: 'not-recorded',
    timeoutMs: 1000,
    fetchImpl,
  })

  assert.equal(cancelled, 1)
  assert.equal(report.items[0].failureClass, FAILURE_CLASSES.MALFORMED_RESPONSE)
  assert.equal(report.items[1].status, 'PASS')
})

test('writes only into an owned non-symlink run directory with private permissions', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'synthetic-probe-'))
  const report = createPublicProbeReport({
    candidateSha: SHA,
    environment: 'acceptance',
    startedAt: START,
    endedAt: END,
    items: resultItems(),
  })
  try {
    const output = path.join(root, '.artifacts', 'synthetic-probe', 'run-1', 'report.json')
    await writeSyntheticProbeReport({ repositoryRoot: root, candidateSha: SHA, outputFile: output, report })
    assert.deepEqual(JSON.parse(await readFile(output, 'utf8')), report)
    assert.equal((await lstat(output)).mode & 0o777, 0o600)
    assert.equal((await lstat(path.dirname(output))).mode & 0o777, 0o700)
    assert.equal((await lstat(path.join(path.dirname(output), '.owner.json'))).mode & 0o777, 0o600)

    const outside = await mkdtemp(path.join(os.tmpdir(), 'synthetic-outside-'))
    try {
      const artifactRoot = path.join(root, '.artifacts')
      await rm(artifactRoot, { recursive: true, force: true })
      await symlink(outside, artifactRoot)
      await assert.rejects(
        writeSyntheticProbeReport({ repositoryRoot: root, candidateSha: SHA,
          outputFile: path.join(artifactRoot, 'synthetic-probe', 'run-2', 'report.json'), report }),
        /symlink|safe output/u,
      )
    } finally {
      await rm(outside, { recursive: true, force: true })
    }
  } finally {
    await chmod(root, 0o700).catch(() => {})
    await rm(root, { recursive: true, force: true })
  }
})

test('candidate validation supports SHA-1/SHA-256 and fails closed on fake, dirty or wrong roots', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'synthetic-candidate-'))
  try {
    await assertSyntheticCandidate({
      repositoryRoot: root,
      candidateSha: SHA,
      commandRunner: cleanGitRunner(root),
    })
    await assertSyntheticCandidate({
      repositoryRoot: root,
      candidateSha: SHA_256,
      commandRunner: cleanGitRunner(root, { objectFormat: 'sha256', head: SHA_256 }),
    })
    await assert.rejects(assertSyntheticCandidate({
      repositoryRoot: root,
      candidateSha: 'f'.repeat(40),
      commandRunner: cleanGitRunner(root),
    }), /candidate state is invalid/u)
    await assert.rejects(assertSyntheticCandidate({
      repositoryRoot: root,
      candidateSha: SHA,
      commandRunner: cleanGitRunner(root, { status: '?? untracked-secret.txt\n' }),
    }), /candidate state is invalid/u)
    const otherRoot = await mkdtemp(path.join(os.tmpdir(), 'synthetic-other-root-'))
    try {
      await assert.rejects(assertSyntheticCandidate({
        repositoryRoot: root,
        candidateSha: SHA,
        commandRunner: cleanGitRunner(otherRoot),
      }), /candidate state is invalid/u)
    } finally {
      await rm(otherRoot, { recursive: true, force: true })
    }
    await assert.rejects(assertSyntheticCandidate({
      repositoryRoot: root,
      candidateSha: SHA,
      commandRunner: async () => { throw new Error('git leaked member@example.invalid token=secret') },
    }), error => !/member@example|token=|secret/u.test(error.message))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('report publication rejects path escape, existing targets and cross-candidate ownership', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'synthetic-publication-'))
  const report = createPublicProbeReport({
    candidateSha: SHA, environment: 'acceptance', startedAt: START, endedAt: END, items: resultItems(),
  })
  try {
    await assert.rejects(writeSyntheticProbeReport({
      repositoryRoot: root,
      candidateSha: SHA,
      outputFile: path.join(root, 'outside.json'),
      report,
    }), /safe output/u)

    const run = path.join(root, '.artifacts', 'synthetic-probe', 'owned-run')
    const first = path.join(run, 'first.json')
    await writeSyntheticProbeReport({ repositoryRoot: root, candidateSha: SHA, outputFile: first, report })
    await assert.rejects(writeSyntheticProbeReport({
      repositoryRoot: root, candidateSha: SHA, outputFile: first, report,
    }), /already exists|no-clobber/u)

    const secondSha = '3'.repeat(40)
    const secondReport = createPublicProbeReport({
      candidateSha: secondSha, environment: 'acceptance', startedAt: START, endedAt: END, items: resultItems(),
    })
    await assert.rejects(writeSyntheticProbeReport({
      repositoryRoot: root,
      candidateSha: secondSha,
      outputFile: path.join(run, 'second.json'),
      report: secondReport,
    }), /ownership marker|candidate/u)

    for (const [name, setup] of [
      ['regular.json', file => writeFile(file, 'occupied', 'utf8')],
      ['directory.json', file => mkdir(file)],
      ['symlink.json', file => symlink(first, file)],
    ]) {
      const target = path.join(run, name)
      await setup(target)
      await assert.rejects(writeSyntheticProbeReport({
        repositoryRoot: root, candidateSha: SHA, outputFile: target, report,
      }), /already exists|no-clobber|regular file/u)
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('concurrent report publication is no-clobber: exactly one writer succeeds', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'synthetic-concurrent-'))
  const report = createPublicProbeReport({
    candidateSha: SHA, environment: 'acceptance', startedAt: START, endedAt: END, items: resultItems(),
  })
  const outputFile = path.join(root, '.artifacts', 'synthetic-probe', 'race-run', 'report.json')
  try {
    const results = await Promise.allSettled([
      writeSyntheticProbeReport({ repositoryRoot: root, candidateSha: SHA, outputFile, report }),
      writeSyntheticProbeReport({ repositoryRoot: root, candidateSha: SHA, outputFile, report }),
    ])
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
    assert.equal(results.filter(result => result.status === 'rejected').length, 1)
    assert.deepEqual(JSON.parse(await readFile(outputFile, 'utf8')), report)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('CLI help succeeds without credentials and contains no secret values', async () => {
  const { main } = await import('./run-synthetic-probe.mjs')
  let stdout = ''
  let stderr = ''
  const code = await main({
    argv: ['--help'],
    env: { SECRET_CANARY: 'help-must-not-print-this' },
    stdout: { write: value => { stdout += value } },
    stderr: { write: value => { stderr += value } },
  })
  assert.equal(code, 0)
  assert.match(stdout, /--base-url/u)
  assert.match(stdout, /--candidate-sha/u)
  assert.match(stdout, /--output/u)
  assert.equal(stderr, '')
  assert.doesNotMatch(stdout, /help-must-not-print-this|undefined/u)
})

test('CLI returns nonzero for a written failed report without accessing a service', async () => {
  const { main } = await import('./run-synthetic-probe.mjs')
  const failedReport = createPublicProbeReport({
    candidateSha: SHA,
    environment: 'acceptance',
    startedAt: START,
    endedAt: END,
    items: resultItems({
      health: {
        status: 'FAIL',
        failureClass: FAILURE_CLASSES.UPSTREAM_5XX,
        succeeded: 0,
      },
    }),
  })
  let written = false
  let stdout = ''
  const code = await main({
    argv: [
      '--base-url', 'https://frontend.invalid',
      '--health-url', 'https://backend.invalid/actuator/health',
      '--candidate-sha', SHA,
      '--output', '.artifacts/synthetic-probe/test/report.json',
    ],
    env: {
      SYNTHETIC_EMAIL: 'synthetic@example.invalid',
      SYNTHETIC_PASSWORD: 'not-recorded',
    },
    stdout: { write: value => { stdout += value } },
    probeRunner: async () => failedReport,
    reportWriter: async () => { written = true },
    gitCommandRunner: cleanGitRunner(path.resolve(scriptDirectory, '..', '..')),
  })
  assert.equal(code, 1)
  assert.equal(written, true)
  assert.match(stdout, /FAIL: 2\/3 checks/u)
  assert.doesNotMatch(stdout, /synthetic@example|not-recorded|frontend\.invalid|backend\.invalid/u)
})

test('CLI validates the candidate before probing and again before writing', async () => {
  const { main } = await import('./run-synthetic-probe.mjs')
  const repositoryRoot = path.resolve(scriptDirectory, '..', '..')
  let validation = 0
  let probed = false
  let written = false
  const gitCommandRunner = async (command, args) => {
    const operation = args.join(' ')
    if (operation === 'rev-parse --show-toplevel') {
      validation += 1
      return { stdout: `${repositoryRoot}\n` }
    }
    if (operation === 'rev-parse --show-object-format') return { stdout: 'sha1\n' }
    if (operation === 'rev-parse HEAD') {
      return { stdout: validation === 1 ? `${SHA}\n` : `${'9'.repeat(40)}\n` }
    }
    if (operation === 'status --porcelain=v1 --untracked-files=all') return { stdout: '' }
    throw new Error(`${command} unexpected`)
  }
  await assert.rejects(main({
    argv: [
      '--base-url', 'https://frontend.invalid',
      '--candidate-sha', SHA,
      '--output', '.artifacts/synthetic-probe/test/report.json',
    ],
    env: { SYNTHETIC_EMAIL: 'synthetic@example.invalid', SYNTHETIC_PASSWORD: 'not-recorded' },
    stdout: { write: () => {} },
    gitCommandRunner,
    probeRunner: async () => {
      probed = true
      return createPublicProbeReport({
        candidateSha: SHA, environment: 'acceptance', startedAt: START, endedAt: END, items: resultItems(),
      })
    },
    reportWriter: async () => { written = true },
  }), /candidate state is invalid/u)
  assert.equal(probed, true)
  assert.equal(written, false)

  probed = false
  await assert.rejects(main({
    argv: [
      '--base-url', 'https://frontend.invalid',
      '--candidate-sha', SHA,
      '--output', '.artifacts/synthetic-probe/test/report.json',
    ],
    env: { SYNTHETIC_EMAIL: 'synthetic@example.invalid', SYNTHETIC_PASSWORD: 'not-recorded' },
    stdout: { write: () => {} },
    gitCommandRunner: cleanGitRunner(repositoryRoot, { status: '?? dirty.txt\n' }),
    probeRunner: async () => { probed = true },
    reportWriter: async () => {},
  }), /candidate state is invalid/u)
  assert.equal(probed, false)
})
