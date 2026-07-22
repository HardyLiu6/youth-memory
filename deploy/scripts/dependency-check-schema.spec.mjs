import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

import { normalizeDependencyCheckReport } from './dependency-security-lib.mjs'

const REAL_REPORT = process.env.DEPENDENCY_CHECK_REAL_REPORT

function dependencyCheckReport({
  timestamp = '2026-07-22T09:10:47+08',
  packageId = 'pkg:javascript/DOMPurify@3.2.4',
  cvss = {},
} = {}) {
  return {
    reportSchema: '1.1',
    scanInfo: {
      engineVersion: '12.2.2',
      dataSource: [{ name: 'NVD API Last Checked', timestamp }],
    },
    dependencies: [{
      fileName: 'swagger-ui',
      packages: [{ id: packageId }],
      vulnerabilities: [{
        source: 'NVD',
        name: 'CVE-2026-49978',
        severity: 'MEDIUM',
        cvssv3: {
          baseScore: 6.1,
          attackVector: 'NETWORK',
          attackComplexity: 'LOW',
          privilegesRequired: 'NONE',
          userInteraction: 'REQUIRED',
          scope: 'CHANGED',
          confidentialityImpact: 'LOW',
          integrityImpact: 'LOW',
          availabilityImpact: 'NONE',
          exploitabilityScore: '2.8',
          impactScore: '2.7',
          version: '3.1',
          ...cvss,
        },
        references: [{ url: 'https://nvd.nist.gov/vuln/detail/CVE-2026-49978' }],
      }],
    }],
  }
}

test('normalizes Dependency-Check 12.2.2 hour offsets, numeric scores, vectors and JavaScript purls', () => {
  const scan = normalizeDependencyCheckReport(dependencyCheckReport())

  assert.equal(scan.databaseUpdatedAt, '2026-07-22T01:10:47.000Z')
  assert.deepEqual(scan.findings[0], {
    ecosystem: 'maven',
    scope: 'backend',
    component: 'DOMPurify',
    version: '3.2.4',
    advisory: 'CVE-2026-49978',
    advisoryUrl: 'https://nvd.nist.gov/vuln/detail/CVE-2026-49978',
    severity: 'MEDIUM',
    cvssScore: 6.1,
    cvssVector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N',
    exploitability: { status: 'UNKNOWN', score: 2.8, evidence: 'OWASP Dependency-Check CVSS' },
  })
})

test('only normalizes a terminal two-digit hour timezone offset', () => {
  for (const timestamp of [
    '2026-07-22T09:10:47+8',
    '2026-07-22T09:10:47+24',
    '2026-07-22T09:10:47+08 trailing',
  ]) {
    assert.throws(
      () => normalizeDependencyCheckReport(dependencyCheckReport({ timestamp })),
      /database timestamp|valid timestamp/i,
    )
  }
})

test('accepts only finite Dependency-Check numeric score strings from 0 through 10', () => {
  for (const exploitabilityScore of ['', 'NaN', 'Infinity', '-0.1', '10.1']) {
    assert.throws(
      () => normalizeDependencyCheckReport(dependencyCheckReport({ cvss: { exploitabilityScore } })),
      /exploitability score|CVSS score/i,
    )
  }
})

test('synthesizes a vector only for complete valid CVSS 3.0 or 3.1 metrics', () => {
  const cvss30 = dependencyCheckReport({ cvss: { version: '3.0' } })
  assert.match(normalizeDependencyCheckReport(cvss30).findings[0].cvssVector, /^CVSS:3\.0\//u)

  for (const cvss of [
    { version: '3.2' },
    { attackVector: 'INTERNET' },
    { availabilityImpact: undefined },
  ]) {
    assert.throws(
      () => normalizeDependencyCheckReport(dependencyCheckReport({ cvss })),
      /CVSS vector/i,
    )
  }
})

test('accepts only one exact Maven or JavaScript package identity', () => {
  assert.equal(
    normalizeDependencyCheckReport(dependencyCheckReport({
      packageId: 'pkg:maven/org.example/example@1.2.3',
    })).findings[0].component,
    'org.example:example',
  )
  for (const packageId of [
    'pkg:npm/DOMPurify@3.2.4',
    'pkg:javascript/DOMPurify',
    'pkg:javascript/group/DOMPurify@3.2.4',
  ]) {
    assert.throws(
      () => normalizeDependencyCheckReport(dependencyCheckReport({ packageId })),
      /exact.*package version|package identity/i,
    )
  }
})

test('real Dependency-Check report passes known schema variants but fails closed on missing CVSS', {
  skip: REAL_REPORT ? false : 'set DEPENDENCY_CHECK_REAL_REPORT to a Dependency-Check 12.2.2 JSON report',
}, async () => {
  const report = JSON.parse(await readFile(REAL_REPORT, 'utf8'))

  assert.throws(
    () => normalizeDependencyCheckReport(report),
    /finding CVSS score must be a CVSS score from 0 to 10/i,
  )

  const withCvssOnly = structuredClone(report)
  for (const dependency of withCvssOnly.dependencies) {
    dependency.vulnerabilities = (dependency.vulnerabilities ?? []).filter((vulnerability) =>
      vulnerability.cvssv4 || vulnerability.cvssv3 || vulnerability.cvssv2)
  }
  const scan = normalizeDependencyCheckReport(withCvssOnly)
  assert.ok(scan.findings.some((finding) =>
    finding.component === 'DOMPurify' && finding.version === '3.2.4'))
})
