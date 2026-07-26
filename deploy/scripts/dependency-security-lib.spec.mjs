import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, truncate, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import {
  buildDependencyScannerPlan,
  createDependencySecurityReport,
  createNotRunScan,
  evaluateDependencySecurity,
  normalizeContainerScan,
  normalizeDependencyCheckReport,
  normalizePnpmAuditReport,
  validateRiskRegister,
} from './dependency-security-lib.mjs'
import {
  assertSafeCandidateInputs,
  assertSafeOutput,
  readBoundedRegularFile,
  runCommand,
  runDependencySecurity as runRawDependencySecurity,
} from './run-dependency-security.mjs'

const NOW = '2026-07-18T12:00:00.000Z'
const SHA = '0123456789abcdef0123456789abcdef01234567'
const SHA256_OID = 'a'.repeat(64)
const OWASP_VERSION = '12.2.2'
const MINIMUM_SAFE_POSTCSS_VERSION = '8.5.18'
const MINIMUM_SAFE_BRACE_EXPANSION_VERSION = '5.0.8'
const COMPATIBLE_MINIMATCH_VERSION = '10.2.5'
const FRONTEND_PACKAGE_JSON = `${JSON.stringify({
  name: 'youth-memory-frontend',
  private: true,
  packageManager: 'pnpm@11.15.1',
})}\n`
const FRONTEND_WORKSPACE_YAML = "packages:\n  - '.'\n\nallowBuilds:\n  esbuild: false\n"

async function fixtureCandidateBlobReader({ repositoryRoot, relativePath }) {
  return readFile(join(repositoryRoot, ...relativePath.split('/')))
}

async function fixtureCandidateStateReader({ candidateSha }) {
  return { candidateSha, clean: true }
}

function runDependencySecurity(options) {
  return runRawDependencySecurity({
    ...options,
    candidateBlobReader: options.candidateBlobReader ?? fixtureCandidateBlobReader,
    candidateStateReader: options.candidateStateReader ?? fixtureCandidateStateReader,
  })
}

function parseTopLevelMapping(source, sectionName) {
  const values = new Map()
  let inSection = false
  for (const line of source.split(/\r?\n/u)) {
    if (/^\S/u.test(line)) {
      inSection = line === `${sectionName}:`
      continue
    }
    if (!inSection) continue
    const entry = /^  ([^:]+):\s+(.+)$/u.exec(line)
    if (entry) values.set(entry[1].replace(/^['"]|['"]$/gu, ''), entry[2])
  }
  return values
}

function compareNumericSemver(left, right) {
  const leftParts = left.split('.').map(Number)
  const rightParts = right.split('.').map(Number)
  assert.equal(leftParts.length, 3)
  assert.equal(rightParts.length, 3)
  assert.ok(leftParts.every(Number.isInteger))
  assert.ok(rightParts.every(Number.isInteger))
  for (let index = 0; index < 3; index += 1) {
    if (leftParts[index] !== rightParts[index]) return leftParts[index] - rightParts[index]
  }
  return 0
}

async function snapshotCandidateBlobReader(repositoryRoot) {
  const inputs = new Map()
  for (const relativePath of [
    'frontend/package.json',
    'frontend/pnpm-lock.yaml',
    'frontend/pnpm-workspace.yaml',
    'backend/pom.xml',
    'config/security/dependency-risk-register.json',
  ]) {
    inputs.set(relativePath, await readFile(join(repositoryRoot, ...relativePath.split('/'))))
  }
  return async ({ relativePath }) => {
    const value = inputs.get(relativePath)
    if (!value) throw new Error(`candidate blob missing: ${relativePath}`)
    return Buffer.from(value)
  }
}

async function createDependencyFixture(prefix) {
  const root = await mkdtemp(join(tmpdir(), prefix))
  await mkdir(join(root, 'frontend'), { recursive: true })
  await mkdir(join(root, 'backend'), { recursive: true })
  await mkdir(join(root, 'config', 'security'), { recursive: true })
  await writeFile(join(root, 'frontend', 'package.json'), FRONTEND_PACKAGE_JSON)
  await writeFile(join(root, 'frontend', 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n")
  await writeFile(join(root, 'frontend', 'pnpm-workspace.yaml'), FRONTEND_WORKSPACE_YAML)
  await writeFile(join(root, 'backend', 'pom.xml'), '<project/>\n')
  await writeFile(join(root, 'config', 'security', 'dependency-risk-register.json'), '{"schemaVersion":1,"entries":[]}')
  return root
}

function dependencyCheckOutputDirectory(args) {
  assert.equal(args.some((argument) => argument.startsWith('-DoutputDirectory=')), false)
  const argument = args.find((value) => value.startsWith('-Dodc.outputDirectory='))
  assert.ok(argument, 'Dependency-Check must receive -Dodc.outputDirectory')
  return argument.slice('-Dodc.outputDirectory='.length)
}

function successfulScannerRunner({ pnpmVersion = '11.15.1', onAudit = async () => {} } = {}) {
  let auditIndex = 0
  return async (command, args) => {
    if (command === 'pnpm' && args.at(-1) === '--version') {
      return { exitCode: 0, stdout: `${pnpmVersion}\n` }
    }
    if (command === 'pnpm') {
      await onAudit(auditIndex)
      auditIndex += 1
      return { exitCode: 0, stdout: JSON.stringify(emptyPnpmAudit()) }
    }
    const directory = dependencyCheckOutputDirectory(args)
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'dependency-check-report.json'), JSON.stringify(emptyDependencyCheck()))
    return { exitCode: 0, stdout: '' }
  }
}

function rawEvidence(commandScope, generatedAt = NOW, hash = 'd'.repeat(64)) {
  return { sha256: hash, generatedAt, commandScope }
}

function pnpmAudit({ severity = 'moderate', advisoryId = 'GHSA-abcd-1234-efgh' } = {}) {
  const counts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0 }
  counts[severity] = 1
  return {
    actions: [],
    advisories: {
      [advisoryId]: {
        id: advisoryId,
        module_name: 'example-package',
        severity,
        title: 'Example advisory',
        url: `https://github.com/advisories/${advisoryId}`,
        cvss: { score: 6.5, vectorString: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:U/C:L/I:L/A:N' },
        cves: ['CVE-2026-1000'],
        findings: [{ version: '1.2.3', paths: ['example-package>transitive-package'] }],
      },
    },
    metadata: { vulnerabilities: counts },
  }
}

function emptyPnpmAudit() {
  return {
    actions: [],
    advisories: {},
    metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0 } },
  }
}

function newPnpmAudit({ advisoryId = 'GHSA-new1-2345-6789', severity = 'moderate' } = {}) {
  const report = pnpmAudit({ advisoryId, severity })
  const advisory = Object.values(report.advisories)[0]
  advisory.id = 1_234_567
  advisory.github_advisory_id = advisoryId
  delete advisory.cvss
  delete advisory.cves
  return report
}

function manyNewPnpmAdvisories(count, severity = 'low') {
  const report = emptyPnpmAudit()
  report.metadata.vulnerabilities[severity] = count
  for (let index = 0; index < count; index += 1) {
    const prefix = index.toString(36).padStart(4, '0')
    const advisoryId = `GHSA-${prefix}-2345-6789`
    const advisory = Object.values(newPnpmAudit({ advisoryId, severity }).advisories)[0]
    report.advisories[advisoryId] = advisory
  }
  return report
}

function officialGhsaEvidence(entries = [
  {
    id: 'GHSA-new1-2345-6789',
    url: 'https://github.com/advisories/GHSA-new1-2345-6789',
    cvssScore: 6.5,
    cvssVector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:U/C:L/I:L/A:N',
    apiFetchedAt: '2026-07-18T11:58:00Z',
    querySha256: 'e'.repeat(64),
    responseSha256: 'f'.repeat(64),
    rateLimit: { remaining: 4_999, limit: 5_000, resetAt: '2026-07-18T13:00:00Z' },
  },
]) {
  return entries
}

function githubApiResponse(id, {
  score = 2.5,
  vector = 'CVSS:3.1/AV:L/AC:H/PR:H/UI:R/S:U/C:L/I:N/A:N',
  url = `https://api.github.com/advisories/${id}`,
  status = 200,
  remaining = '4999',
} = {}) {
  const raw = JSON.stringify({
    ghsa_id: id,
    html_url: `https://github.com/advisories/${id}`,
    cvss: { score, vector_string: vector },
  })
  const encoded = new TextEncoder().encode(raw)
  const headers = new Map([
    ['content-type', 'application/json; charset=utf-8'],
    ['content-length', String(encoded.byteLength)],
    ['x-ratelimit-remaining', remaining],
    ['x-ratelimit-limit', '5000'],
    ['x-ratelimit-reset', '1784379600'],
  ])
  return {
    status,
    url,
    headers: { get: (name) => headers.get(name.toLowerCase()) ?? null },
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(encoded)
        controller.close()
      },
    }),
    text: async () => raw,
  }
}

async function readRegularFilesRecursively(directory) {
  const values = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = join(directory, entry.name)
    if (entry.isDirectory()) values.push(...await readRegularFilesRecursively(file))
    else if (entry.isFile()) values.push({ file, content: await readFile(file, 'utf8') })
  }
  return values
}

function dependencyCheck({ severity = 'LOW', advisoryId = 'CVE-2026-2000' } = {}) {
  return {
    reportSchema: '1.1',
    scanInfo: {
      engineVersion: OWASP_VERSION,
      dataSource: [
        { name: 'NVD API', timestamp: '2026-07-18T08:00:00Z' },
        { name: 'RetireJS Repository', timestamp: '2026-07-18T07:00:00Z' },
      ],
    },
    projectInfo: { name: 'youth-memory-backend' },
    dependencies: [{
      fileName: 'example-backend-2.3.4.jar',
      packages: [{ id: 'pkg:maven/com.example/example-backend@2.3.4' }],
      vulnerabilities: [{
        source: 'NVD',
        name: advisoryId,
        severity,
        cvssv3: {
          baseScore: severity === 'HIGH' ? 8.1 : 3.1,
          exploitabilityScore: 2.8,
          vectorString: 'CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:L/I:N/A:N',
        },
        references: [{ url: `https://nvd.nist.gov/vuln/detail/${advisoryId}` }],
      }],
    }],
  }
}

function emptyDependencyCheck() {
  const report = dependencyCheck()
  report.dependencies[0].vulnerabilities = []
  return report
}

function mandatoryScans(production) {
  return [
    production,
    normalizePnpmAuditReport(emptyPnpmAudit(), {
      scope: 'build', scannerVersion: '10.15.0', completedAt: NOW,
    }),
    normalizeDependencyCheckReport(emptyDependencyCheck()),
  ]
}

function mediumRisk(overrides = {}) {
  return {
    ecosystem: 'pnpm',
    scope: 'production',
    component: 'example-package',
    version: '1.2.3',
    advisory: 'GHSA-abcd-1234-efgh',
    conclusion: '当前调用路径不处理攻击者可控输入，限期升级并持续监控。',
    mitigation: '在边界保留输入长度限制，并在到期日前升级到修复版本。',
    owner: 'security-owner',
    dueDate: '2026-08-10',
    ...overrides,
  }
}

test('pnpm audit keeps production and build findings separate with exact component evidence', () => {
  const production = normalizePnpmAuditReport(pnpmAudit(), {
    scope: 'production',
    scannerVersion: '10.15.0',
    completedAt: '2026-07-18T11:59:00Z',
  })
  const build = normalizePnpmAuditReport(pnpmAudit({ advisoryId: 'GHSA-build-1234-5678' }), {
    scope: 'build',
    scannerVersion: '10.15.0',
    completedAt: '2026-07-18T11:59:30Z',
  })

  assert.equal(production.ecosystem, 'pnpm')
  assert.equal(production.scope, 'production')
  assert.equal(production.databaseUpdatedAt, '2026-07-18T11:59:00.000Z')
  assert.deepEqual(production.findings[0], {
    ecosystem: 'pnpm',
    scope: 'production',
    component: 'example-package',
    version: '1.2.3',
    advisory: 'GHSA-abcd-1234-efgh',
    advisoryUrl: 'https://github.com/advisories/GHSA-abcd-1234-efgh',
    severity: 'MEDIUM',
    cvssScore: 6.5,
    cvssVector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:U/C:L/I:L/A:N',
    exploitability: { status: 'UNKNOWN', score: null, evidence: 'pnpm registry advisory' },
  })
  assert.equal(build.scope, 'build')
  assert.equal(build.findings[0].advisory, 'GHSA-build-1234-5678')
})

