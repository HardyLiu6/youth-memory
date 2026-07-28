import path from 'node:path'

const FULL_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u
const SHA256 = /^[0-9a-f]{64}$/u
const IMAGE_DIGEST = /^sha256:[0-9a-f]{64}$/u
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/u
const ALLOWED_ECOSYSTEMS = new Set(['pnpm', 'maven', 'container'])
const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN']
const REQUIRED_SCAN_KEYS = ['pnpm:production', 'pnpm:build', 'maven:backend']
const OWASP_DEPENDENCY_CHECK_VERSION = '12.2.2'

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function requiredText(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`${label} must be configured`)
  }
  return value.trim()
}

function isoTimestamp(value, label) {
  const input = requiredText(value, label)
  const normalizedInput = /[+-]\d{2}$/u.test(input) ? `${input}:00` : input
  const milliseconds = Date.parse(normalizedInput)
  if (!Number.isFinite(milliseconds)) throw new Error(`${label} must be a valid timestamp`)
  return new Date(milliseconds).toISOString()
}

function score(value, label) {
  if (!Number.isFinite(value) || value < 0 || value > 10) {
    throw new Error(`${label} must be a CVSS score from 0 to 10`)
  }
  return value
}

function dependencyCheckScore(value, label) {
  const normalized = typeof value === 'string' && /^(?:\d+(?:\.\d+)?|\.\d+)$/u.test(value.trim())
    ? Number(value.trim())
    : value
  return score(normalized, label)
}

function severity(value) {
  const normalized = String(value ?? '').trim().toUpperCase()
  if (normalized === 'MODERATE') return 'MEDIUM'
  if (normalized === 'INFO') return 'UNKNOWN'
  return SEVERITIES.includes(normalized) ? normalized : 'UNKNOWN'
}

function scanner(name, version) {
  return { name: requiredText(name, 'scanner name'), version: requiredText(version, 'scanner version') }
}

function normalizedRawEvidence(value) {
  if (!isRecord(value) || !SHA256.test(value.sha256 ?? '')) {
    throw new Error('raw scanner evidence SHA-256 is missing or malformed')
  }
  return {
    sha256: value.sha256,
    generatedAt: isoTimestamp(value.generatedAt, 'raw scanner evidence generation time'),
    commandScope: requiredText(value.commandScope, 'raw scanner command scope'),
  }
}

function cleanUrl(value, label) {
  const url = requiredText(value, label)
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    throw new Error(`${label} must be an HTTP(S) URL`)
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error(`${label} must be a credential-free HTTP(S) URL`)
  }
  return parsed.toString()
}

function normalizedFinding({
  ecosystem,
  scope,
  component,
  version,
  advisory,
  advisoryUrl,
  findingSeverity,
  cvssScore,
  cvssVector,
  exploitabilityStatus = 'UNKNOWN',
  exploitabilityScore = null,
  exploitabilityEvidence,
}) {
  const normalizedCvssScore = score(cvssScore, 'finding CVSS score')
  const scannerSeverity = severity(findingSeverity)
  const cvssSeverity = normalizedCvssScore >= 9 ? 'CRITICAL'
    : normalizedCvssScore >= 7 ? 'HIGH'
      : normalizedCvssScore >= 4 ? 'MEDIUM' : 'LOW'
  const riskRank = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 }
  const effectiveSeverity = scannerSeverity === 'UNKNOWN'
    ? 'UNKNOWN'
    : riskRank[scannerSeverity] >= riskRank[cvssSeverity] ? scannerSeverity : cvssSeverity
  const normalizedStatus = String(exploitabilityStatus ?? '').trim().toUpperCase()
  if (!['KNOWN_EXPLOITED', 'NO_KNOWN_EXPLOIT', 'UNKNOWN'].includes(normalizedStatus)) {
    throw new Error('finding exploitability status is malformed')
  }
  const normalizedExploitabilityScore = exploitabilityScore === null || exploitabilityScore === undefined
    ? null
    : score(exploitabilityScore, 'finding exploitability score')
  return {
    ecosystem: requiredText(ecosystem, 'finding ecosystem'),
    scope: requiredText(scope, 'finding scope'),
    component: requiredText(component, 'finding component'),
    version: requiredText(version, 'finding version'),
    advisory: requiredText(advisory, 'finding advisory'),
    advisoryUrl: cleanUrl(advisoryUrl, 'finding advisory URL'),
    severity: effectiveSeverity,
    cvssScore: normalizedCvssScore,
    cvssVector: requiredText(cvssVector, 'finding CVSS vector'),
    exploitability: {
      status: normalizedStatus,
      score: normalizedExploitabilityScore,
      evidence: requiredText(exploitabilityEvidence, 'finding exploitability evidence'),
    },
  }
}

function scanDatabaseSummary(sources) {
  if (!Array.isArray(sources) || sources.length === 0) {
    throw new Error('scanner database metadata is empty')
  }
  const normalized = sources.map((source) => ({
    name: requiredText(source?.name, 'scanner database name'),
    updatedAt: isoTimestamp(source?.updatedAt ?? source?.timestamp, 'scanner database timestamp'),
  }))
  const oldest = normalized.reduce((minimum, source) =>
    Date.parse(source.updatedAt) < Date.parse(minimum) ? source.updatedAt : minimum, normalized[0].updatedAt)
  return { databaseSources: normalized, databaseUpdatedAt: oldest }
}

function assertPnpmMetadata(report) {
  const counts = report?.metadata?.vulnerabilities
  if (!isRecord(counts)) throw new Error('pnpm audit metadata is malformed')
  for (const key of ['info', 'low', 'moderate', 'high', 'critical']) {
    if (!Number.isInteger(counts[key]) || counts[key] < 0) {
      throw new Error('pnpm audit vulnerability counts are malformed')
    }
  }
  return counts
}

function canonicalGhsa(value) {
  const match = String(value ?? '').trim().match(/^GHSA-([A-Za-z0-9]{4})-([A-Za-z0-9]{4})-([A-Za-z0-9]{4})$/iu)
  return match ? `GHSA-${match[1].toLowerCase()}-${match[2].toLowerCase()}-${match[3].toLowerCase()}` : null
}

function canonicalCve(value) {
  const match = String(value ?? '').trim().match(/^CVE-(\d{4})-(\d{4,})$/iu)
  return match ? `CVE-${match[1]}-${match[2]}` : null
}

function advisoryIdentityFromUrl(value) {
  if (typeof value !== 'string') return null
  let parsed
  try {
    parsed = new URL(value)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null
  if (parsed.hostname === 'github.com') {
    const match = parsed.pathname.match(/(?:^\/advisories\/|\/security\/advisories\/)(GHSA-[A-Za-z0-9-]+)\/?$/iu)
    return canonicalGhsa(match?.[1])
  }
  if (parsed.hostname === 'nvd.nist.gov') {
    const match = parsed.pathname.match(/^\/vuln\/detail\/(CVE-\d{4}-\d{4,})\/?$/iu)
    return canonicalCve(match?.[1])
  }
  return null
}

function dependencyCheckAliases(vulnerability) {
  const aliases = new Set()
  const name = canonicalGhsa(vulnerability?.name) ?? canonicalCve(vulnerability?.name)
  if (name) aliases.add(name)
  for (const reference of vulnerability?.references ?? []) {
    const identity = advisoryIdentityFromUrl(reference?.url)
    if (identity) aliases.add(identity)
  }
  return aliases
}

function normalizeOfficialAdvisories(entries, expectedAdvisories, requiredAdvisories) {
  if (!Array.isArray(entries)) throw new Error('official GHSA evidence is missing')
  const details = new Map()
  for (const entry of entries) {
    if (!isRecord(entry)) throw new Error('official GHSA evidence entry is malformed')
    const id = canonicalGhsa(entry.id)
    if (!id) throw new Error('official GHSA evidence advisory id is malformed')
    if (details.has(id)) throw new Error('official GHSA evidence contains a duplicate advisory')
    const expectedUrl = `https://github.com/advisories/${id}`
    if (cleanUrl(entry.url, 'official GHSA evidence advisory URL') !== expectedUrl) {
      throw new Error('official GHSA evidence advisory URL is not exact')
    }
    if (!SHA256.test(entry.querySha256 ?? '') || !SHA256.test(entry.responseSha256 ?? '')
        || !isRecord(entry.rateLimit)
        || !Number.isInteger(entry.rateLimit.remaining) || entry.rateLimit.remaining < 1
        || !Number.isInteger(entry.rateLimit.limit) || entry.rateLimit.limit < entry.rateLimit.remaining) {
      throw new Error('official GHSA evidence hash or rate-limit metadata is malformed')
    }
    const detail = {
      id,
      url: expectedUrl,
      cvssScore: score(entry.cvssScore, 'official GHSA evidence CVSS score'),
      cvssVector: requiredText(entry.cvssVector, 'official GHSA evidence CVSS vector'),
      apiFetchedAt: isoTimestamp(entry.apiFetchedAt, 'official GHSA evidence API fetch time'),
      querySha256: entry.querySha256,
      responseSha256: entry.responseSha256,
      rateLimit: {
        remaining: entry.rateLimit.remaining,
        limit: entry.rateLimit.limit,
        resetAt: isoTimestamp(entry.rateLimit.resetAt, 'official GHSA evidence rate-limit reset'),
      },
    }
    details.set(id, detail)
  }

  const expected = new Set(expectedAdvisories.map((id) => canonicalGhsa(id)).filter(Boolean))
  const required = new Set(requiredAdvisories.map((id) => canonicalGhsa(id)).filter(Boolean))
  if (required.size !== requiredAdvisories.length) {
    throw new Error('pnpm advisory requiring CVSS evidence is missing a canonical GHSA id')
  }
  if ([...details.keys()].some((id) => !expected.has(id))
      || [...required].some((id) => !details.has(id))) {
    throw new Error('official GHSA evidence has missing, mismatched or extra advisories')
  }
  return details
}

/** Normalize pnpm's JSON advisory response while discarding dependency paths and raw registry errors. */
export function normalizePnpmAuditReport(report, {
  scope, scannerVersion, completedAt, officialAdvisories, rawEvidence,
}) {
  if (!isRecord(report) || isRecord(report.error)) throw new Error('pnpm audit did not produce a usable report')
  if (!['production', 'build'].includes(scope)) throw new Error('pnpm audit scope is malformed')
  if (!isRecord(report.advisories)) throw new Error('pnpm audit advisories are malformed')
  const metadataCounts = assertPnpmMetadata(report)

  const advisories = []
  const advisoryCounts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0 }
  for (const [reportAdvisory, advisory] of Object.entries(report.advisories)) {
    if (!isRecord(advisory) || !Array.isArray(advisory.findings) || advisory.findings.length === 0) {
      throw new Error('pnpm audit finding inventory is empty or malformed')
    }
    const rawSeverity = String(advisory.severity ?? '').trim().toLowerCase()
    if (!(rawSeverity in advisoryCounts)) throw new Error('pnpm audit advisory severity is malformed')
    advisoryCounts[rawSeverity] += 1
    const advisoryIdentity = advisory.github_advisory_id
      ?? (typeof advisory.id === 'string' && advisory.id.trim().length > 0 ? advisory.id : null)
      ?? (Array.isArray(advisory.cves) && advisory.cves.length > 0 ? advisory.cves[0] : null)
      ?? advisory.id
      ?? reportAdvisory
    advisories.push({ advisory, advisoryIdentity: String(advisoryIdentity) })
  }
  if (Object.keys(advisoryCounts).some((level) => advisoryCounts[level] !== metadataCounts[level])) {
    throw new Error('pnpm audit advisory counts do not match metadata')
  }

  const needsOfficialEvidence = advisories.filter(({ advisory }) => !(Number.isFinite(advisory.cvss?.score)
    && typeof advisory.cvss?.vectorString === 'string' && advisory.cvss.vectorString.trim().length > 0))
    .map(({ advisoryIdentity }) => advisoryIdentity)
  const officialDetails = officialAdvisories === undefined
    ? (needsOfficialEvidence.length === 0 ? new Map() : null)
    : normalizeOfficialAdvisories(
      officialAdvisories,
      advisories.map(({ advisoryIdentity }) => advisoryIdentity),
      needsOfficialEvidence,
    )
  const findings = []
  const usedOfficialDetails = new Map()
  const enrichmentTimestamps = []
  for (const { advisory, advisoryIdentity } of advisories) {
    const canonicalIdentity = canonicalGhsa(advisoryIdentity)
    const detail = canonicalIdentity ? officialDetails?.get(canonicalIdentity) : null
    for (const finding of advisory.findings) {
      const hasEmbeddedCvss = Number.isFinite(advisory.cvss?.score)
        && typeof advisory.cvss?.vectorString === 'string'
        && advisory.cvss.vectorString.trim().length > 0
      if (!hasEmbeddedCvss && !detail) {
        throw new Error('new pnpm audit JSON requires exact official GHSA CVSS evidence')
      }
      const useOfficialCvss = detail && (!hasEmbeddedCvss || detail.cvssScore > advisory.cvss.score)
      if (useOfficialCvss) {
        usedOfficialDetails.set(detail.id, detail)
        enrichmentTimestamps.push(detail.apiFetchedAt)
      }
      findings.push(normalizedFinding({
        ecosystem: 'pnpm',
        scope,
        component: advisory.module_name,
        version: finding?.version,
        advisory: useOfficialCvss ? detail.id : advisoryIdentity,
        advisoryUrl: useOfficialCvss ? detail.url : advisory.url,
        findingSeverity: advisory.severity,
        cvssScore: useOfficialCvss ? detail.cvssScore : advisory.cvss?.score,
        cvssVector: useOfficialCvss ? detail.cvssVector : advisory.cvss?.vectorString,
        exploitabilityStatus: 'UNKNOWN',
        exploitabilityScore: null,
        exploitabilityEvidence: useOfficialCvss ? 'GitHub Security Advisory API' : 'pnpm registry advisory',
      }))
    }
  }

  const usedEnrichment = usedOfficialDetails.size > 0
  const completed = isoTimestamp(completedAt, 'pnpm live advisory response timestamp')
  const database = scanDatabaseSummary([
    { name: 'pnpm registry live advisory response', updatedAt: completed },
    ...([...new Set(enrichmentTimestamps)].length > 0 ? [{
      name: 'GitHub Security Advisory API',
      updatedAt: [...new Set(enrichmentTimestamps)].sort()[0],
    }] : []),
  ])
  return {
    status: 'PASS',
    ecosystem: 'pnpm',
    scope,
    scanner: scanner(usedEnrichment ? 'pnpm audit + GitHub Security Advisory API' : 'pnpm audit', scannerVersion),
    ...(usedEnrichment ? {
      enrichmentScanner: scanner('GitHub Security Advisory API', '2022-11-28'),
      advisoryEvidence: [...usedOfficialDetails.values()].map((detail) => ({
        id: detail.id,
        apiFetchedAt: detail.apiFetchedAt,
        querySha256: detail.querySha256,
        responseSha256: detail.responseSha256,
        rateLimit: { ...detail.rateLimit },
      })),
    } : {}),
    ...(rawEvidence ? { rawEvidence: normalizedRawEvidence(rawEvidence) } : {}),
    ...database,
    findings: sortFindings(findings),
  }
}