test('pnpm parser fails closed on registry errors, empty output and versionless findings', () => {
  const metadata = { scope: 'production', scannerVersion: '10.15.0', completedAt: NOW }
  for (const report of [
    {},
    { error: { code: 'ENETUNREACH', summary: 'registry unavailable' } },
    { advisories: {}, metadata: {} },
    { ...pnpmAudit(), advisories: { x: { ...Object.values(pnpmAudit().advisories)[0], findings: [] } } },
    { ...pnpmAudit(), metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0 } } },
  ]) {
    assert.throws(() => normalizePnpmAuditReport(report, metadata), /pnpm|audit|finding|empty|malformed|count/i)
  }
})

test('pnpm parser prefers a stable GHSA or CVE when the legacy advisory id is numeric', () => {
  const report = pnpmAudit()
  const advisory = Object.values(report.advisories)[0]
  advisory.id = 1_096_727
  advisory.github_advisory_id = 'GHSA-stable-1234-5678'
  const scan = normalizePnpmAuditReport(report, {
    scope: 'production', scannerVersion: '10.15.0', completedAt: NOW,
  })
  assert.equal(scan.findings[0].advisory, 'GHSA-stable-1234-5678')
})

test('new pnpm JSON requires exact official GHSA API evidence for CVSS', () => {
  const evidence = officialGhsaEvidence()
  const scan = normalizePnpmAuditReport(newPnpmAudit(), {
    scope: 'production', scannerVersion: '11.0.0', completedAt: NOW,
    officialAdvisories: evidence,
    rawEvidence: rawEvidence('pnpm audit --prod --json'),
  })
  assert.equal(scan.scanner.name, 'pnpm audit + GitHub Security Advisory API')
  assert.deepEqual(scan.enrichmentScanner, {
    name: 'GitHub Security Advisory API', version: '2022-11-28',
  })
  assert.equal(scan.findings[0].advisory, 'GHSA-new1-2345-6789')
  assert.equal(scan.findings[0].cvssScore, 6.5)
  assert.equal(scan.findings[0].exploitability.score, null)
  assert.equal(scan.findings[0].exploitability.evidence, 'GitHub Security Advisory API')
  assert.deepEqual(scan.advisoryEvidence, evidence.map(({ id, apiFetchedAt, querySha256, responseSha256, rateLimit }) => ({
    id, apiFetchedAt: new Date(apiFetchedAt).toISOString(), querySha256, responseSha256,
    rateLimit: { ...rateLimit, resetAt: new Date(rateLimit.resetAt).toISOString() },
  })))
  assert.deepEqual(scan.databaseSources, [
    { name: 'pnpm registry live advisory response', updatedAt: NOW },
    { name: 'GitHub Security Advisory API', updatedAt: '2026-07-18T11:58:00.000Z' },
  ])
})

test('new pnpm JSON fails closed for missing, rate-limited, mismatched or extra official evidence', () => {
  const metadata = { scope: 'production', scannerVersion: '11.0.0', completedAt: NOW }
  const wrongUrl = officialGhsaEvidence()
  wrongUrl[0].url = 'https://example.invalid/GHSA-new1-2345-6789'
  const rateLimited = officialGhsaEvidence()
  rateLimited[0].rateLimit.remaining = 0
  const extra = officialGhsaEvidence([
    ...officialGhsaEvidence(),
    { ...officialGhsaEvidence()[0], id: 'GHSA-extra-2345-6789', url: 'https://github.com/advisories/GHSA-extra-2345-6789' },
  ])
  for (const officialAdvisories of [
    undefined,
    rateLimited,
    officialGhsaEvidence([]),
    wrongUrl,
    extra,
  ]) {
    assert.throws(() => normalizePnpmAuditReport(newPnpmAudit(), {
      ...metadata, officialAdvisories,
    }), /GHSA|evidence|CVSS|rate.limit|extra|official/i)
  }
})

test('normalized severity uses the higher risk when scanner severity conflicts with CVSS', () => {
  const officialAdvisories = officialGhsaEvidence()
  officialAdvisories[0].cvssScore = 9.8
  const scan = normalizePnpmAuditReport(newPnpmAudit({ severity: 'moderate' }), {
    scope: 'production', scannerVersion: '11.0.0', completedAt: NOW, officialAdvisories,
  })
  assert.equal(scan.findings[0].severity, 'CRITICAL')
})

test('official enrichment can never downgrade an embedded Critical CVSS score', () => {
  const report = pnpmAudit({ severity: 'moderate' })
  report.advisories['GHSA-abcd-1234-efgh'].cvss = {
    score: 9.8, vectorString: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H',
  }
  const lower = officialGhsaEvidence([{
    ...officialGhsaEvidence()[0],
    id: 'GHSA-abcd-1234-efgh', url: 'https://github.com/advisories/GHSA-abcd-1234-efgh',
    cvssScore: 2.5, cvssVector: 'CVSS:3.1/AV:L/AC:H/PR:H/UI:R/S:U/C:L/I:N/A:N',
  }])
  const scan = normalizePnpmAuditReport(report, {
    scope: 'production', scannerVersion: '11.0.0', completedAt: NOW, officialAdvisories: lower,
  })
  assert.equal(scan.findings[0].cvssScore, 9.8)
  assert.equal(scan.findings[0].severity, 'CRITICAL')
  assert.equal(scan.findings[0].exploitability.evidence, 'pnpm registry advisory')
  assert.equal(scan.scanner.name, 'pnpm audit')
  assert.equal(scan.enrichmentScanner, undefined)
  assert.equal(scan.advisoryEvidence, undefined)
  assert.deepEqual(scan.databaseSources, [
    { name: 'pnpm registry live advisory response', updatedAt: NOW },
  ])
})

test('OWASP Dependency-Check captures scanner, every database timestamp and exact Maven package version', () => {
  const scan = normalizeDependencyCheckReport(dependencyCheck())

  assert.equal(scan.ecosystem, 'maven')
  assert.equal(scan.scope, 'backend')
  assert.equal(scan.scanner.name, 'OWASP Dependency-Check')
  assert.equal(scan.scanner.version, OWASP_VERSION)
  assert.deepEqual(scan.databaseSources, [
    { name: 'NVD API', updatedAt: '2026-07-18T08:00:00.000Z' },
    { name: 'RetireJS Repository', updatedAt: '2026-07-18T07:00:00.000Z' },
  ])
  assert.deepEqual(scan.findings[0], {
    ecosystem: 'maven',
    scope: 'backend',
    component: 'com.example:example-backend',
    version: '2.3.4',
    advisory: 'CVE-2026-2000',
    advisoryUrl: 'https://nvd.nist.gov/vuln/detail/CVE-2026-2000',
    severity: 'LOW',
    cvssScore: 3.1,
    cvssVector: 'CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:L/I:N/A:N',
    exploitability: { status: 'UNKNOWN', score: 2.8, evidence: 'OWASP Dependency-Check CVSS' },
  })
})

test('OWASP parser selects the highest complete CVSS candidate as one score-vector-exploitability group', () => {
  const report = dependencyCheck({ severity: 'LOW' })
  const vulnerability = report.dependencies[0].vulnerabilities[0]
  vulnerability.cvssv4 = {
    baseScore: 5,
    exploitabilityScore: 1.1,
    vectorString: 'CVSS:4.0/AV:L/AC:H/AT:P/PR:H/UI:P/VC:L/VI:L/VA:N/SC:N/SI:N/SA:N',
  }
  vulnerability.cvssv3 = {
    baseScore: 9.8,
    exploitabilityScore: 3.9,
    vectorString: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H',
  }

  const finding = normalizeDependencyCheckReport(report).findings[0]

  assert.equal(finding.severity, 'CRITICAL')
  assert.equal(finding.cvssScore, 9.8)
  assert.equal(finding.cvssVector, vulnerability.cvssv3.vectorString)
  assert.equal(finding.exploitability.score, 3.9)
})

test('OWASP parser ignores a malformed newer CVSS candidate when an older candidate is complete', () => {
  const report = dependencyCheck({ severity: 'LOW' })
  const vulnerability = report.dependencies[0].vulnerabilities[0]
  vulnerability.cvssv4 = {
    baseScore: 10,
    exploitabilityScore: 4,
    vectorString: '',
  }
  vulnerability.cvssv3 = {
    baseScore: 8.1,
    exploitabilityScore: 2.2,
    vectorString: 'CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:H/I:H/A:H',
  }

  const finding = normalizeDependencyCheckReport(report).findings[0]

  assert.equal(finding.severity, 'HIGH')
  assert.equal(finding.cvssScore, 8.1)
  assert.equal(finding.cvssVector, vulnerability.cvssv3.vectorString)
  assert.equal(finding.exploitability.score, 2.2)
})

test('OWASP parser breaks equal-score CVSS ties by preferring the newest complete version', () => {
  const report = dependencyCheck({ severity: 'LOW' })
  const vulnerability = report.dependencies[0].vulnerabilities[0]
  vulnerability.cvssv4 = {
    baseScore: 8.1,
    exploitabilityScore: 2.1,
    vectorString: 'CVSS:4.0/AV:N/AC:H/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N',
  }
  vulnerability.cvssv3 = {
    baseScore: 8.1,
    exploitabilityScore: 2.2,
    vectorString: 'CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:H/I:H/A:H',
  }

  const finding = normalizeDependencyCheckReport(report).findings[0]

  assert.equal(finding.cvssScore, 8.1)
  assert.equal(finding.cvssVector, vulnerability.cvssv4.vectorString)
  assert.equal(finding.exploitability.score, 2.1)
})

test('a lower CVSS v4 cannot hide a Critical CVSS v3 behind a Medium risk entry', () => {
  const report = dependencyCheck({ severity: 'LOW' })
  const vulnerability = report.dependencies[0].vulnerabilities[0]
  vulnerability.cvssv4 = {
    baseScore: 5,
    exploitabilityScore: 1.1,
    vectorString: 'CVSS:4.0/AV:L/AC:H/AT:P/PR:H/UI:P/VC:L/VI:L/VA:N/SC:N/SI:N/SA:N',
  }
  vulnerability.cvssv3 = {
    baseScore: 9.8,
    exploitabilityScore: 3.9,
    vectorString: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H',
  }
  const production = normalizePnpmAuditReport(emptyPnpmAudit(), {
    scope: 'production', scannerVersion: '11.15.1', completedAt: NOW,
  })
  const build = normalizePnpmAuditReport(emptyPnpmAudit(), {
    scope: 'build', scannerVersion: '11.15.1', completedAt: NOW,
  })
  const backend = normalizeDependencyCheckReport(report)
  const result = evaluateDependencySecurity({
    scans: [production, build, backend],
    riskRegister: {
      schemaVersion: 1,
      entries: [mediumRisk({
        ecosystem: 'maven',
        scope: 'backend',
        component: 'com.example:example-backend',
        version: '2.3.4',
        advisory: 'CVE-2026-2000',
      })],
    },
    now: NOW,
    maxDatabaseAgeHours: 24,
  })

  assert.equal(result.status, 'FAIL')
  assert.equal(result.counts.CRITICAL, 1)
  assert.match(result.reasons.join('\n'), /Critical|High/)
})

test('OWASP parser reuses CVSS from an alias of the same vulnerability in the same official report', () => {
  const report = dependencyCheck()
  const scored = report.dependencies[0].vulnerabilities[0]
  scored.references.push({
    url: 'https://github.com/advisories/GHSA-same-1234-5678',
  })
  const aliasWithoutCvss = {
    source: 'RETIREJS',
    name: 'GHSA-same-1234-5678',
    severity: 'medium',
    references: [{
      url: 'https://github.com/advisories/GHSA-same-1234-5678',
    }],
  }
  report.dependencies[0].vulnerabilities.push(aliasWithoutCvss)

  const scan = normalizeDependencyCheckReport(report)
  const aliasFinding = scan.findings.find(({ advisory }) => advisory === 'GHSA-same-1234-5678')

  assert.equal(scan.findings.length, 2)
  assert.equal(aliasFinding.severity, 'MEDIUM')
  assert.equal(aliasFinding.cvssScore, 3.1)
  assert.equal(aliasFinding.cvssVector, scored.cvssv3.vectorString)
  assert.match(aliasFinding.exploitability.evidence, /same.*report|alias/i)
})

test('OWASP parser reuses the highest alias CVSS across dependency records in one report', () => {
  const report = dependencyCheck()
  const scored = report.dependencies[0].vulnerabilities[0]
  report.dependencies[0].packages = [{ id: 'pkg:javascript/DOMPurify@3.3.2' }]
  scored.references.push({
    url: 'https://github.com/advisories/GHSA-crss-1234-5678',
  })
  report.dependencies.push({
    fileName: 'stronger-bundle.js',
    packages: [{ id: 'pkg:javascript/DOMPurify@3.3.2' }],
    vulnerabilities: [{
      ...structuredClone(scored),
      cvssv3: {
        ...structuredClone(scored.cvssv3),
        baseScore: 8.1,
        vectorString: 'CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:H/I:H/A:H',
      },
    }],
  }, {
    fileName: 'second-bundle.js',
    packages: [{ id: 'pkg:javascript/DOMPurify@3.3.2' }],
    vulnerabilities: [{
      source: 'RETIREJS',
      name: 'GHSA-crss-1234-5678',
      severity: 'medium',
      references: [{
        url: 'https://github.com/advisories/GHSA-crss-1234-5678',
      }],
    }],
  })

  const scan = normalizeDependencyCheckReport(report)
  const aliasFinding = scan.findings.find(({ advisory }) => advisory === 'GHSA-crss-1234-5678')

  assert.equal(scan.findings.length, 3)
  assert.equal(aliasFinding.severity, 'HIGH')
  assert.equal(aliasFinding.cvssScore, 8.1)
  assert.equal(aliasFinding.cvssVector, 'CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:H/I:H/A:H')
  assert.match(aliasFinding.exploitability.evidence, /same.*report|alias/i)
})

test('OWASP parser uses exact official GHSA CVSS evidence without mapping severity to a score', () => {
  const report = dependencyCheck({ severity: 'MEDIUM', advisoryId: 'CVE-2026-41238' })
  delete report.dependencies[0].vulnerabilities[0].cvssv3
  report.dependencies[0].vulnerabilities[0].references = [{
    url: 'https://github.com/cure53/DOMPurify/security/advisories/GHSA-v9jr-rg53-9pgp',
  }]
  const evidence = officialGhsaEvidence([{
    ...officialGhsaEvidence()[0],
    id: 'GHSA-v9jr-rg53-9pgp',
    url: 'https://github.com/advisories/GHSA-v9jr-rg53-9pgp',
    cvssScore: 6.1,
    cvssVector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N',
  }])

  const scan = normalizeDependencyCheckReport(report, { officialAdvisories: evidence })

  assert.equal(scan.findings[0].advisory, 'CVE-2026-41238')
  assert.equal(scan.findings[0].severity, 'MEDIUM')
  assert.equal(scan.findings[0].cvssScore, 6.1)
  assert.equal(scan.findings[0].exploitability.score, null)
  assert.equal(scan.findings[0].exploitability.evidence, 'GitHub Security Advisory API')
  assert.equal(scan.scanner.name, 'OWASP Dependency-Check + GitHub Security Advisory API')
  assert.equal(scan.advisoryEvidence[0].id, 'GHSA-v9jr-rg53-9pgp')
})

test('OWASP parser fails closed when a finding has neither report CVSS nor exact official GHSA evidence', () => {
  const report = dependencyCheck({ severity: 'MEDIUM', advisoryId: 'CVE-2026-41238' })
  delete report.dependencies[0].vulnerabilities[0].cvssv3
  report.dependencies[0].vulnerabilities[0].references = [{
    url: 'https://github.com/cure53/DOMPurify/security/advisories/GHSA-v9jr-rg53-9pgp',
  }]

  assert.throws(() => normalizeDependencyCheckReport(report), /CVSS|GHSA|official|evidence/i)
})

test('OWASP parser fails closed when dependency inventory or database metadata is absent', () => {
  for (const report of [
    {},
    { ...dependencyCheck(), dependencies: [] },
    { ...dependencyCheck(), scanInfo: { engineVersion: '12.1.0', dataSource: [] } },
    { ...dependencyCheck(), dependencies: [{ fileName: 'mystery.jar', packages: [], vulnerabilities: dependencyCheck().dependencies[0].vulnerabilities }] },
  ]) {
    assert.throws(() => normalizeDependencyCheckReport(report), /Dependency-Check|dependency|database|package|malformed/i)
  }
})

test('OWASP parser requires the exact pinned engine version', () => {
  for (const engineVersion of ['12.1.0', '', '99.0.0-fake']) {
    const report = dependencyCheck()
    report.scanInfo.engineVersion = engineVersion
    assert.throws(() => normalizeDependencyCheckReport(report), /12\.2\.2|version|engine/i)
  }
})

test('OWASP parser recognizes the structured known-exploited vulnerability marker', () => {
  const report = dependencyCheck({ severity: 'HIGH' })
  report.dependencies[0].vulnerabilities[0].knownExploitedVulnerability = {
    dateAdded: '2026-07-01',
    requiredAction: 'Apply mitigations',
  }
  const scan = normalizeDependencyCheckReport(report)
  assert.equal(scan.findings[0].exploitability.status, 'KNOWN_EXPLOITED')
  assert.match(scan.findings[0].exploitability.evidence, /known exploited/i)
})

test('container input is optional but normalized reports remain exact and scanner-agnostic', () => {
  const scan = normalizeContainerScan({
    schemaVersion: 1,
    scanner: { name: 'Trivy', version: '0.65.0', databaseUpdatedAt: '2026-07-18T09:00:00Z' },
    image: { reference: 'youth-memory-backend:candidate', digest: `sha256:${'a'.repeat(64)}` },
    findings: [{
      component: 'libssl3', version: '3.1.0-r0', advisory: 'CVE-2026-3000',
      advisoryUrl: 'https://example.invalid/CVE-2026-3000', severity: 'LOW',
      cvssScore: 2.7, cvssVector: 'CVSS:3.1/AV:L', exploitability: 'NO_KNOWN_EXPLOIT',
    }],
  })

  assert.equal(scan.ecosystem, 'container')
  assert.equal(scan.scope, 'youth-memory-backend:candidate')
  assert.equal(scan.imageDigest, `sha256:${'a'.repeat(64)}`)
  assert.equal(scan.findings[0].exploitability.status, 'NO_KNOWN_EXPLOIT')
  assert.throws(() => normalizeContainerScan({ schemaVersion: 1, scanner: {}, image: {}, findings: [] }), /container|scanner|image|malformed/i)
})

test('Critical and High findings always fail and cannot be risk accepted', () => {
  for (const severity of ['critical', 'high']) {
    const scan = normalizePnpmAuditReport(pnpmAudit({ severity }), {
      scope: 'production', scannerVersion: '10.15.0', completedAt: NOW,
    })
    const result = evaluateDependencySecurity({
      scans: mandatoryScans(scan),
      riskRegister: { schemaVersion: 1, entries: [mediumRisk()] },
      now: NOW,
      maxDatabaseAgeHours: 24,
    })
    assert.equal(result.status, 'FAIL')
    assert.equal(result.counts[severity.toUpperCase()], 1)
    assert.match(result.reasons.join('\n'), /Critical|High|不可接受|risk/i)
  }
})

test('every Medium finding requires one exact, complete and unexpired risk entry', () => {
  const scan = normalizePnpmAuditReport(pnpmAudit(), {
    scope: 'production', scannerVersion: '10.15.0', completedAt: NOW,
  })
  const pass = evaluateDependencySecurity({
    scans: mandatoryScans(scan), riskRegister: { schemaVersion: 1, entries: [mediumRisk()] }, now: NOW,
    maxDatabaseAgeHours: 24,
  })
  assert.equal(pass.status, 'PASS')
  assert.deepEqual(pass.counts, { CRITICAL: 0, HIGH: 0, MEDIUM: 1, LOW: 0, UNKNOWN: 0 })
  assert.equal(pass.riskDecisions.length, 1)

  for (const entries of [
    [],
    [mediumRisk({ version: '1.2.4' })],
    [mediumRisk(), mediumRisk({ advisory: 'GHSA-extra-1234-5678' })],
    [mediumRisk({ dueDate: '2026-07-17' })],
    [mediumRisk({ owner: '' })],
  ]) {
    const result = evaluateDependencySecurity({
      scans: mandatoryScans(scan), riskRegister: { schemaVersion: 1, entries }, now: NOW,
      maxDatabaseAgeHours: 24,
    })
    assert.equal(result.status, 'FAIL')
    assert.notEqual(result.reasons.length, 0)
  }
})

test('risk register rejects duplicate, unsupported, malformed and already expired entries', () => {
  for (const register of [
    null,
    { schemaVersion: 2, entries: [] },
    { schemaVersion: 1, entries: [mediumRisk(), mediumRisk()] },
    { schemaVersion: 1, entries: [{ ...mediumRisk(), ecosystem: 'unknown' }] },
    { schemaVersion: 1, entries: [{ ...mediumRisk(), dueDate: '18/07/2026' }] },
    { schemaVersion: 1, entries: [{ ...mediumRisk(), dueDate: '2026-02-30' }] },
    { schemaVersion: 1, entries: [mediumRisk({ dueDate: '2026-07-17' })] },
  ]) {
    assert.throws(() => validateRiskRegister(register, { now: NOW }), /risk|register|duplicate|expired|dueDate|ecosystem/i)
  }
})

test('stale, malformed and unavailable scanners are NOT_RUN and never reported as zero vulnerabilities', () => {
  const stale = normalizePnpmAuditReport(emptyPnpmAudit(), {
    scope: 'production', scannerVersion: '10.15.0', completedAt: '2026-07-10T00:00:00Z',
  })
  const unavailable = createNotRunScan({
    ecosystem: 'maven', scope: 'backend', scannerName: 'OWASP Dependency-Check',
    scannerVersion: '12.1.0', reason: 'scanner execution failed',
  })
  const result = evaluateDependencySecurity({
    scans: [stale, normalizePnpmAuditReport(emptyPnpmAudit(), {
      scope: 'build', scannerVersion: '10.15.0', completedAt: NOW,
    }), unavailable], riskRegister: { schemaVersion: 1, entries: [] }, now: NOW,
    maxDatabaseAgeHours: 24,
  })

  assert.equal(result.status, 'NOT_RUN')
  assert.equal(result.counts, null)
  assert.match(result.reasons.join('\n'), /stale|not.run|failed|database/i)
})

test('missing a mandatory frontend or backend scan is NOT_RUN, not a clean result', () => {
  const production = normalizePnpmAuditReport(emptyPnpmAudit(), {
    scope: 'production', scannerVersion: '10.15.0', completedAt: NOW,
  })
  const result = evaluateDependencySecurity({
    scans: [production], riskRegister: { schemaVersion: 1, entries: [] }, now: NOW,
    maxDatabaseAgeHours: 24,
  })
  assert.equal(result.status, 'NOT_RUN')
  assert.equal(result.counts, null)
  assert.match(result.reasons.join('\n'), /frontend.build|maven.backend|mandatory/i)
})