function decodedPurlSegment(value) {
  try {
    const decoded = decodeURIComponent(value)
    return decoded.length > 0 && !/[\u0000-\u001f\u007f/@?#]/u.test(decoded) ? decoded : null
  } catch {
    return null
  }
}

function parseMavenPurl(value) {
  const match = String(value ?? '').match(/^pkg:maven\/([^/]+)\/([^@]+)@([^?#]+)(?:[?#].*)?$/u)
  if (!match) return null
  const namespace = decodedPurlSegment(match[1])
  const name = decodedPurlSegment(match[2])
  const version = decodedPurlSegment(match[3])
  return namespace && name && version ? { component: `${namespace}:${name}`, version } : null
}

function parseJavascriptPurl(value) {
  const match = String(value ?? '').match(/^pkg:javascript\/([^/@?#]+)@([^/?#]+)(?:[?#].*)?$/u)
  if (!match) return null
  const component = decodedPurlSegment(match[1])
  const version = decodedPurlSegment(match[2])
  return component && version ? { component, version } : null
}

function dependencyPackage(dependency) {
  const packages = Array.isArray(dependency?.packages)
    ? dependency.packages
      .map((candidate) => parseMavenPurl(candidate?.id) ?? parseJavascriptPurl(candidate?.id))
      .filter(Boolean)
    : []
  const unique = [...new Map(packages.map((candidate) => [`${candidate.component}@${candidate.version}`, candidate])).values()]
  if (unique.length !== 1) {
    throw new Error('Dependency-Check dependency does not have one exact Maven or JavaScript package version')
  }
  return unique[0]
}

const CVSS_V3_METRICS = [
  ['attackVector', 'AV', { NETWORK: 'N', ADJACENT_NETWORK: 'A', LOCAL: 'L', PHYSICAL: 'P' }],
  ['attackComplexity', 'AC', { LOW: 'L', HIGH: 'H' }],
  ['privilegesRequired', 'PR', { NONE: 'N', LOW: 'L', HIGH: 'H' }],
  ['userInteraction', 'UI', { NONE: 'N', REQUIRED: 'R' }],
  ['scope', 'S', { UNCHANGED: 'U', CHANGED: 'C' }],
  ['confidentialityImpact', 'C', { NONE: 'N', LOW: 'L', HIGH: 'H' }],
  ['integrityImpact', 'I', { NONE: 'N', LOW: 'L', HIGH: 'H' }],
  ['availabilityImpact', 'A', { NONE: 'N', LOW: 'L', HIGH: 'H' }],
]

function dependencyCheckCvssV3Vector(cvss) {
  if (typeof cvss?.vectorString === 'string' && cvss.vectorString.trim().length > 0) {
    return cvss.vectorString
  }
  const version = String(cvss?.version ?? '').trim()
  if (!['3.0', '3.1'].includes(version)) return cvss?.vectorString
  const metrics = []
  for (const [field, abbreviation, values] of CVSS_V3_METRICS) {
    const mapped = values[cvss?.[field]]
    if (!mapped) return cvss?.vectorString
    metrics.push(`${abbreviation}:${mapped}`)
  }
  return `CVSS:${version}/${metrics.join('/')}`
}

function dependencyCheckCvss(vulnerability) {
  let firstInvalidCandidate
  const candidates = [
    { cvss: vulnerability?.cvssv4, versionRank: 4 },
    { cvss: vulnerability?.cvssv3, versionRank: 3 },
    { cvss: vulnerability?.cvssv2, versionRank: 2 },
  ].flatMap(({ cvss, versionRank }) => {
    if (!cvss) return []
    const cvssVector = cvss === vulnerability?.cvssv3
      ? dependencyCheckCvssV3Vector(cvss)
      : cvss.vectorString
    try {
      return [{
        cvssScore: dependencyCheckScore(cvss.baseScore, 'finding CVSS score'),
        cvssVector: requiredText(cvssVector, 'finding CVSS vector'),
        exploitabilityScore: cvss.exploitabilityScore === null || cvss.exploitabilityScore === undefined
          ? null
          : dependencyCheckScore(cvss.exploitabilityScore, 'finding exploitability score'),
        versionRank,
      }]
    } catch (error) {
      firstInvalidCandidate ??= error
      return []
    }
  }).sort((left, right) => right.cvssScore - left.cvssScore || right.versionRank - left.versionRank)
  const strongest = candidates[0]
  if (!strongest) {
    if (firstInvalidCandidate) throw firstInvalidCandidate
    return null
  }
  return {
    cvssScore: strongest.cvssScore,
    cvssVector: strongest.cvssVector,
    exploitabilityScore: strongest.exploitabilityScore,
  }
}

function dependencyCheckReportCvss(report) {
  const byAlias = new Map()
  for (const dependency of report?.dependencies ?? []) {
    const vulnerabilities = dependency?.vulnerabilities ?? []
    if (!Array.isArray(vulnerabilities)) throw new Error('Dependency-Check vulnerabilities are malformed')
    for (const vulnerability of vulnerabilities) {
      const cvss = dependencyCheckCvss(vulnerability)
      if (!cvss) continue
      for (const alias of dependencyCheckAliases(vulnerability)) {
        const previous = byAlias.get(alias)
        if (!previous || cvss.cvssScore > previous.cvss.cvssScore) {
          byAlias.set(alias, { cvss, source: vulnerability })
        }
      }
    }
  }
  return byAlias
}

function dependencyCheckMissingGithubAdvisories(report, reportCvss = dependencyCheckReportCvss(report)) {
  const ids = new Set()
  for (const dependency of report?.dependencies ?? []) {
    const vulnerabilities = dependency?.vulnerabilities ?? []
    if (!Array.isArray(vulnerabilities)) throw new Error('Dependency-Check vulnerabilities are malformed')
    for (const vulnerability of vulnerabilities) {
      if (dependencyCheckCvss(vulnerability)) continue
      const aliases = dependencyCheckAliases(vulnerability)
      if ([...aliases].some((alias) => reportCvss.has(alias))) continue
      const ghsaIds = [...aliases].map((alias) => canonicalGhsa(alias)).filter(Boolean)
      if (ghsaIds.length !== 1) {
        throw new Error('Dependency-Check finding without CVSS needs one exact GHSA reference')
      }
      ids.add(ghsaIds[0])
    }
  }
  return [...ids]
}

export function missingDependencyCheckGithubAdvisories(report) {
  return dependencyCheckMissingGithubAdvisories(report)
}

/** Normalize OWASP Dependency-Check JSON without retaining local paths, hashes or descriptions. */
export function normalizeDependencyCheckReport(report, { rawEvidence, officialAdvisories } = {}) {
  if (!isRecord(report) || !isRecord(report.scanInfo)) {
    throw new Error('OWASP Dependency-Check report is malformed')
  }
  if (!Array.isArray(report.dependencies) || report.dependencies.length === 0) {
    throw new Error('OWASP Dependency-Check dependency inventory is empty')
  }
  if (report.scanInfo.engineVersion !== OWASP_DEPENDENCY_CHECK_VERSION) {
    throw new Error(`OWASP Dependency-Check engine version must be exactly ${OWASP_DEPENDENCY_CHECK_VERSION}`)
  }
  const reportCvss = dependencyCheckReportCvss(report)
  const requiredOfficialAdvisories = dependencyCheckMissingGithubAdvisories(report, reportCvss)
  const officialDetails = officialAdvisories === undefined
    ? (requiredOfficialAdvisories.length === 0 ? new Map() : null)
    : normalizeOfficialAdvisories(
      officialAdvisories,
      requiredOfficialAdvisories,
      requiredOfficialAdvisories,
    )
  const enrichmentTimestamps = []
  const findings = []
  for (const dependency of report.dependencies) {
    const vulnerabilities = dependency?.vulnerabilities ?? []
    if (!Array.isArray(vulnerabilities)) throw new Error('Dependency-Check vulnerabilities are malformed')
    if (vulnerabilities.length === 0) continue
    const packageIdentity = dependencyPackage(dependency)
    for (const vulnerability of vulnerabilities) {
      const embeddedCvss = dependencyCheckCvss(vulnerability)
      const aliases = dependencyCheckAliases(vulnerability)
      const aliasEvidence = [...aliases].map((alias) => reportCvss.get(alias)).filter(Boolean)
        .sort((left, right) => right.cvss.cvssScore - left.cvss.cvssScore)[0]
      const aliasCvss = aliasEvidence?.cvss
      const ghsaIds = [...aliases].map((alias) => canonicalGhsa(alias)).filter(Boolean)
      const officialDetail = ghsaIds.length === 1 ? officialDetails?.get(ghsaIds[0]) : null
      const cvss = embeddedCvss ?? aliasCvss ?? (officialDetail ? {
        cvssScore: officialDetail.cvssScore,
        cvssVector: officialDetail.cvssVector,
        exploitabilityScore: null,
      } : null)
      if (!cvss) {
        throw new Error('Dependency-Check finding lacks exact CVSS evidence')
      }
      if (officialDetail && !embeddedCvss && !aliasCvss) {
        enrichmentTimestamps.push(officialDetail.apiFetchedAt)
      }
      const knownExploited = vulnerability?.knownExploitedVulnerability === true
        || isRecord(vulnerability?.knownExploitedVulnerability)
      findings.push(normalizedFinding({
        ecosystem: 'maven',
        scope: 'backend',
        ...packageIdentity,
        advisory: vulnerability?.name,
        advisoryUrl: officialDetail?.url
          ?? vulnerability?.references?.find((reference) => /^https?:\/\//u.test(reference?.url ?? ''))?.url,
        findingSeverity: vulnerability?.severity,
        cvssScore: cvss.cvssScore,
        cvssVector: cvss.cvssVector,
        exploitabilityStatus: knownExploited ? 'KNOWN_EXPLOITED' : 'UNKNOWN',
        exploitabilityScore: cvss.exploitabilityScore,
        exploitabilityEvidence: knownExploited
          ? 'OWASP Dependency-Check known exploited vulnerability flag'
          : embeddedCvss
            ? 'OWASP Dependency-Check CVSS'
            : aliasCvss
              ? 'OWASP Dependency-Check same-report alias CVSS'
              : 'GitHub Security Advisory API',
      }))
    }
  }
  const usedEnrichment = enrichmentTimestamps.length > 0
  const database = scanDatabaseSummary([
    ...report.scanInfo.dataSource,
    ...(usedEnrichment ? [{
      name: 'GitHub Security Advisory API',
      updatedAt: [...new Set(enrichmentTimestamps)].sort()[0],
    }] : []),
  ])
  return {
    status: 'PASS',
    ecosystem: 'maven',
    scope: 'backend',
    scanner: scanner(
      usedEnrichment ? 'OWASP Dependency-Check + GitHub Security Advisory API' : 'OWASP Dependency-Check',
      report.scanInfo.engineVersion,
    ),
    ...(usedEnrichment ? {
      enrichmentScanner: scanner('GitHub Security Advisory API', '2022-11-28'),
      advisoryEvidence: [...officialDetails.values()].map((detail) => ({
        id: detail.id,
        apiFetchedAt: detail.apiFetchedAt,
        querySha256: detail.querySha256,
        responseSha256: detail.responseSha256,
        rateLimit: { ...detail.rateLimit },
      })),
    } : {}),
    ...(rawEvidence ? { rawEvidence: normalizedRawEvidence(rawEvidence) } : {}),
    ...database,
    findings: sortFindings(findings),
  }
}

/** Normalize a scanner-neutral container envelope so Trivy/Grype adapters can be added without changing the gate. */
export function normalizeContainerScan(report) {
  if (!isRecord(report) || report.schemaVersion !== 1 || !isRecord(report.scanner)
      || !isRecord(report.image) || !Array.isArray(report.findings)) {
    throw new Error('container scanner report is malformed')
  }
  const imageReference = requiredText(report.image.reference, 'container image reference')
  const imageDigest = requiredText(report.image.digest, 'container image digest')
  if (!IMAGE_DIGEST.test(imageDigest)) throw new Error('container image digest is malformed')
  if (report.findings.length === 0 && report.inventoryCount === undefined) {
    throw new Error('container scanner report needs a non-empty inventory count')
  }
  if (report.inventoryCount !== undefined
      && (!Number.isInteger(report.inventoryCount) || report.inventoryCount < 1)) {
    throw new Error('container scanner inventory count is malformed')
  }
  const completed = isoTimestamp(report.scanner.databaseUpdatedAt, 'container scanner database timestamp')
  const reportScanner = scanner(report.scanner.name, report.scanner.version)
  const findings = report.findings.map((finding) => normalizedFinding({
    ecosystem: 'container',
    scope: imageReference,
    component: finding?.component,
    version: finding?.version,
    advisory: finding?.advisory,
    advisoryUrl: finding?.advisoryUrl,
    findingSeverity: finding?.severity,
    cvssScore: finding?.cvssScore,
    cvssVector: finding?.cvssVector,
    exploitabilityStatus: finding?.exploitability,
    exploitabilityScore: finding?.exploitabilityScore ?? null,
    exploitabilityEvidence: `${reportScanner.name} container advisory`,
  }))
  return {
    status: 'PASS',
    ecosystem: 'container',
    scope: imageReference,
    imageDigest,
    scanner: reportScanner,
    databaseSources: [{ name: `${reportScanner.name} vulnerability database`, updatedAt: completed }],
    databaseUpdatedAt: completed,
    findings: sortFindings(findings),
  }
}

export function createNotRunScan({ ecosystem, scope, scannerName, scannerVersion, reason }) {
  if (!ALLOWED_ECOSYSTEMS.has(ecosystem)) throw new Error('NOT_RUN scanner ecosystem is malformed')
  return {
    status: 'NOT_RUN',
    ecosystem,
    scope: requiredText(scope, 'NOT_RUN scanner scope'),
    scanner: scanner(scannerName, scannerVersion),
    databaseSources: [],
    databaseUpdatedAt: null,
    findings: null,
    reason: requiredText(reason, 'NOT_RUN scanner reason').slice(0, 160),
  }
}

function riskIdentity(value) {
  return [value.ecosystem, value.scope, value.component, value.version, value.advisory].join('\u0000')
}

export function validateRiskRegister(register, { now }) {
  if (!isRecord(register) || register.schemaVersion !== 1 || !Array.isArray(register.entries)) {
    throw new Error('dependency risk register schema is invalid')
  }
  const today = isoTimestamp(now, 'risk register evaluation time').slice(0, 10)
  const identities = new Set()
  for (const entry of register.entries) {
    if (!isRecord(entry)) throw new Error('dependency risk register entry is invalid')
    const allowedKeys = new Set([
      'ecosystem', 'scope', 'component', 'version', 'advisory',
      'conclusion', 'mitigation', 'owner', 'dueDate',
    ])
    if (Object.keys(entry).some((key) => !allowedKeys.has(key))) {
      throw new Error('dependency risk register entry contains unsupported fields')
    }
    if (!ALLOWED_ECOSYSTEMS.has(entry.ecosystem)) throw new Error('dependency risk register ecosystem is invalid')
    for (const key of ['scope', 'component', 'version', 'advisory', 'conclusion', 'mitigation', 'owner']) {
      requiredText(entry[key], `dependency risk register ${key}`)
    }
    const parsedDueDate = new Date(`${entry.dueDate}T00:00:00Z`)
    if (!DATE_ONLY.test(entry.dueDate ?? '') || !Number.isFinite(parsedDueDate.getTime())
        || parsedDueDate.toISOString().slice(0, 10) !== entry.dueDate) {
      throw new Error('dependency risk register dueDate is invalid')
    }
    if (entry.dueDate < today) throw new Error('dependency risk register entry is expired')
    const identity = riskIdentity(entry)
    if (identities.has(identity)) throw new Error('dependency risk register contains a duplicate entry')
    identities.add(identity)
  }
  return register
}

function scanKey(scan) {
  return `${scan.ecosystem}:${scan.scope}`
}

function sortFindings(findings) {
  return [...findings].sort((left, right) => {
    const severityOrder = SEVERITIES.indexOf(left.severity) - SEVERITIES.indexOf(right.severity)
    if (severityOrder !== 0) return severityOrder
    return riskIdentity(left).localeCompare(riskIdentity(right), 'en')
  })
}

export function evaluateDependencySecurity({ scans, riskRegister, now, maxDatabaseAgeHours }) {
  const reasons = []
  const evaluationTime = isoTimestamp(now, 'dependency security evaluation time')
  if (!Array.isArray(scans)) throw new Error('dependency security scans must be an array')
  if (!Number.isFinite(maxDatabaseAgeHours) || maxDatabaseAgeHours <= 0) {
    throw new Error('dependency security maximum database age is invalid')
  }

  const keyed = new Map()
  for (const scan of scans) {
    if (!isRecord(scan) || !ALLOWED_ECOSYSTEMS.has(scan.ecosystem)) {
      reasons.push('scanner report is malformed')
      continue
    }
    const key = scanKey(scan)
    if (keyed.has(key)) reasons.push(`duplicate scanner report: ${key}`)
    keyed.set(key, scan)
  }
  for (const key of REQUIRED_SCAN_KEYS) {
    if (!keyed.has(key)) reasons.push(`mandatory scanner report is missing: ${key.replace(':', '.')}`)
  }

  let operationallyComplete = reasons.length === 0
  const maximumAgeMilliseconds = maxDatabaseAgeHours * 60 * 60 * 1000
  for (const scan of scans) {
    if (scan?.status !== 'PASS') {
      operationallyComplete = false
      reasons.push(`scanner NOT_RUN: ${scan?.ecosystem ?? 'unknown'}.${scan?.scope ?? 'unknown'} (${scan?.reason ?? 'failed'})`)
      continue
    }
    if (!Array.isArray(scan.findings) || !Array.isArray(scan.databaseSources) || scan.databaseSources.length === 0) {
      operationallyComplete = false
      reasons.push(`scanner report is empty or malformed: ${scan.ecosystem}.${scan.scope}`)
      continue
    }
    for (const source of scan.databaseSources) {
      const age = Date.parse(evaluationTime) - Date.parse(source.updatedAt)
      if (!Number.isFinite(age) || age < 0 || age > maximumAgeMilliseconds) {
        operationallyComplete = false
        reasons.push(`scanner database is stale or invalid: ${scan.ecosystem}.${scan.scope}/${source.name}`)
      }
    }
  }
  if (!operationallyComplete) {
    return { status: 'NOT_RUN', counts: null, riskDecisions: [], reasons: [...new Set(reasons)] }
  }

  let validatedRegister
  try {
    validatedRegister = validateRiskRegister(riskRegister, { now: evaluationTime })
  } catch (error) {
    reasons.push(error.message)
    validatedRegister = { entries: [] }
  }
  const findings = scans.flatMap((scan) => scan.findings)
  const counts = Object.fromEntries(SEVERITIES.map((level) => [level, 0]))
  for (const finding of findings) counts[finding.severity] += 1
  if (counts.CRITICAL > 0 || counts.HIGH > 0) {
    reasons.push('Critical/High findings are not risk-acceptable')
  }
  if (counts.UNKNOWN > 0) reasons.push('Findings with unknown severity are not acceptable')

  const medium = new Map(findings.filter((finding) => finding.severity === 'MEDIUM')
    .map((finding) => [riskIdentity(finding), finding]))
  const registered = new Map(validatedRegister.entries.map((entry) => [riskIdentity(entry), entry]))
  for (const identity of medium.keys()) {
    if (!registered.has(identity)) reasons.push('Medium finding is missing an exact risk-register entry')
  }
  for (const identity of registered.keys()) {
    if (!medium.has(identity)) reasons.push('risk register contains an extra or stale entry')
  }

  return {
    status: reasons.length === 0 ? 'PASS' : 'FAIL',
    counts,
    riskDecisions: [...medium.keys()].filter((identity) => registered.has(identity))
      .map((identity) => ({ ...registered.get(identity) })),
    reasons: [...new Set(reasons)],
  }
}

function reportScan(scan) {
  return {
    status: scan.status,
    ecosystem: scan.ecosystem,
    scope: scan.scope,
    ...(scan.imageDigest ? { imageDigest: scan.imageDigest } : {}),
    scanner: { ...scan.scanner },
    ...(scan.enrichmentScanner ? { enrichmentScanner: { ...scan.enrichmentScanner } } : {}),
    ...(scan.rawEvidence ? { rawEvidence: { ...scan.rawEvidence } } : {}),
    ...(scan.advisoryEvidence ? {
      advisoryEvidence: scan.advisoryEvidence.map((entry) => ({
        ...entry, rateLimit: { ...entry.rateLimit },
      })),
    } : {}),
    databaseUpdatedAt: scan.databaseUpdatedAt,
    databaseSources: scan.databaseSources?.map((source) => ({ ...source })) ?? [],
    findings: scan.findings?.map((finding) => ({
      ...finding,
      exploitability: { ...finding.exploitability },
    })) ?? null,
    ...(scan.reason ? { reason: scan.reason } : {}),
  }
}

export function createDependencySecurityReport({ candidateSha, generatedAt, hashes, scans, evaluation }) {
  if (!FULL_SHA.test(candidateSha ?? '')) throw new Error('candidate SHA must be a full lowercase Git OID')
  if (!SHA256.test(hashes?.packageJsonSha256 ?? '') || !SHA256.test(hashes?.pnpmLockSha256 ?? '')
      || !SHA256.test(hashes?.pnpmWorkspaceSha256 ?? '')
      || !SHA256.test(hashes?.backendPomSha256 ?? '')
      || !SHA256.test(hashes?.riskRegisterSha256 ?? '')
      || (hashes?.dependencyCheckSuppressionsSha256 !== undefined
        && !SHA256.test(hashes.dependencyCheckSuppressionsSha256))) {
    throw new Error('dependency input hashes must be SHA-256 values')
  }
  if (!['PASS', 'FAIL', 'NOT_RUN'].includes(evaluation?.status)) {
    throw new Error('dependency security evaluation status is invalid')
  }
  for (const scan of scans.filter((entry) => entry?.status === 'PASS'
    && REQUIRED_SCAN_KEYS.includes(`${entry.ecosystem}:${entry.scope}`))) {
    normalizedRawEvidence(scan.rawEvidence)
  }
  return {
    schemaVersion: 1,
    candidateSha,
    generatedAt: isoTimestamp(generatedAt, 'dependency security report time'),
    status: evaluation.status,
    target: { CRITICAL: 0, HIGH: 0, mediumRequiresRiskRegister: true },
    inputs: {
      packageJsonSha256: hashes.packageJsonSha256,
      pnpmLockSha256: hashes.pnpmLockSha256,
      pnpmWorkspaceSha256: hashes.pnpmWorkspaceSha256,
      backendPomSha256: hashes.backendPomSha256,
      riskRegisterSha256: hashes.riskRegisterSha256,
      ...(hashes.dependencyCheckSuppressionsSha256 ? {
        dependencyCheckSuppressionsSha256: hashes.dependencyCheckSuppressionsSha256,
      } : {}),
    },
    scans: scans.map(reportScan),
    result: {
      counts: evaluation.counts,
      reasons: [...evaluation.reasons],
      riskDecisions: evaluation.riskDecisions.map((decision) => ({ ...decision })),
    },
  }
}

export function buildDependencyScannerPlan({
  repositoryRoot,
  rawDirectory,
  pnpmCommand = 'pnpm',
  pnpmCommandArgs = [],
}) {
  const officialRegistry = '--registry=https://registry.npmjs.org/'
  return [
    {
      id: 'frontend-production',
      command: pnpmCommand,
      args: [...pnpmCommandArgs, 'audit', '--prod', '--json', officialRegistry],
      cwd: path.join(repositoryRoot, 'frontend'),
      output: path.join(rawDirectory, 'pnpm-production.json'),
      evidenceCommand: `pnpm audit --prod --json ${officialRegistry}`,
    },
    {
      id: 'frontend-build',
      command: pnpmCommand,
      args: [...pnpmCommandArgs, 'audit', '--dev', '--json', officialRegistry],
      cwd: path.join(repositoryRoot, 'frontend'),
      output: path.join(rawDirectory, 'pnpm-build.json'),
      evidenceCommand: `pnpm audit --dev --json ${officialRegistry}`,
    },
    {
      id: 'backend',
      command: 'mvn',
      args: [
        '-f', path.join(repositoryRoot, 'backend', 'pom.xml'),
        '-Pdependency-security',
        'org.owasp:dependency-check-maven:check',
        '-Dformats=JSON',
        '-DfailBuildOnCVSS=11',
        '-DprettyPrint=true',
        `-Dodc.outputDirectory=${path.join(rawDirectory, 'dependency-check')}`,
      ],
      cwd: repositoryRoot,
      output: path.join(rawDirectory, 'dependency-check', 'dependency-check-report.json'),
      evidenceCommand: 'mvn dependency-check:check --format JSON',
    },
  ]
}