test('final report binds candidate SHA, scanner evidence and input hashes without leaking raw scanner fields', () => {
  const production = normalizePnpmAuditReport(emptyPnpmAudit(), {
    scope: 'production', scannerVersion: '10.15.0', completedAt: NOW,
    rawEvidence: rawEvidence('pnpm audit --prod --json --registry=https://registry.npmjs.org/'),
  })
  const backend = normalizeDependencyCheckReport(emptyDependencyCheck(), {
    rawEvidence: rawEvidence('mvn dependency-check:check --format JSON'),
  })
  const build = normalizePnpmAuditReport(emptyPnpmAudit(), {
    scope: 'build', scannerVersion: '10.15.0', completedAt: NOW,
    rawEvidence: rawEvidence('pnpm audit --dev --json --registry=https://registry.npmjs.org/'),
  })
  const evaluation = evaluateDependencySecurity({
    scans: [production, build, backend], riskRegister: { schemaVersion: 1, entries: [] }, now: NOW,
    maxDatabaseAgeHours: 24,
  })
  const report = createDependencySecurityReport({
    candidateSha: SHA,
    generatedAt: NOW,
    hashes: {
      packageJsonSha256: '0'.repeat(64),
      pnpmLockSha256: 'a'.repeat(64),
      pnpmWorkspaceSha256: '1'.repeat(64),
      backendPomSha256: 'b'.repeat(64),
      riskRegisterSha256: 'c'.repeat(64),
    },
    scans: [production, build, backend],
    evaluation,
  })

  assert.equal(report.candidateSha, SHA)
  assert.equal(report.inputs.packageJsonSha256, '0'.repeat(64))
  assert.equal(report.inputs.pnpmLockSha256, 'a'.repeat(64))
  assert.equal(report.inputs.pnpmWorkspaceSha256, '1'.repeat(64))
  assert.equal(report.inputs.backendPomSha256, 'b'.repeat(64))
  assert.equal(report.inputs.riskRegisterSha256, 'c'.repeat(64))
  assert.equal(report.scans[0].rawEvidence.commandScope,
    'pnpm audit --prod --json --registry=https://registry.npmjs.org/')
  assert.match(report.scans[2].rawEvidence.sha256, /^[0-9a-f]{64}$/)
  assert.equal(report.scans[0].scanner.version, '10.15.0')
  assert.equal(report.scans[2].databaseUpdatedAt, '2026-07-18T07:00:00.000Z')
  assert.doesNotMatch(JSON.stringify(report), /token|password|Authorization|filePath|transitive-package/i)
  assert.throws(() => createDependencySecurityReport({
    candidateSha: 'short', generatedAt: NOW,
    hashes: {
      packageJsonSha256: '0'.repeat(64), pnpmLockSha256: 'a'.repeat(64),
      pnpmWorkspaceSha256: '1'.repeat(64),
      backendPomSha256: 'b'.repeat(64), riskRegisterSha256: 'c'.repeat(64),
    },
    scans: [], evaluation,
  }), /SHA/i)
  assert.equal(createDependencySecurityReport({
    candidateSha: SHA256_OID,
    generatedAt: NOW,
    hashes: {
      packageJsonSha256: '0'.repeat(64), pnpmLockSha256: 'a'.repeat(64),
      pnpmWorkspaceSha256: '1'.repeat(64),
      backendPomSha256: 'b'.repeat(64), riskRegisterSha256: 'c'.repeat(64),
    },
    scans: [production, build, backend],
    evaluation,
  }).candidateSha, SHA256_OID)
})

test('final report rejects a mandatory PASS scan without raw evidence binding', () => {
  const production = normalizePnpmAuditReport(emptyPnpmAudit(), {
    scope: 'production', scannerVersion: '10.15.0', completedAt: NOW,
  })
  assert.throws(() => createDependencySecurityReport({
    candidateSha: SHA,
    generatedAt: NOW,
    hashes: {
      packageJsonSha256: '0'.repeat(64), pnpmLockSha256: 'a'.repeat(64),
      pnpmWorkspaceSha256: '1'.repeat(64),
      backendPomSha256: 'b'.repeat(64), riskRegisterSha256: 'c'.repeat(64),
    },
    scans: [production],
    evaluation: { status: 'NOT_RUN', counts: null, reasons: [], riskDecisions: [] },
  }), /raw scanner evidence|SHA-256/i)
})

test('scanner plan uses separate pnpm scopes and the pinned Maven profile without ignoring registry failures', () => {
  assert.deepEqual(buildDependencyScannerPlan({ repositoryRoot: '/repo', rawDirectory: '/raw' }), [
    {
      id: 'frontend-production', command: 'pnpm',
      args: ['audit', '--prod', '--json', '--registry=https://registry.npmjs.org/'],
      cwd: '/repo/frontend', output: '/raw/pnpm-production.json',
      evidenceCommand: 'pnpm audit --prod --json --registry=https://registry.npmjs.org/',
    },
    {
      id: 'frontend-build', command: 'pnpm',
      args: ['audit', '--dev', '--json', '--registry=https://registry.npmjs.org/'],
      cwd: '/repo/frontend', output: '/raw/pnpm-build.json',
      evidenceCommand: 'pnpm audit --dev --json --registry=https://registry.npmjs.org/',
    },
    {
      id: 'backend', command: 'mvn',
      args: [
        '-f', '/repo/backend/pom.xml', '-Pdependency-security',
        'org.owasp:dependency-check-maven:check',
        '-Dformats=JSON', '-DfailBuildOnCVSS=11', '-DprettyPrint=true',
        '-Dodc.outputDirectory=/raw/dependency-check',
      ],
      cwd: '/repo', output: '/raw/dependency-check/dependency-check-report.json',
      evidenceCommand: 'mvn dependency-check:check --format JSON',
    },
  ])
  const external = buildDependencyScannerPlan({
    repositoryRoot: '/repo', rawDirectory: '/raw',
    pnpmCommand: '/opt/pnpm-11', pnpmCommandArgs: ['--fixed-wrapper'],
  })
  assert.equal(external[0].command, '/opt/pnpm-11')
  assert.deepEqual(external[0].args, [
    '--fixed-wrapper', 'audit', '--prod', '--json', '--registry=https://registry.npmjs.org/',
  ])
  assert.deepEqual(external[1].args, [
    '--fixed-wrapper', 'audit', '--dev', '--json', '--registry=https://registry.npmjs.org/',
  ])
})

test('repository pins OWASP Dependency-Check and has no stale frontend Medium risk entry', async () => {
  const pom = await readFile(new URL('../../backend/pom.xml', import.meta.url), 'utf8')
  const register = JSON.parse(await readFile(new URL('../../config/security/dependency-risk-register.json', import.meta.url), 'utf8'))
  const suppressions = await readFile(new URL('../../config/security/dependency-check-suppressions.xml', import.meta.url), 'utf8')
  assert.match(pom, /<owasp-dependency-check\.version>12\.2\.2<\/owasp-dependency-check\.version>/)
  assert.match(pom, /<id>dependency-security<\/id>/)
  assert.match(pom, /<artifactId>dependency-check-maven<\/artifactId>/)
  assert.match(pom, /<version>\$\{owasp-dependency-check\.version\}<\/version>/)
  assert.match(pom, /<nvdApiKeyEnvironmentVariable>NVD_API_KEY<\/nvdApiKeyEnvironmentVariable>/)
  assert.match(pom, /<version>3\.5\.16<\/version>/)
  assert.match(pom, /<tomcat\.version>10\.1\.57<\/tomcat\.version>/)
  assert.match(pom, /<postgresql\.version>42\.7\.13<\/postgresql\.version>/)
  assert.match(pom, /<commons-lang3\.version>3\.20\.0<\/commons-lang3\.version>/)
  assert.match(pom, /<log4j2\.version>2\.26\.1<\/log4j2\.version>/)
  assert.match(pom, /<okhttp\.version>5\.4\.0<\/okhttp\.version>/)
  assert.match(pom, /<springdoc-openapi\.version>2\.8\.17<\/springdoc-openapi\.version>/)
  assert.match(pom, /<jackson-bom\.version>2\.21\.5<\/jackson-bom\.version>/)
  assert.match(pom, /dependency-check-suppressions\.xml/)
  assert.match(suppressions, /pkg:maven\/org\.jetbrains\.kotlin\/kotlin-stdlib@1\.9\.25/)
  assert.match(suppressions, /CVE-2026-53914/)
  assert.match(suppressions, /CVE-2020-29582/)
  assert.doesNotThrow(() => validateRiskRegister(register, { now: NOW }))
  assert.deepEqual(register.entries, [])
})

test('repository resolves PostCSS to one exact version at or above the patched advisory floor', async () => {
  const workspace = await readFile(new URL('../../frontend/pnpm-workspace.yaml', import.meta.url), 'utf8')
  const lockfile = await readFile(new URL('../../frontend/pnpm-lock.yaml', import.meta.url), 'utf8')
  const guide = await readFile(new URL('../../docs/依赖与供应链安全.md', import.meta.url), 'utf8')
  const workspaceVersion = parseTopLevelMapping(workspace, 'overrides').get('postcss')
  const lockfileOverride = parseTopLevelMapping(lockfile, 'overrides').get('postcss')
  const lockfileVersions = new Set(
    [...lockfile.matchAll(/^  postcss@([^:\s]+):$/gmu)].map(match => match[1]),
  )

  assert.equal(workspaceVersion, '8.5.18')
  assert.ok(compareNumericSemver(workspaceVersion, MINIMUM_SAFE_POSTCSS_VERSION) >= 0)
  assert.equal(lockfileOverride, workspaceVersion)
  assert.deepEqual(lockfileVersions, new Set([workspaceVersion]))
  assert.doesNotMatch(lockfile, /postcss@8\.5\.(?:1[0-7]|[0-9])\b/u)
  assert.doesNotMatch(lockfile, /vue-template-compiler/)
  assert.match(
    guide,
    /PostCSS.*全局 override.*8\.5\.18.*GHSA-r28c-9q8g-f849.*<=\s*8\.5\.17.*>=\s*8\.5\.18/su,
  )
})

test('repository resolves brace-expansion globally to one exact patched version', async () => {
  const workspace = await readFile(new URL('../../frontend/pnpm-workspace.yaml', import.meta.url), 'utf8')
  const lockfile = await readFile(new URL('../../frontend/pnpm-lock.yaml', import.meta.url), 'utf8')
  const guide = await readFile(new URL('../../docs/依赖与供应链安全.md', import.meta.url), 'utf8')
  const workspaceOverrides = parseTopLevelMapping(workspace, 'overrides')
  const lockfileOverrides = parseTopLevelMapping(lockfile, 'overrides')
  const workspaceVersion = workspaceOverrides.get('brace-expansion')
  const lockfileVersions = new Set(
    [...lockfile.matchAll(/^  brace-expansion@([^:\s]+):$/gmu)].map(match => match[1]),
  )

  assert.equal(workspaceVersion, '5.0.8')
  assert.ok(compareNumericSemver(workspaceVersion, MINIMUM_SAFE_BRACE_EXPANSION_VERSION) >= 0)
  assert.equal(lockfileOverrides.get('brace-expansion'), workspaceVersion)
  assert.deepEqual(lockfileVersions, new Set([workspaceVersion]))
  assert.equal(
    [...workspaceOverrides.keys()].filter(key => key.endsWith('>brace-expansion')).length,
    0,
  )
  assert.doesNotMatch(lockfile, /brace-expansion@(?:[0-4]\.|5\.0\.[0-7]\b)/u)
  assert.match(
    guide,
    /brace-expansion.*全局 override.*5\.0\.8.*GHSA-mh99-v99m-4gvg.*<=\s*5\.0\.7.*>=\s*5\.0\.8/su,
  )
})

test('repository resolves minimatch globally to the brace-expansion named-export consumer', async () => {
  const workspace = await readFile(new URL('../../frontend/pnpm-workspace.yaml', import.meta.url), 'utf8')
  const lockfile = await readFile(new URL('../../frontend/pnpm-lock.yaml', import.meta.url), 'utf8')
  const guide = await readFile(new URL('../../docs/依赖与供应链安全.md', import.meta.url), 'utf8')
  const workspaceVersion = parseTopLevelMapping(workspace, 'overrides').get('minimatch')
  const lockfileOverride = parseTopLevelMapping(lockfile, 'overrides').get('minimatch')
  const lockfileVersions = new Set(
    [...lockfile.matchAll(/^  minimatch@([^:\s(]+)(?:\([^:]+)?[:']?$/gmu)].map(match => match[1]),
  )

  assert.equal(workspaceVersion, COMPATIBLE_MINIMATCH_VERSION)
  assert.equal(lockfileOverride, workspaceVersion)
  assert.deepEqual(lockfileVersions, new Set([workspaceVersion]))
  assert.doesNotMatch(lockfile, /minimatch@9\.0\.9\b/u)
  assert.match(
    guide,
    /minimatch.*全局 override.*10\.2\.5.*brace-expansion.*5\.0\.8.*named `expand`/su,
  )
})

test('repository pins the pnpm 11 toolchain and keeps security overrides in pnpm workspace config', async () => {
  const packageJson = JSON.parse(await readFile(new URL('../../frontend/package.json', import.meta.url), 'utf8'))
  const workspace = await readFile(new URL('../../frontend/pnpm-workspace.yaml', import.meta.url), 'utf8')
  const dockerfile = await readFile(new URL('../../frontend/Dockerfile', import.meta.url), 'utf8')
  const cnb = await readFile(new URL('../../.cnb.yml', import.meta.url), 'utf8')
  const ide = await readFile(new URL('../../.ide/Dockerfile', import.meta.url), 'utf8')

  assert.equal(packageJson.packageManager, 'pnpm@11.15.1')
  assert.equal(packageJson.engines.node, '>=22.13')
  assert.equal(packageJson.pnpm, undefined)
  assert.match(workspace, /^overrides:/mu)
  assert.match(workspace, /^allowBuilds:/mu)
  assert.match(workspace, /^  esbuild: false$/mu)
  assert.doesNotMatch(workspace, /^ignoredBuiltDependencies:/mu)
  assert.match(dockerfile, /corepack prepare pnpm@11\.15\.1 --activate/)
  assert.match(dockerfile, /COPY frontend\/package\.json frontend\/pnpm-lock\.yaml frontend\/pnpm-workspace\.yaml/)
  assert.match(cnb, /image: node:22/)
  assert.match(ide, /node_22\.x/)
})

test('supply-chain guide documents the executable gate and fail-closed semantics', async () => {
  const guide = await readFile(new URL('../../docs/依赖与供应链安全.md', import.meta.url), 'utf8')
  const cli = await readFile(new URL('./run-dependency-security.mjs', import.meta.url), 'utf8')
  assert.match(guide, /run-dependency-security\.mjs/)
  assert.match(guide, /pnpm audit --prod --json/)
  assert.match(guide, /pnpm audit --dev --json/)
  assert.match(guide, /https:\/\/registry\.npmjs\.org\//)
  assert.match(guide, /dependency-security/)
  assert.match(guide, /Critical.*0.*High.*0/is)
  assert.match(guide, /Medium.*component.*version.*advisory/is)
  assert.match(guide, /extra|多余/i)
  assert.match(guide, /stale|过期/i)
  assert.match(guide, /NOT_RUN/)
  assert.match(guide, /数据库.*24.*小时/is)
  assert.match(guide, /candidateSha/)
  assert.match(guide, /packageJsonSha256/)
  assert.match(guide, /pnpmLockSha256/)
  assert.match(guide, /pnpmWorkspaceSha256/)
  assert.match(guide, /backendPomSha256/)
  assert.match(guide, /riskRegisterSha256/)
  assert.match(guide, /--container-report/)
  assert.match(guide, /--pnpm-command/)
  assert.match(guide, /GITHUB_TOKEN/)
  assert.match(guide, /querySha256.*responseSha256/is)
  assert.doesNotMatch(guide, /--pnpm-ghsa-enrichment/)
  assert.match(guide, /pnpm\s*11\.15\.1/is)
  assert.match(guide, /packageManager.*pnpm --version.*一致/is)
  assert.match(guide, /敏感|凭据|令牌/)
  assert.doesNotMatch(guide, /vue-template-compiler@2\.7\.16/)
  assert.doesNotMatch(cli, /--risk-register/)
})

test('CLI orchestration writes a candidate-bound PASS report from three real scanner JSON channels', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-dependency-security-'))
  try {
    await mkdir(join(root, 'frontend'), { recursive: true })
    await mkdir(join(root, 'backend'), { recursive: true })
    await mkdir(join(root, 'config', 'security'), { recursive: true })
    await writeFile(join(root, 'frontend', 'package.json'), FRONTEND_PACKAGE_JSON)
    await writeFile(join(root, 'frontend', 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n")
    await writeFile(join(root, 'frontend', 'pnpm-workspace.yaml'), FRONTEND_WORKSPACE_YAML)
    await writeFile(join(root, 'backend', 'pom.xml'), '<project/>\n')
    await writeFile(join(root, 'config', 'security', 'dependency-risk-register.json'), JSON.stringify({
      schemaVersion: 1, entries: [],
    }))
    const calls = []
    const fetchCalls = []
    const outputFile = join(root, '.artifacts', 'dependency-security', 'sec-03.json')
    const report = await runDependencySecurity({
      repositoryRoot: root,
      candidateSha: SHA,
      outputFile,
      now: () => new Date(NOW),
      maxDatabaseAgeHours: 24,
      githubToken: 'test-secret-token',
      fetchImpl: async (url, options) => {
        fetchCalls.push([url, options])
        return githubApiResponse('GHSA-new1-2345-6789')
      },
      commandRunner: async (command, args, options) => {
        calls.push([command, args, options.cwd])
        if (command === 'pnpm' && args[0] === '--version') return { exitCode: 0, stdout: '11.15.1\n' }
        if (command === 'pnpm') return { exitCode: 1, stdout: JSON.stringify(newPnpmAudit({ severity: 'low' })) }
        if (command === 'mvn') {
          const directory = dependencyCheckOutputDirectory(args)
          await mkdir(directory, { recursive: true })
          await writeFile(join(directory, 'dependency-check-report.json'), JSON.stringify(emptyDependencyCheck()))
          return { exitCode: 0, stdout: '' }
        }
        throw new Error('unexpected command')
      },
    })

    assert.equal(report.status, 'PASS')
    assert.deepEqual(report.scans.map(({ ecosystem, scope }) => [ecosystem, scope]), [
      ['pnpm', 'production'], ['pnpm', 'build'], ['maven', 'backend'],
    ])
    assert.equal(JSON.parse(await readFile(outputFile, 'utf8')).candidateSha, SHA)
    assert.match(JSON.parse(await readFile(outputFile, 'utf8')).inputs.packageJsonSha256, /^[0-9a-f]{64}$/)
    assert.match(JSON.parse(await readFile(outputFile, 'utf8')).inputs.pnpmWorkspaceSha256, /^[0-9a-f]{64}$/)
    assert.match(JSON.parse(await readFile(outputFile, 'utf8')).inputs.riskRegisterSha256, /^[0-9a-f]{64}$/)
    assert.equal(report.scans[0].scanner.name, 'pnpm audit + GitHub Security Advisory API')
    assert.equal(report.scans[0].scanner.version, '11.15.1')
    assert.match(report.scans[0].rawEvidence.sha256, /^[0-9a-f]{64}$/)
    assert.match(report.scans[0].advisoryEvidence[0].querySha256, /^[0-9a-f]{64}$/)
    assert.match(report.scans[0].advisoryEvidence[0].responseSha256, /^[0-9a-f]{64}$/)
    assert.equal(fetchCalls.length, 2)
    assert.equal(fetchCalls[0][1].headers.Authorization, 'Bearer test-secret-token')
    assert.doesNotMatch(JSON.stringify(report), /test-secret-token|Authorization/)
    assert.equal((await stat(outputFile)).mode & 0o777, 0o600)
    const artifacts = await readdir(join(root, '.artifacts', 'dependency-security'))
    const rawName = artifacts.find((name) => name.startsWith('raw-'))
    assert.ok(rawName)
    assert.equal((await stat(join(root, '.artifacts', 'dependency-security', rawName))).mode & 0o777, 0o700)
    assert.equal((await stat(join(root, '.artifacts', 'dependency-security', rawName, 'pnpm-production.json'))).mode & 0o777, 0o600)
    assert.deepEqual(calls.map(([command, args]) => [command, args.slice(0, 3)]), [
      ['pnpm', ['--version']],
      ['pnpm', ['audit', '--prod', '--json']],
      ['pnpm', ['audit', '--dev', '--json']],
      ['mvn', ['-f', join(root, 'backend', 'pom.xml'), '-Pdependency-security']],
    ])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('CLI evaluates database freshness only after every scanner has completed', async () => {
  const root = await createDependencyFixture('ym-dependency-evaluation-clock-')
  const instants = [
    '2026-07-18T12:00:00Z',
    '2026-07-18T12:01:00Z',
    '2026-07-18T12:02:00Z',
    '2026-07-18T12:03:00Z',
  ]
  try {
    const report = await runDependencySecurity({
      repositoryRoot: root,
      candidateSha: SHA,
      outputFile: join(root, '.artifacts', 'dependency-security', 'sec-03.json'),
      now: () => new Date(instants.shift()),
      commandRunner: successfulScannerRunner(),
    })

    assert.equal(report.status, 'PASS')
    assert.equal(report.generatedAt, '2026-07-18T12:03:00.000Z')
    for (const scan of report.scans) {
      for (const source of scan.databaseSources) {
        assert.ok(Date.parse(source.updatedAt) <= Date.parse(report.generatedAt))
      }
    }
    assert.equal(instants.length, 0)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('CLI refuses to audit with a pnpm binary that differs from the packageManager declaration', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-dependency-pnpm-version-'))
  try {
    await mkdir(join(root, 'frontend'), { recursive: true })
    await mkdir(join(root, 'backend'), { recursive: true })
    await mkdir(join(root, 'config', 'security'), { recursive: true })
    await writeFile(join(root, 'frontend', 'package.json'), FRONTEND_PACKAGE_JSON)
    await writeFile(join(root, 'frontend', 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n")
    await writeFile(join(root, 'frontend', 'pnpm-workspace.yaml'), FRONTEND_WORKSPACE_YAML)
    await writeFile(join(root, 'backend', 'pom.xml'), '<project/>\n')
    await writeFile(join(root, 'config', 'security', 'dependency-risk-register.json'), '{"schemaVersion":1,"entries":[]}')
    const calls = []
    const outputFile = join(root, '.artifacts', 'dependency-security', 'sec-03.json')
    const report = await runDependencySecurity({
      repositoryRoot: root,
      candidateSha: SHA,
      outputFile,
      now: () => new Date(NOW),
      commandRunner: async (command, args) => {
        calls.push([command, args])
        if (command === 'pnpm' && args[0] === '--version') return { exitCode: 0, stdout: '10.15.0\n' }
        if (command === 'mvn') return { exitCode: 2, stdout: '' }
        throw new Error('pnpm audit must not run with a mismatched binary')
      },
    })

    assert.equal(report.status, 'NOT_RUN')
    assert.equal(report.result.counts, null)
    assert.equal(calls.filter(([command, args]) => command === 'pnpm' && args[0] === 'audit').length, 0)
    assert.match(report.result.reasons.join('\n'), /pnpm|mandatory|not.run/i)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('CLI rejects a worktree input whose bytes differ from the candidate Git blob', async () => {
  const root = await createDependencyFixture('ym-dependency-candidate-mismatch-')
  try {
    const candidateBlobReader = await snapshotCandidateBlobReader(root)
    await writeFile(join(root, 'frontend', 'package.json'), FRONTEND_PACKAGE_JSON.replace('11.15.1', '11.15.2'))
    let commandCalls = 0
    await assert.rejects(runDependencySecurity({
      repositoryRoot: root,
      candidateSha: SHA,
      outputFile: join(root, '.artifacts', 'dependency-security', 'sec-03.json'),
      candidateBlobReader,
      commandRunner: async (...args) => {
        commandCalls += 1
        return successfulScannerRunner({ pnpmVersion: '11.15.2' })(...args)
      },
      now: () => new Date(NOW),
    }), /candidate.*(?:differ|match)|worktree.*candidate/i)
    assert.equal(commandCalls, 0)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('CLI rejects a missing candidate Git blob before invoking any scanner', async () => {
  const root = await createDependencyFixture('ym-dependency-candidate-missing-')
  try {
    let commandCalls = 0
    await assert.rejects(runDependencySecurity({
      repositoryRoot: root,
      candidateSha: SHA,
      outputFile: join(root, '.artifacts', 'dependency-security', 'sec-03.json'),
      candidateBlobReader: async ({ relativePath }) => {
        if (relativePath === 'frontend/pnpm-lock.yaml') throw new Error('candidate blob missing')
        return fixtureCandidateBlobReader({ repositoryRoot: root, relativePath })
      },
      commandRunner: async () => {
        commandCalls += 1
        return { exitCode: 0, stdout: '' }
      },
      now: () => new Date(NOW),
    }), /candidate blob.*missing|candidate input/i)
    assert.equal(commandCalls, 0)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('CLI detects a candidate input rewritten and restored while scanners run', async () => {
  const root = await createDependencyFixture('ym-dependency-candidate-drift-')
  try {
    const candidateBlobReader = await snapshotCandidateBlobReader(root)
    const packageFile = join(root, 'frontend', 'package.json')
    const original = await readFile(packageFile)
    const commandRunner = successfulScannerRunner({
      onAudit: async (auditIndex) => {
        if (auditIndex !== 0) return
        await writeFile(packageFile, FRONTEND_PACKAGE_JSON.replace('11.15.1', '11.15.2'))
        await writeFile(packageFile, original)
        await utimes(packageFile, new Date(1_000), new Date(1_000))
      },
    })
    await assert.rejects(runDependencySecurity({
      repositoryRoot: root,
      candidateSha: SHA,
      outputFile: join(root, '.artifacts', 'dependency-security', 'sec-03.json'),
      candidateBlobReader,
      commandRunner,
      now: () => new Date(NOW),
    }), /candidate.*changed|worktree.*changed|metadata/i)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('CLI detects pnpm auditConfig ignore rules written and restored during audit', async () => {
  const root = await createDependencyFixture('ym-dependency-workspace-drift-')
  try {
    const candidateBlobReader = await snapshotCandidateBlobReader(root)
    const workspaceFile = join(root, 'frontend', 'pnpm-workspace.yaml')
    const original = await readFile(workspaceFile)
    const commandRunner = successfulScannerRunner({
      onAudit: async (auditIndex) => {
        if (auditIndex !== 0) return
        await writeFile(workspaceFile, `${FRONTEND_WORKSPACE_YAML}\nauditConfig:\n  ignoreGhsas:\n    - GHSA-abcd-1234-efgh\n`)
        await writeFile(workspaceFile, original)
        await utimes(workspaceFile, new Date(1_000), new Date(1_000))
      },
    })
    await assert.rejects(runDependencySecurity({
      repositoryRoot: root,
      candidateSha: SHA,
      outputFile: join(root, '.artifacts', 'dependency-security', 'sec-03.json'),
      candidateBlobReader,
      commandRunner,
      now: () => new Date(NOW),
    }), /candidate.*changed|worktree.*changed|metadata/i)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('CLI detects candidate HEAD or clean-state drift across the scan', async () => {
  const root = await createDependencyFixture('ym-dependency-state-drift-')
  try {
    let stateReads = 0
    await assert.rejects(runDependencySecurity({
      repositoryRoot: root,
      candidateSha: SHA,
      outputFile: join(root, '.artifacts', 'dependency-security', 'sec-03.json'),
      commandRunner: successfulScannerRunner(),
      candidateStateReader: async () => {
        stateReads += 1
        return stateReads === 1
          ? { candidateSha: SHA, clean: true }
          : { candidateSha: 'f'.repeat(40), clean: false }
      },
      now: () => new Date(NOW),
    }), /candidate.*(?:HEAD|clean|changed|drift)/i)
    assert.equal(stateReads, 2)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('CLI fetches public GHSA evidence without GITHUB_TOKEN or an Authorization header', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-dependency-missing-token-'))
  try {
    await mkdir(join(root, 'frontend'), { recursive: true })
    await mkdir(join(root, 'backend'), { recursive: true })
    await mkdir(join(root, 'config', 'security'), { recursive: true })
    await writeFile(join(root, 'frontend', 'package.json'), FRONTEND_PACKAGE_JSON)
    await writeFile(join(root, 'frontend', 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n")
    await writeFile(join(root, 'frontend', 'pnpm-workspace.yaml'), FRONTEND_WORKSPACE_YAML)
    await writeFile(join(root, 'backend', 'pom.xml'), '<project/>\n')
    await writeFile(join(root, 'config', 'security', 'dependency-risk-register.json'), '{"schemaVersion":1,"entries":[]}')
    const outputFile = join(root, '.artifacts', 'dependency-security', 'sec-03.json')
    const fetchCalls = []
    const report = await runDependencySecurity({
      repositoryRoot: root,
      candidateSha: SHA,
      outputFile,
      githubToken: '',
      fetchImpl: async (url, options) => {
        fetchCalls.push([url, options])
        return githubApiResponse(url.split('/').at(-1))
      },
      now: () => new Date(NOW),
      maxDatabaseAgeHours: 24,
      commandRunner: async (command, args) => {
        if (command === 'pnpm' && args.at(-1) === '--version') return { exitCode: 0, stdout: '11.15.1\n' }
        if (command === 'pnpm') return { exitCode: 1, stdout: JSON.stringify(newPnpmAudit({ severity: 'low' })) }
        const directory = dependencyCheckOutputDirectory(args)
        await mkdir(directory, { recursive: true })
        await writeFile(join(directory, 'dependency-check-report.json'), JSON.stringify(emptyDependencyCheck()))
        return { exitCode: 0, stdout: '' }
      },
    })
    assert.equal(report.status, 'PASS')
    assert.equal(report.result.counts.LOW, 2)
    assert.equal(fetchCalls.length, 2)
    for (const [, options] of fetchCalls) {
      assert.equal(Object.hasOwn(options.headers, 'Authorization'), false)
    }
    assert.doesNotMatch(JSON.stringify(report), /GITHUB_TOKEN|Bearer|token/i)
    assert.equal(JSON.parse(await readFile(outputFile, 'utf8')).status, 'PASS')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('CLI enriches a Dependency-Check finding from its exact public GHSA reference', async () => {
  const root = await createDependencyFixture('ym-dependency-maven-ghsa-')
  const missingCvss = dependencyCheck({ severity: 'MEDIUM', advisoryId: 'CVE-2026-41238' })
  delete missingCvss.dependencies[0].vulnerabilities[0].cvssv3
  missingCvss.dependencies[0].vulnerabilities[0].references = [{
    url: 'https://github.com/cure53/DOMPurify/security/advisories/GHSA-v9jr-rg53-9pgp',
  }]
  try {
    const fetchCalls = []
    const report = await runDependencySecurity({
      repositoryRoot: root,
      candidateSha: SHA,
      outputFile: join(root, '.artifacts', 'dependency-security', 'sec-03.json'),
      githubToken: '',
      now: () => new Date(NOW),
      fetchImpl: async (url, options) => {
        fetchCalls.push([url, options])
        return githubApiResponse('GHSA-v9jr-rg53-9pgp', {
          score: 6.1,
          vector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N',
        })
      },
      commandRunner: async (command, args) => {
        if (command === 'pnpm' && args.at(-1) === '--version') {
          return { exitCode: 0, stdout: '11.15.1\n' }
        }
        if (command === 'pnpm') return { exitCode: 0, stdout: JSON.stringify(emptyPnpmAudit()) }
        const directory = dependencyCheckOutputDirectory(args)
        await mkdir(directory, { recursive: true })
        await writeFile(join(directory, 'dependency-check-report.json'), JSON.stringify(missingCvss))
        return { exitCode: 0, stdout: '' }
      },
    })

    const backend = report.scans.find(({ ecosystem }) => ecosystem === 'maven')
    assert.equal(report.status, 'FAIL')
    assert.equal(backend.status, 'PASS')
    assert.equal(backend.findings[0].severity, 'MEDIUM')
    assert.equal(backend.findings[0].cvssScore, 6.1)
    assert.equal(backend.advisoryEvidence[0].id, 'GHSA-v9jr-rg53-9pgp')
    assert.equal(fetchCalls.length, 1)
    assert.equal(Object.hasOwn(fetchCalls[0][1].headers, 'Authorization'), false)
    assert.match(report.result.reasons.join('\n'), /Medium.*risk-register/i)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('pnpm audit accepts only normal audit exit codes and never persists abnormal output', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-dependency-pnpm-exit-'))
  try {
    await mkdir(join(root, 'frontend'), { recursive: true })
    await mkdir(join(root, 'backend'), { recursive: true })
    await mkdir(join(root, 'config', 'security'), { recursive: true })
    await writeFile(join(root, 'frontend', 'package.json'), FRONTEND_PACKAGE_JSON)
    await writeFile(join(root, 'frontend', 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n")
    await writeFile(join(root, 'frontend', 'pnpm-workspace.yaml'), FRONTEND_WORKSPACE_YAML)
    await writeFile(join(root, 'backend', 'pom.xml'), '<project/>\n')
    await writeFile(join(root, 'config', 'security', 'dependency-risk-register.json'), '{"schemaVersion":1,"entries":[]}')

    for (const [index, exitCode] of [null, 2, 17].entries()) {
      const outputFile = join(root, '.artifacts', 'dependency-security', `abnormal-${index}.json`)
      const report = await runDependencySecurity({
        repositoryRoot: root,
        candidateSha: SHA,
        outputFile,
        now: () => new Date(NOW),
        commandRunner: async (command, args) => {
          if (command === 'pnpm' && args.at(-1) === '--version') return { exitCode: 0, stdout: '11.15.1\n' }
          if (command === 'pnpm') return { exitCode, stdout: JSON.stringify(emptyPnpmAudit()) }
          const directory = dependencyCheckOutputDirectory(args)
          await mkdir(directory, { recursive: true })
          await writeFile(join(directory, 'dependency-check-report.json'), JSON.stringify(emptyDependencyCheck()))
          return { exitCode: 0, stdout: '' }
        },
      })
      assert.equal(report.status, 'NOT_RUN')
      assert.equal(report.result.counts, null)
      const files = await readRegularFilesRecursively(join(root, '.artifacts', 'dependency-security'))
      assert.equal(files.some(({ file }) => /pnpm-(?:production|build)\.json$/u.test(file)), false)
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('CLI fails closed on GHSA network failure, exhausted rate limit and non-official response', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-dependency-ghsa-failure-'))
  try {
    await mkdir(join(root, 'frontend'), { recursive: true })
    await mkdir(join(root, 'backend'), { recursive: true })
    await mkdir(join(root, 'config', 'security'), { recursive: true })
    await writeFile(join(root, 'frontend', 'package.json'), FRONTEND_PACKAGE_JSON)
    await writeFile(join(root, 'frontend', 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n")
    await writeFile(join(root, 'frontend', 'pnpm-workspace.yaml'), FRONTEND_WORKSPACE_YAML)
    await writeFile(join(root, 'backend', 'pom.xml'), '<project/>\n')
    await writeFile(join(root, 'config', 'security', 'dependency-risk-register.json'), '{"schemaVersion":1,"entries":[]}')
    const commandRunner = async (command, args) => {
      if (command === 'pnpm' && args.at(-1) === '--version') return { exitCode: 0, stdout: '11.15.1\n' }
      if (command === 'pnpm') return { exitCode: 1, stdout: JSON.stringify(newPnpmAudit({ severity: 'low' })) }
      const directory = dependencyCheckOutputDirectory(args)
      await mkdir(directory, { recursive: true })
      await writeFile(join(directory, 'dependency-check-report.json'), JSON.stringify(emptyDependencyCheck()))
      return { exitCode: 0, stdout: '' }
    }
    const fetchImplementations = [
      async () => { throw new Error('network detail containing a secret must not survive') },
      async () => githubApiResponse('GHSA-new1-2345-6789', { remaining: '0' }),
      async () => githubApiResponse('GHSA-new1-2345-6789', { url: 'https://example.invalid/advisory' }),
      async () => githubApiResponse('GHSA-new1-2345-6789', { score: null, vector: null }),
    ]
    for (const [index, fetchImpl] of fetchImplementations.entries()) {
      const outputFile = join(root, '.artifacts', 'dependency-security', `sec-03-${index}.json`)
      const report = await runDependencySecurity({
        repositoryRoot: root, candidateSha: SHA, outputFile, now: () => new Date(NOW),
        maxDatabaseAgeHours: 24, commandRunner, fetchImpl, githubToken: 'test-secret-token',
      })
      assert.equal(report.status, 'NOT_RUN')
      assert.equal(report.result.counts, null)
      assert.doesNotMatch(JSON.stringify(report), /test-secret-token|network detail|Authorization/)
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('GHSA enrichment refuses more than 100 advisories before issuing any request', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-dependency-ghsa-count-'))
  try {
    await mkdir(join(root, 'frontend'), { recursive: true })
    await mkdir(join(root, 'backend'), { recursive: true })
    await mkdir(join(root, 'config', 'security'), { recursive: true })
    await writeFile(join(root, 'frontend', 'package.json'), FRONTEND_PACKAGE_JSON)
    await writeFile(join(root, 'frontend', 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n")
    await writeFile(join(root, 'frontend', 'pnpm-workspace.yaml'), FRONTEND_WORKSPACE_YAML)
    await writeFile(join(root, 'backend', 'pom.xml'), '<project/>\n')
    await writeFile(join(root, 'config', 'security', 'dependency-risk-register.json'), '{"schemaVersion":1,"entries":[]}')
    let fetchCount = 0
    const report = await runDependencySecurity({
      repositoryRoot: root,
      candidateSha: SHA,
      outputFile: join(root, '.artifacts', 'dependency-security', 'sec-03.json'),
      githubToken: 'test-secret-token',
      now: () => new Date(NOW),
      fetchImpl: async (url) => {
        fetchCount += 1
        return githubApiResponse(url.split('/').at(-1))
      },
      commandRunner: async (command, args) => {
        if (command === 'pnpm' && args.at(-1) === '--version') return { exitCode: 0, stdout: '11.15.1\n' }
        if (command === 'pnpm') return { exitCode: 1, stdout: JSON.stringify(manyNewPnpmAdvisories(101)) }
        const directory = dependencyCheckOutputDirectory(args)
        await mkdir(directory, { recursive: true })
        await writeFile(join(directory, 'dependency-check-report.json'), JSON.stringify(emptyDependencyCheck()))
        return { exitCode: 0, stdout: '' }
      },
    })
    assert.equal(report.status, 'NOT_RUN')
    assert.equal(fetchCount, 0)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('GHSA enrichment applies one bounded total timeout across both frontend scopes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-dependency-ghsa-timeout-'))
  try {
    await mkdir(join(root, 'frontend'), { recursive: true })
    await mkdir(join(root, 'backend'), { recursive: true })
    await mkdir(join(root, 'config', 'security'), { recursive: true })
    await writeFile(join(root, 'frontend', 'package.json'), FRONTEND_PACKAGE_JSON)
    await writeFile(join(root, 'frontend', 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n")
    await writeFile(join(root, 'frontend', 'pnpm-workspace.yaml'), FRONTEND_WORKSPACE_YAML)
    await writeFile(join(root, 'backend', 'pom.xml'), '<project/>\n')
    await writeFile(join(root, 'config', 'security', 'dependency-risk-register.json'), '{"schemaVersion":1,"entries":[]}')
    const startedAt = Date.now()
    const report = await runDependencySecurity({
      repositoryRoot: root,
      candidateSha: SHA,
      outputFile: join(root, '.artifacts', 'dependency-security', 'sec-03.json'),
      githubToken: 'test-secret-token',
      githubTotalTimeoutMs: 20,
      now: () => new Date(NOW),
      fetchImpl: (url, options) => new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(githubApiResponse(url.split('/').at(-1))), 80)
        options.signal.addEventListener('abort', () => {
          clearTimeout(timer)
          reject(new Error('aborted by bounded GHSA deadline'))
        }, { once: true })
      }),
      commandRunner: async (command, args) => {
        if (command === 'pnpm' && args.at(-1) === '--version') return { exitCode: 0, stdout: '11.15.1\n' }
        if (command === 'pnpm') return { exitCode: 1, stdout: JSON.stringify(newPnpmAudit({ severity: 'low' })) }
        const directory = dependencyCheckOutputDirectory(args)
        await mkdir(directory, { recursive: true })
        await writeFile(join(directory, 'dependency-check-report.json'), JSON.stringify(emptyDependencyCheck()))
        return { exitCode: 0, stdout: '' }
      },
    })
    assert.equal(report.status, 'NOT_RUN')
    assert.ok(Date.now() - startedAt < 150, 'the shared GHSA timeout was not enforced')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('GHSA response bodies are streamed and rejected once they exceed 5 MiB', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-dependency-ghsa-size-'))
  let textCalls = 0
  try {
    await mkdir(join(root, 'frontend'), { recursive: true })
    await mkdir(join(root, 'backend'), { recursive: true })
    await mkdir(join(root, 'config', 'security'), { recursive: true })
    await writeFile(join(root, 'frontend', 'package.json'), FRONTEND_PACKAGE_JSON)
    await writeFile(join(root, 'frontend', 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n")
    await writeFile(join(root, 'frontend', 'pnpm-workspace.yaml'), FRONTEND_WORKSPACE_YAML)
    await writeFile(join(root, 'backend', 'pom.xml'), '<project/>\n')
    await writeFile(join(root, 'config', 'security', 'dependency-risk-register.json'), '{"schemaVersion":1,"entries":[]}')
    const report = await runDependencySecurity({
      repositoryRoot: root,
      candidateSha: SHA,
      outputFile: join(root, '.artifacts', 'dependency-security', 'sec-03.json'),
      githubToken: 'test-secret-token',
      now: () => new Date(NOW),
      fetchImpl: async (url) => {
        let chunks = 0
        return {
          ...githubApiResponse(url.split('/').at(-1)),
          body: new ReadableStream({
            pull(controller) {
              if (chunks < 6) controller.enqueue(new Uint8Array(1024 * 1024))
              else controller.close()
              chunks += 1
            },
          }),
          text: async () => {
            textCalls += 1
            return JSON.stringify({
              ghsa_id: url.split('/').at(-1),
              html_url: `https://github.com/advisories/${url.split('/').at(-1)}`,
              cvss: { score: 2.5, vector_string: 'CVSS:3.1/AV:L' },
            })
          },
        }
      },
      commandRunner: async (command, args) => {
        if (command === 'pnpm' && args.at(-1) === '--version') return { exitCode: 0, stdout: '11.15.1\n' }
        if (command === 'pnpm') return { exitCode: 1, stdout: JSON.stringify(newPnpmAudit({ severity: 'low' })) }
        const directory = dependencyCheckOutputDirectory(args)
        await mkdir(directory, { recursive: true })
        await writeFile(join(directory, 'dependency-check-report.json'), JSON.stringify(emptyDependencyCheck()))
        return { exitCode: 0, stdout: '' }
      },
    })
    assert.equal(report.status, 'NOT_RUN')
    assert.equal(textCalls, 0)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('CLI rejects stale or symlinked Maven raw reports instead of reusing evidence', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-dependency-maven-evidence-'))
  const external = await mkdtemp(join(tmpdir(), 'ym-dependency-maven-external-'))
  try {
    await mkdir(join(root, 'frontend'), { recursive: true })
    await mkdir(join(root, 'backend'), { recursive: true })
    await mkdir(join(root, 'config', 'security'), { recursive: true })
    await writeFile(join(root, 'frontend', 'package.json'), FRONTEND_PACKAGE_JSON)
    await writeFile(join(root, 'frontend', 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n")
    await writeFile(join(root, 'frontend', 'pnpm-workspace.yaml'), FRONTEND_WORKSPACE_YAML)
    await writeFile(join(root, 'backend', 'pom.xml'), '<project/>\n')
    await writeFile(join(root, 'config', 'security', 'dependency-risk-register.json'), '{"schemaVersion":1,"entries":[]}')
    const externalReport = join(external, 'dependency-check-report.json')
    await writeFile(externalReport, JSON.stringify(emptyDependencyCheck()))
    for (const mode of ['stale', 'symlink']) {
      const report = await runDependencySecurity({
        repositoryRoot: root,
        candidateSha: SHA,
        outputFile: join(root, '.artifacts', 'dependency-security', `${mode}.json`),
        now: () => new Date(NOW),
        commandRunner: async (command, args) => {
          if (command === 'pnpm' && args.at(-1) === '--version') return { exitCode: 0, stdout: '11.15.1\n' }
          if (command === 'pnpm') return { exitCode: 0, stdout: JSON.stringify(emptyPnpmAudit()) }
          const directory = dependencyCheckOutputDirectory(args)
          await mkdir(directory, { recursive: true })
          const reportFile = join(directory, 'dependency-check-report.json')
          if (mode === 'symlink') await symlink(externalReport, reportFile)
          else {
            await writeFile(reportFile, JSON.stringify(emptyDependencyCheck()))
            await utimes(reportFile, new Date(0), new Date(0))
          }
          return { exitCode: 0, stdout: '' }
        },
      })
      assert.equal(report.status, 'NOT_RUN')
      assert.equal(report.result.counts, null)
      assert.equal(report.scans.find(({ ecosystem }) => ecosystem === 'maven').status, 'NOT_RUN')
    }
  } finally {
    await rm(root, { recursive: true, force: true })
    await rm(external, { recursive: true, force: true })
  }
})

test('artifact output guard rejects the evidence root or any intermediate symlink', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-dependency-output-'))
  const external = await mkdtemp(join(tmpdir(), 'ym-dependency-output-external-'))
  try {
    await mkdir(join(root, '.artifacts'), { recursive: true })
    await symlink(external, join(root, '.artifacts', 'dependency-security'), 'dir')
    await assert.rejects(assertSafeOutput(root, join(root, '.artifacts', 'dependency-security', 'report.json')), /symlink/i)
    await assert.rejects(assertSafeOutput(root, join(root, '.artifacts', 'dependency-security')), /output|file/i)
  } finally {
    await rm(root, { recursive: true, force: true })
    await rm(external, { recursive: true, force: true })
  }
})

test('candidate input guard rejects a risk register symlink outside the repository', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-dependency-input-'))
  const external = await mkdtemp(join(tmpdir(), 'ym-dependency-input-external-'))
  try {
    await mkdir(join(root, 'frontend'), { recursive: true })
    await mkdir(join(root, 'backend'), { recursive: true })
    await mkdir(join(root, 'config', 'security'), { recursive: true })
    await writeFile(join(root, 'frontend', 'package.json'), FRONTEND_PACKAGE_JSON)
    await writeFile(join(root, 'frontend', 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n")
    await writeFile(join(root, 'frontend', 'pnpm-workspace.yaml'), FRONTEND_WORKSPACE_YAML)
    await writeFile(join(root, 'backend', 'pom.xml'), '<project/>\n')
    await writeFile(join(root, 'config', 'security', 'dependency-risk-register.json'), '{"schemaVersion":1,"entries":[]}')
    await assert.doesNotReject(assertSafeCandidateInputs(root))
    await rm(join(root, 'config', 'security', 'dependency-risk-register.json'))
    await writeFile(join(external, 'register.json'), '{"schemaVersion":1,"entries":[]}')
    await symlink(join(external, 'register.json'), join(root, 'config', 'security', 'dependency-risk-register.json'))
    await assert.rejects(assertSafeCandidateInputs(root), /symlink|regular|candidate/i)
  } finally {
    await rm(root, { recursive: true, force: true })
    await rm(external, { recursive: true, force: true })
  }
})

test('bounded evidence reader rejects symlinks and regular files larger than 50 MiB', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-dependency-bounded-read-'))
  try {
    const regular = join(root, 'regular.json')
    const oversized = join(root, 'oversized.json')
    const link = join(root, 'linked.json')
    await writeFile(regular, '{"ok":true}')
    await writeFile(oversized, '')
    await truncate(oversized, 50 * 1024 * 1024 + 1)
    await symlink(regular, link)
    assert.equal((await readBoundedRegularFile(regular)).toString('utf8'), '{"ok":true}')
    await assert.rejects(readBoundedRegularFile(oversized), /large|50|size/i)
    await assert.rejects(readBoundedRegularFile(link), /regular|symbolic|symlink/i)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('scanner process runner terminates a command that exceeds its bounded timeout', async () => {
  const startedAt = Date.now()
  const result = await runCommand(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
    cwd: process.cwd(),
    timeoutMs: 50,
  })
  assert.equal(result.exitCode, null)
  assert.equal(result.stdout, '')
  assert.ok(Date.now() - startedAt < 2_000)
})

test('process runner preserves exact bytes for candidate Git blobs', async () => {
  const result = await runCommand(process.execPath, [
    '-e', 'process.stdout.write(Buffer.from([0xff, 0x00, 0x61]))',
  ], { cwd: process.cwd(), environmentKind: 'git', binary: true })
  assert.equal(result.exitCode, 0)
  assert.ok(Buffer.isBuffer(result.stdout))
  assert.deepEqual([...result.stdout], [0xff, 0x00, 0x61])
})

test('scanner subprocesses receive a minimal environment and only Maven receives the NVD key', async () => {
  const names = [
    'GITHUB_TOKEN', 'GH_TOKEN', 'NPM_TOKEN', 'NVD_API_KEY', 'DATABASE_URL',
    'MINIO_ACCESS_KEY', 'AWS_ACCESS_KEY_ID', 'POSTGRES_PASSWORD', 'MAVEN_OPTS',
    'NODE_OPTIONS', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NPM_CONFIG_REGISTRY', 'PNPM_CONFIG_REGISTRY',
    'SSL_CERT_FILE', 'JAVA_HOME', 'MAVEN_HOME', 'M2_HOME', 'PNPM_HOME',
  ]
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]))
  Object.assign(process.env, {
    GITHUB_TOKEN: 'github-subprocess-canary',
    GH_TOKEN: 'gh-subprocess-canary',
    NPM_TOKEN: 'npm-subprocess-canary',
    NVD_API_KEY: 'nvd-subprocess-canary',
    DATABASE_URL: 'postgresql://review-user:review-password@db.invalid/review',
    MINIO_ACCESS_KEY: 'minio-access-canary',
    AWS_ACCESS_KEY_ID: 'aws-access-canary',
    POSTGRES_PASSWORD: 'postgres-password-canary',
    MAVEN_OPTS: '-Dpassword=maven-option-canary',
    NODE_OPTIONS: '--trace-warnings',
    HTTP_PROXY: 'http://proxy.invalid:8080',
    HTTPS_PROXY: 'http://proxy-user:proxy-password@proxy.invalid:8080',
    NO_PROXY: 'localhost,127.0.0.1',
    NPM_CONFIG_REGISTRY: 'https://mirror.invalid/',
    PNPM_CONFIG_REGISTRY: 'https://pnpm-mirror.invalid/',
    SSL_CERT_FILE: '/etc/ssl/certs/ca-certificates.crt',
    JAVA_HOME: '/opt/review-java',
    MAVEN_HOME: '/opt/review-maven',
    M2_HOME: '/opt/review-maven',
    PNPM_HOME: '/opt/review-pnpm',
  })
  try {
    const source = [
      'process.stdout.write(JSON.stringify({',
      'github: process.env.GITHUB_TOKEN ?? null, gh: process.env.GH_TOKEN ?? null, npm: process.env.NPM_TOKEN ?? null,',
      'nvd: process.env.NVD_API_KEY ?? null, database: process.env.DATABASE_URL ?? null,',
      'minio: process.env.MINIO_ACCESS_KEY ?? null, aws: process.env.AWS_ACCESS_KEY_ID ?? null,',
      'postgres: process.env.POSTGRES_PASSWORD ?? null, mavenOptions: process.env.MAVEN_OPTS ?? null,',
      'nodeOptions: process.env.NODE_OPTIONS ?? null, path: process.env.PATH ?? null, home: process.env.HOME ?? null,',
      'httpProxy: process.env.HTTP_PROXY ?? null, httpsProxy: process.env.HTTPS_PROXY ?? null,',
      'noProxy: process.env.NO_PROXY ?? null, registry: process.env.NPM_CONFIG_REGISTRY ?? null,',
      'pnpmRegistry: process.env.PNPM_CONFIG_REGISTRY ?? null,',
      'cert: process.env.SSL_CERT_FILE ?? null, javaHome: process.env.JAVA_HOME ?? null,',
      'mavenHome: process.env.MAVEN_HOME ?? null, m2Home: process.env.M2_HOME ?? null, pnpmHome: process.env.PNPM_HOME ?? null',
      '}))',
    ].join('')
    const pnpm = await runCommand(process.execPath, ['-e', source], {
      cwd: process.cwd(), environmentKind: 'pnpm',
    })
    const maven = await runCommand(process.execPath, ['-e', source], {
      cwd: process.cwd(), environmentKind: 'maven',
    })
    assert.equal(pnpm.exitCode, 0)
    assert.equal(maven.exitCode, 0)
    for (const [kind, result] of [['pnpm', pnpm], ['maven', maven]]) {
      const child = JSON.parse(result.stdout)
      assert.deepEqual({
        github: child.github, gh: child.gh, npm: child.npm, database: child.database,
        minio: child.minio, aws: child.aws, postgres: child.postgres,
        mavenOptions: child.mavenOptions, nodeOptions: child.nodeOptions, httpsProxy: child.httpsProxy,
      }, {
        github: null, gh: null, npm: null, database: null, minio: null, aws: null,
        postgres: null, mavenOptions: null, nodeOptions: null, httpsProxy: null,
      }, `${kind} environment leaked a blocked value`)
      assert.equal(child.path, process.env.PATH)
      assert.equal(child.home, process.env.HOME)
      assert.equal(child.httpProxy, 'http://proxy.invalid:8080')
      assert.equal(child.noProxy, 'localhost,127.0.0.1')
      assert.equal(child.cert, '/etc/ssl/certs/ca-certificates.crt')
      assert.equal(child.javaHome, '/opt/review-java')
      assert.equal(child.mavenHome, '/opt/review-maven')
      assert.equal(child.m2Home, '/opt/review-maven')
      assert.equal(child.pnpmHome, '/opt/review-pnpm')
    }
    assert.equal(JSON.parse(pnpm.stdout).registry, null)
    assert.equal(JSON.parse(pnpm.stdout).pnpmRegistry, null)
    assert.equal(JSON.parse(maven.stdout).registry, 'https://mirror.invalid/')
    assert.equal(JSON.parse(maven.stdout).pnpmRegistry, 'https://pnpm-mirror.invalid/')
    assert.equal(JSON.parse(pnpm.stdout).nvd, null)
    assert.equal(JSON.parse(maven.stdout).nvd, 'nvd-subprocess-canary')
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('malformed, error and token-bearing pnpm stdout never reaches the raw evidence tree', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-dependency-pnpm-secret-'))
  const canary = 'github-raw-secret-canary'
  try {
    await mkdir(join(root, 'frontend'), { recursive: true })
    await mkdir(join(root, 'backend'), { recursive: true })
    await mkdir(join(root, 'config', 'security'), { recursive: true })
    await writeFile(join(root, 'frontend', 'package.json'), FRONTEND_PACKAGE_JSON)
    await writeFile(join(root, 'frontend', 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n")
    await writeFile(join(root, 'frontend', 'pnpm-workspace.yaml'), FRONTEND_WORKSPACE_YAML)
    await writeFile(join(root, 'backend', 'pom.xml'), '<project/>\n')
    await writeFile(join(root, 'config', 'security', 'dependency-risk-register.json'), '{"schemaVersion":1,"entries":[]}')
    const validButLeaking = emptyPnpmAudit()
    validButLeaking.debugToken = canary
    const outputs = [
      `not-json:${canary}`,
      JSON.stringify({ error: { code: 'EAUTH', summary: canary } }),
      JSON.stringify(validButLeaking),
    ]
    for (const [index, pnpmStdout] of outputs.entries()) {
      const outputFile = join(root, '.artifacts', 'dependency-security', `secret-${index}.json`)
      const report = await runDependencySecurity({
        repositoryRoot: root,
        candidateSha: SHA,
        outputFile,
        githubToken: canary,
        now: () => new Date(NOW),
        commandRunner: async (command, args) => {
          if (command === 'pnpm' && args.at(-1) === '--version') return { exitCode: 0, stdout: '11.15.1\n' }
          if (command === 'pnpm') return { exitCode: 1, stdout: pnpmStdout }
          const directory = dependencyCheckOutputDirectory(args)
          await mkdir(directory, { recursive: true })
          await writeFile(join(directory, 'dependency-check-report.json'), JSON.stringify(emptyDependencyCheck()))
          return { exitCode: 0, stdout: '' }
        },
      })
      assert.equal(report.status, 'NOT_RUN')
      assert.doesNotMatch(JSON.stringify(report), new RegExp(canary, 'u'))
    }
    const files = await readRegularFilesRecursively(join(root, '.artifacts', 'dependency-security'))
    assert.equal(files.some(({ file }) => /pnpm-(?:production|build)\.json$/u.test(file)), false)
    for (const { content } of files) assert.doesNotMatch(content, new RegExp(canary, 'u'))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('an exact NVD API key in Maven raw evidence is deleted and makes the scan NOT_RUN', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-dependency-maven-secret-'))
  const canary = 'nvd-raw-secret-canary-0123456789'
  const previous = process.env.NVD_API_KEY
  process.env.NVD_API_KEY = canary
  try {
    await mkdir(join(root, 'frontend'), { recursive: true })
    await mkdir(join(root, 'backend'), { recursive: true })
    await mkdir(join(root, 'config', 'security'), { recursive: true })
    await writeFile(join(root, 'frontend', 'package.json'), FRONTEND_PACKAGE_JSON)
    await writeFile(join(root, 'frontend', 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n")
    await writeFile(join(root, 'frontend', 'pnpm-workspace.yaml'), FRONTEND_WORKSPACE_YAML)
    await writeFile(join(root, 'backend', 'pom.xml'), '<project/>\n')
    await writeFile(join(root, 'config', 'security', 'dependency-risk-register.json'), '{"schemaVersion":1,"entries":[]}')
    const outputFile = join(root, '.artifacts', 'dependency-security', 'sec-03.json')
    const report = await runDependencySecurity({
      repositoryRoot: root,
      candidateSha: SHA,
      outputFile,
      now: () => new Date(NOW),
      commandRunner: async (command, args) => {
        if (command === 'pnpm' && args.at(-1) === '--version') return { exitCode: 0, stdout: '11.15.1\n' }
        if (command === 'pnpm') return { exitCode: 0, stdout: JSON.stringify(emptyPnpmAudit()) }
        const directory = dependencyCheckOutputDirectory(args)
        await mkdir(directory, { recursive: true })
        const mavenReport = { ...emptyDependencyCheck(), debugNvdKey: canary }
        await writeFile(join(directory, 'dependency-check-report.json'), JSON.stringify(mavenReport))
        return { exitCode: 0, stdout: '' }
      },
    })
    assert.equal(report.status, 'NOT_RUN')
    assert.equal(report.scans.find(({ ecosystem }) => ecosystem === 'maven').status, 'NOT_RUN')
    const files = await readRegularFilesRecursively(join(root, '.artifacts', 'dependency-security'))
    assert.equal(files.some(({ file }) => /dependency-check-report\.json$/u.test(file)), false)
    for (const { content } of files) assert.doesNotMatch(content, new RegExp(canary, 'u'))
  } finally {
    if (previous === undefined) delete process.env.NVD_API_KEY
    else process.env.NVD_API_KEY = previous
    await rm(root, { recursive: true, force: true })
  }
})

test('CLI orchestration persists NOT_RUN with null counts when a registry command cannot execute', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ym-dependency-security-failure-'))
  try {
    await mkdir(join(root, 'frontend'), { recursive: true })
    await mkdir(join(root, 'backend'), { recursive: true })
    await mkdir(join(root, 'config', 'security'), { recursive: true })
    await writeFile(join(root, 'frontend', 'package.json'), FRONTEND_PACKAGE_JSON)
    await writeFile(join(root, 'frontend', 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n")
    await writeFile(join(root, 'frontend', 'pnpm-workspace.yaml'), FRONTEND_WORKSPACE_YAML)
    await writeFile(join(root, 'backend', 'pom.xml'), '<project/>\n')
    await writeFile(join(root, 'config', 'security', 'dependency-risk-register.json'), '{"schemaVersion":1,"entries":[]}')
    const outputFile = join(root, '.artifacts', 'dependency-security', 'sec-03.json')
    const report = await runDependencySecurity({
      repositoryRoot: root,
      candidateSha: SHA,
      outputFile,
      now: () => new Date(NOW),
      maxDatabaseAgeHours: 24,
      commandRunner: async (command, args) => {
        if (command === 'pnpm' && args[0] === '--version') return { exitCode: 0, stdout: '11.15.1\n' }
        if (command === 'pnpm') return { exitCode: null, stdout: '' }
        return { exitCode: null, stdout: '' }
      },
    })
    assert.equal(report.status, 'NOT_RUN')
    assert.equal(report.result.counts, null)
    assert.doesNotMatch(JSON.stringify(report), /ENET|token|password|zero vulnerabilities/i)
    assert.equal(JSON.parse(await readFile(outputFile, 'utf8')).status, 'NOT_RUN')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
