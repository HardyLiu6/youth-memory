import { lstat, readFile, realpath, stat } from 'node:fs/promises'
import path from 'node:path'

export const REQUIRED_GATES = [
  ['CQ-01', 'P0 场景验收'],
  ['CQ-02', '必需 CI 检查'],
  ['CQ-03', '业务行为变更回归'],
  ['CQ-04', '前端核心覆盖率'],
  ['CQ-05', '后端核心覆盖率'],
  ['CQ-06', '可重复交付'],
  ['DQ-01', '发布缺陷限额'],
  ['DQ-05', '缺陷回归证据'],
  ['API-01', 'P0 OpenAPI 契约覆盖'],
  ['API-02', '认证授权矩阵'],
  ['API-03', '前后端契约漂移'],
  ['API-04', '普通 API 非预期失败率'],
  ['API-05', '未授权响应隐私字段'],
  ['PF-01', '普通 API 响应时间'],
  ['PF-02', '基线负载失败率'],
  ['PF-03', '同规格性能回退'],
  ['ST-04', 'RPO 与 RTO'],
  ['ST-06', '数据库与对象联合恢复'],
  ['SEC-01', '密钥与隐私泄露'],
  ['SEC-02', '认证与授权矩阵'],
  ['SEC-03', '依赖与应用漏洞'],
  ['SEC-04', '私有媒体保护'],
  ['SEC-05', '文件上传安全'],
  ['UX-01', '桌面与移动核心流程'],
  ['UX-02', '视觉基线差异'],
  ['UX-03', '关键流程无障碍抽查'],
  ['UX-04', '用户界面工程文案扫描'],
]

export const RELEASE_EVIDENCE_GATES = REQUIRED_GATES

const RELEASE_STATUS = new Set(['NOT_RUN', 'PASS', 'FAIL'])
const FULL_SHA_PATTERN = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u
const FIRST_BASELINE_ACTUAL = 'N/A: FIRST_BASELINE'
const FIRST_BASELINE_TARGET = '同规格最近一次通过基线 P95 回退不超过 20%'

async function optionalText(file) {
  try {
    return await safeText(file)
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

async function safeText(file) {
  const absolute = path.resolve(file)
  const parsed = path.parse(absolute)
  let cursor = parsed.root
  for (const segment of absolute.slice(parsed.root.length).split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, segment)
    const info = await lstat(cursor)
    if (info.isSymbolicLink()) throw new Error(`Git 候选输入不得使用符号链接：${file}`)
  }
  const info = await lstat(absolute)
  if (!info.isFile()) throw new Error(`Git 候选输入不是普通文件：${file}`)
  return readFile(absolute, 'utf8')
}

/** 读取普通仓库或 linked worktree 的完整 HEAD，避免证据脚本依赖子进程权限。 */
export async function readGitHead(repositoryRoot) {
  const dotGit = path.join(repositoryRoot, '.git')
  const dotGitInfo = await lstat(dotGit)
  if (dotGitInfo.isSymbolicLink()) throw new Error('.git 不得使用符号链接')
  let gitDirectory = dotGit
  if (!dotGitInfo.isDirectory()) {
    const pointer = (await safeText(dotGit)).trim().match(/^gitdir:\s*(.+)$/u)
    if (!pointer) throw new Error('.git 文件不包含 gitdir 指针')
    gitDirectory = path.resolve(repositoryRoot, pointer[1])
  }

  const head = (await safeText(path.join(gitDirectory, 'HEAD'))).trim()
  if (FULL_SHA_PATTERN.test(head)) return head
  const reference = head.match(/^ref:\s*(refs\/.+)$/u)?.[1]
  if (!reference) throw new Error('HEAD 不是完整提交号或有效引用')
  const normalizedReference = path.normalize(reference)
  if (path.isAbsolute(reference)
      || normalizedReference.startsWith('..')
      || normalizedReference.split(path.sep).includes('..')) {
    throw new Error('HEAD 引用越出 Git 目录')
  }

  const commonDirectoryText = await optionalText(path.join(gitDirectory, 'commondir'))
  const commonDirectory = commonDirectoryText
    ? path.resolve(gitDirectory, commonDirectoryText.trim())
    : gitDirectory
  for (const base of [...new Set([gitDirectory, commonDirectory])]) {
    const loose = (await optionalText(path.join(base, reference)))?.trim()
    if (loose && FULL_SHA_PATTERN.test(loose)) return loose
  }
  for (const base of [...new Set([commonDirectory, gitDirectory])]) {
    const packed = await optionalText(path.join(base, 'packed-refs'))
    const match = packed?.split(/\r?\n/u)
      .map(line => line.match(/^([0-9a-f]{40}|[0-9a-f]{64})\s+(.+)$/u))
      .find(candidate => candidate?.[2] === reference)
    if (match) return match[1]
  }
  throw new Error(`无法解析 HEAD 引用：${reference}`)
}

export function createReleaseEvidenceManifest({ candidateSha, environment, owner, createdAt }) {
  return {
    schemaVersion: 2,
    candidateSha,
    buildId: 'NOT_SET',
    environment,
    createdAt,
    owner,
    overallStatus: 'NOT_RUN',
    gates: REQUIRED_GATES.map(([id, name]) => ({
      id,
      name,
      status: 'NOT_RUN',
      target: 'NOT_SET',
      actual: 'NOT_RUN',
      targetMet: null,
      numerator: null,
      denominator: null,
      command: '',
      exitCode: null,
      rawEvidencePaths: [],
      notes: '',
    })),
    defects: { S0: null, S1: null, S2: null, S3: null, unresolved: [] },
    dataEvidence: {
      backupAt: 'NOT_RUN',
      recoveryDurationSeconds: null,
      recoveryPoint: 'NOT_RUN',
      consistencyStatus: 'NOT_RUN',
    },
    release: {
      healthCheckStatus: 'NOT_RUN',
      deploymentSteps: [],
      rollbackTriggers: [],
      rollbackSteps: [],
    },
  }
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function configuredText(value) {
  return typeof value === 'string'
    && value.trim().length > 0
    && !['NOT_SET', 'NOT_RUN'].includes(value.trim())
}

function validDate(value) {
  return configuredText(value) && Number.isFinite(Date.parse(value))
}

function isNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0
}

async function validateEvidencePath(rawPath, artifactsRoot, candidateSha, gateId) {
  if (!configuredText(rawPath) || path.isAbsolute(rawPath)) return '必须是证据根目录内的相对路径'
  const root = path.resolve(artifactsRoot)
  const resolved = path.resolve(root, rawPath)
  const relative = path.relative(root, resolved)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    return '越出了证据根目录'
  }
  const gateDirectory = path.join('release', candidateSha, 'gates', gateId)
  const relativeToGate = path.relative(gateDirectory, relative)
  if (!relativeToGate || relativeToGate.startsWith('..') || path.isAbsolute(relativeToGate)) {
    return `必须位于候选提交的门禁专属目录 ${gateDirectory}`
  }
  try {
    const gateRoot = path.resolve(root, gateDirectory)
    const [realRoot, gateRootInfo, realGateRoot, realResolved] = await Promise.all([
      realpath(root),
      lstat(gateRoot),
      realpath(gateRoot),
      realpath(resolved),
    ])
    if (gateRootInfo.isSymbolicLink()) return `门禁根目录 ${gateDirectory} 不得是符号链接`
    const realGateDirectory = path.relative(realRoot, realGateRoot)
    if (realGateDirectory !== gateDirectory) {
      return `门禁根目录实际路径必须严格等于 ${gateDirectory}`
    }
    const realRelative = path.relative(realRoot, realResolved)
    if (!realRelative || realRelative.startsWith('..') || path.isAbsolute(realRelative)) {
      return '实际文件越出了证据根目录'
    }
    const realRelativeToGate = path.relative(realGateRoot, realResolved)
    if (!realRelativeToGate || realRelativeToGate.startsWith('..') || path.isAbsolute(realRelativeToGate)) {
      return `实际文件必须位于候选提交的门禁专属目录 ${gateDirectory}`
    }
    const info = await stat(resolved)
    if (!info.isFile() || info.size <= 0) return '不是非空原始证据文件'
    if (info.nlink !== 1) return '不得是硬链接（链接计数必须为 1）'
  } catch {
    return '原始证据文件不存在'
  }
  return null
}

export async function evaluateReleaseEvidence(manifest, { expectedSha, artifactsRoot }) {
  const errors = []
  if (!isRecord(manifest)) return { ok: false, status: 'FAIL', errors: ['证据清单不是对象'] }
  if (manifest.schemaVersion !== 2) errors.push('schemaVersion 必须为 2')
  if (!FULL_SHA_PATTERN.test(manifest.candidateSha ?? '')) errors.push('candidateSha 必须是完整提交号')
  if (manifest.candidateSha !== expectedSha) errors.push('candidateSha 与当前候选提交不一致')
  if (!configuredText(manifest.environment)) errors.push('environment 未填写')
  if (!configuredText(manifest.owner)) errors.push('owner 未填写')
  if (!configuredText(manifest.buildId)) errors.push('buildId 未填写')
  if (!validDate(manifest.createdAt)) errors.push('createdAt 不是有效时间')
  if (manifest.overallStatus !== 'PASS') errors.push('overallStatus 尚未标记 PASS')

  const gates = Array.isArray(manifest.gates) ? manifest.gates : []
  const expectedGateIds = REQUIRED_GATES.map(([id]) => id)
  if (gates.length !== expectedGateIds.length) errors.push('门禁条目数量不完整')
  if (gates.map(gate => gate?.id).join('|') !== expectedGateIds.join('|')) {
    errors.push('门禁条目顺序或 ID 与当前模板不一致')
  }
  for (const [index, gate] of gates.entries()) {
    const label = isRecord(gate) && configuredText(gate.id) ? gate.id : `gate[${index}]`
    if (!isRecord(gate)) {
      errors.push(`${label}: 条目不是对象`)
      continue
    }
    const firstPerformanceBaseline = gate.id === 'PF-03' && gate.status === 'N/A'
    if (firstPerformanceBaseline) {
      if (gate.actual !== FIRST_BASELINE_ACTUAL) errors.push(`${label}: 首次基线 actual 必须严格为 ${FIRST_BASELINE_ACTUAL}`)
      if (gate.target !== FIRST_BASELINE_TARGET) errors.push(`${label}: 首次基线 target 不符合固定口径`)
      if (gate.reason !== 'FIRST_BASELINE') errors.push(`${label}: 首次基线 reason 必须严格为 FIRST_BASELINE`)
      if (gate.baselineCandidateSha !== null) errors.push(`${label}: 首次基线 baselineCandidateSha 必须为 null`)
      if (gate.regressionRatio !== null) errors.push(`${label}: 首次基线 regressionRatio 必须为 null`)
      if (gate.targetMet !== null) errors.push(`${label}: 首次基线 targetMet 必须为 null`)
      if (gate.numerator !== null || gate.denominator !== null) errors.push(`${label}: 首次基线不得伪造分子分母`)
      for (const prerequisite of ['API-04', 'PF-01', 'PF-02']) {
        if (gates.find(candidate => candidate?.id === prerequisite)?.status !== 'PASS') {
          errors.push(`${label}: ${prerequisite} 必须先 PASS`)
        }
      }
    } else if (!RELEASE_STATUS.has(gate.status) || gate.status !== 'PASS') {
      errors.push(`${label}: status 不是 PASS`)
    }
    if (gate.id === 'PF-03' && gate.actual === FIRST_BASELINE_ACTUAL && !firstPerformanceBaseline) {
      errors.push(`${label}: ${FIRST_BASELINE_ACTUAL} 必须使用唯一 N/A 结构`)
    }
    if (gate.id === 'PF-03' && gate.reason === 'FIRST_BASELINE' && !firstPerformanceBaseline) {
      errors.push(`${label}: FIRST_BASELINE reason 不得伪装为 PASS`)
    }
    if (!configuredText(gate.target)) errors.push(`${label}: target 未填写`)
    if (!configuredText(gate.actual)) errors.push(`${label}: actual 未填写`)
    if (typeof gate.actual === 'string' && /^0(?:\.0+)?%?$/u.test(gate.actual.trim())) {
      errors.push(`${label}: actual 不得只写 0，必须记录带指标语义的实测值`)
    }
    if (!firstPerformanceBaseline && (!Number.isInteger(gate.numerator) || gate.numerator <= 0)) {
      errors.push(`${label}: PASS 的 numerator 必须是正整数`)
    }
    if (!firstPerformanceBaseline && (!Number.isInteger(gate.denominator) || gate.denominator <= 0)) {
      errors.push(`${label}: denominator 必须是正整数`)
    } else if (!firstPerformanceBaseline && Number.isInteger(gate.numerator) && gate.numerator !== gate.denominator) {
      errors.push(`${label}: PASS 的 ratio 必须完整通过`)
    }
    if (!firstPerformanceBaseline && gate.targetMet !== true) errors.push(`${label}: targetMet 必须明确为 true`)
    const actualRatio = typeof gate.actual === 'string'
      ? gate.actual.trim().match(/^(\d+)\s*\/\s*(\d+)$/u)
      : null
    if (
      actualRatio
      && (Number(actualRatio[1]) !== gate.numerator || Number(actualRatio[2]) !== gate.denominator)
    ) {
      errors.push(`${label}: actual 比率与 numerator/denominator 不一致`)
    }
    const targetRatio = typeof gate.target === 'string'
      ? gate.target.trim().match(/^(\d+)\s*\/\s*(\d+)$/u)
      : null
    if (
      targetRatio
      && (Number(targetRatio[1]) !== gate.numerator || Number(targetRatio[2]) !== gate.denominator)
    ) {
      errors.push(`${label}: target 比率与 numerator/denominator 不一致`)
    }
    if (!configuredText(gate.command)) errors.push(`${label}: command 未填写`)
    if (gate.exitCode !== 0) errors.push(`${label}: exitCode 必须为 0`)
    const evidencePaths = Array.isArray(gate.rawEvidencePaths) ? gate.rawEvidencePaths : []
    if (evidencePaths.length === 0) errors.push(`${label}: rawEvidencePaths 为空`)
    for (const rawPath of evidencePaths) {
      const pathError = await validateEvidencePath(
        rawPath,
        artifactsRoot,
        manifest.candidateSha,
        gate.id,
      )
      if (pathError) errors.push(`${label}: ${String(rawPath)} ${pathError}`)
    }
  }

  const defects = isRecord(manifest.defects) ? manifest.defects : null
  if (!defects) {
    errors.push('缺陷统计未填写')
  } else {
    const severities = ['S0', 'S1', 'S2', 'S3']
    for (const severity of severities) {
      if (!isNonNegativeInteger(defects[severity])) errors.push(`${severity} 缺陷数必须是非负整数`)
    }
    if (defects.S0 !== 0 || defects.S1 !== 0) errors.push('S0/S1 未清零')
    if (isNonNegativeInteger(defects.S2) && defects.S2 > 3) errors.push('S2 未关闭缺陷超过 3 项')
    if (!Array.isArray(defects.unresolved)) {
      errors.push('未关闭缺陷清单必须是数组')
    } else {
      const total = severities.every(severity => isNonNegativeInteger(defects[severity]))
        ? severities.reduce((sum, severity) => sum + defects[severity], 0)
        : null
      if (total !== null && defects.unresolved.length !== total) {
        errors.push('缺陷计数与未关闭清单数量不一致')
      }
      for (const [index, defect] of defects.unresolved.entries()) {
        const label = `unresolved[${index}]`
        if (!isRecord(defect)) {
          errors.push(`${label}: 条目不是对象`)
          continue
        }
        if (!configuredText(defect.id)) errors.push(`${label}: id 未填写`)
        if (!severities.includes(defect.severity)) errors.push(`${label}: severity 无效`)
        if (!configuredText(defect.impact)) errors.push(`${label}: impact 未填写`)
        if (!configuredText(defect.mitigation)) errors.push(`${label}: mitigation 未填写`)
        if (!configuredText(defect.owner)) errors.push(`${label}: owner 未填写`)
        if (!validDate(defect.dueAt)) errors.push(`${label}: dueAt 不是有效时间`)
      }
    }
  }

  const data = isRecord(manifest.dataEvidence) ? manifest.dataEvidence : null
  if (!data) {
    errors.push('备份恢复证据未填写')
  } else {
    if (!validDate(data.backupAt)) errors.push('backupAt 不是有效时间')
    if (typeof data.recoveryDurationSeconds !== 'number' || data.recoveryDurationSeconds < 0) {
      errors.push('recoveryDurationSeconds 必须是非负数')
    }
    if (!configuredText(data.recoveryPoint)) errors.push('recoveryPoint 未填写')
    if (data.consistencyStatus !== 'PASS') errors.push('数据库与对象一致性未通过')
  }

  const release = isRecord(manifest.release) ? manifest.release : null
  if (!release) {
    errors.push('发布与回滚证据未填写')
  } else {
    if (release.healthCheckStatus !== 'PASS') errors.push('候选健康检查未通过')
    for (const field of ['deploymentSteps', 'rollbackTriggers', 'rollbackSteps']) {
      if (!Array.isArray(release[field]) || release[field].length === 0 || !release[field].every(configuredText)) {
        errors.push(`${field} 未完整填写`)
      }
    }
  }

  const status = errors.length === 0
    ? 'PASS'
    : manifest.overallStatus === 'NOT_RUN' ? 'NOT_RUN' : 'FAIL'
  return { ok: errors.length === 0, status, errors }
}

function redact(value) {
  return String(value ?? '')
    .replace(/Bearer\s+\S+/giu, 'Bearer [REDACTED]')
    .replace(/\b(?:password|token|secret|invite(?:Code)?|verificationCode)\s*[=:]\s*\S+/giu, '[SECRET_REDACTED]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/gu, '[JWT_REDACTED]')
    .replace(/https?:\/\/\S+/giu, '[URL_REDACTED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/giu, '[EMAIL_REDACTED]')
    .replace(/(?<!\d)1[3-9]\d{9}(?!\d)/gu, '[PHONE_REDACTED]')
    .replaceAll('|', '\\|')
    .replaceAll('\n', ' ')
}

function listOrNotRun(values) {
  return Array.isArray(values) && values.length > 0
    ? values.map(value => `  - ${redact(value)}`).join('\n')
    : '  - NOT_RUN'
}

export function renderReleaseEvidenceSummary(manifest, evaluation) {
  const verifiedStatus = evaluation
    ? evaluation.ok ? 'PASS' : manifest.overallStatus === 'NOT_RUN' ? 'NOT_RUN' : 'FAIL'
    : RELEASE_STATUS.has(manifest.overallStatus) ? manifest.overallStatus : 'NOT_RUN'
  const gates = Array.isArray(manifest.gates) ? manifest.gates : []
  const rows = gates.map(gate => {
    const ratio = gate.id === 'PF-03' && gate.status === 'N/A'
      ? 'N/A'
      : Number.isInteger(gate.numerator) && Number.isInteger(gate.denominator)
      ? `${gate.numerator}/${gate.denominator}`
      : 'NOT_RUN'
    const evidence = Array.isArray(gate.rawEvidencePaths) && gate.rawEvidencePaths.length > 0
      ? gate.rawEvidencePaths.map(value => `\`${redact(value)}\``).join('<br>')
      : 'NOT_RUN'
    const targetMet = gate.id === 'PF-03' && gate.status === 'N/A'
      ? 'N/A'
      : gate.targetMet === true ? 'YES' : gate.targetMet === false ? 'NO' : 'NOT_RUN'
    return `| ${redact(gate.id)} | ${redact(gate.name)} | ${redact(gate.status)} | ${redact(gate.target)} | ${redact(gate.actual)} | ${targetMet} | ${ratio} | ${evidence} |`
  }).join('\n')
  const defects = isRecord(manifest.defects) ? manifest.defects : {}
  const data = isRecord(manifest.dataEvidence) ? manifest.dataEvidence : {}
  const release = isRecord(manifest.release) ? manifest.release : {}
  const validation = evaluation?.errors?.length
    ? `\n> 校验未通过：${evaluation.errors.length} 项。详细原因仅在本地校验输出中查看。\n`
    : ''
  const defectCountsReady = ['S0', 'S1', 'S2', 'S3']
    .every(severity => isNonNegativeInteger(defects[severity]))
  const unresolvedCount = defectCountsReady && Array.isArray(defects.unresolved)
    ? defects.unresolved.length
    : 'NOT_RUN'
  const unresolvedRows = !defectCountsReady || !Array.isArray(defects.unresolved)
    ? '| NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN |'
    : defects.unresolved.length === 0
      ? '| 无 | - | - | - | - | - |'
      : defects.unresolved.map(defect => (
          isRecord(defect)
            ? `| ${redact(defect.id)} | ${redact(defect.severity)} | ${redact(defect.impact)} | ${redact(defect.mitigation)} | ${redact(defect.owner)} | ${redact(defect.dueAt)} |`
            : '| INVALID | INVALID | INVALID | INVALID | INVALID | INVALID |'
        )).join('\n')

  return `# 发布候选证据摘要 · ${redact(manifest.candidateSha)}

> 结论：**${verifiedStatus}**。本文件只保存脱敏摘要；原始日志位于 gitignored 的 \`.artifacts/release/\`，不得粘贴到提交文档。Playwright 模拟设备结果不得写成 Chrome/Android/iOS 真机通过。
${validation}
## 候选信息

| 字段 | 值 |
|---|---|
| 提交号 | \`${redact(manifest.candidateSha)}\` |
| 构建号 | ${redact(manifest.buildId)} |
| 环境 | ${redact(manifest.environment)} |
| 时间 | ${redact(manifest.createdAt)} |
| 负责人 | ${redact(manifest.owner)} |

## 门禁结果

| ID | 门禁 | 状态 | 目标 | 实测 | 达标 | 分子/分母 | 原始证据路径 |
|---|---|---|---|---|---|---|---|
${rows || '| NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN |'}

## 缺陷

| S0 | S1 | S2 | S3 | 未关闭项 |
|---:|---:|---:|---:|---:|
| ${redact(defects.S0 ?? 'NOT_RUN')} | ${redact(defects.S1 ?? 'NOT_RUN')} | ${redact(defects.S2 ?? 'NOT_RUN')} | ${redact(defects.S3 ?? 'NOT_RUN')} | ${unresolvedCount} |

### 未关闭项

| ID | 严重度 | 影响 | 缓解措施 | 负责人 | 到期时间 |
|---|---|---|---|---|---|
${unresolvedRows}

## 数据与恢复

| 备份时间 | 恢复耗时（秒） | 恢复点 | 数据库/对象一致性 |
|---|---:|---|---|
| ${redact(data.backupAt ?? 'NOT_RUN')} | ${redact(data.recoveryDurationSeconds ?? 'NOT_RUN')} | ${redact(data.recoveryPoint ?? 'NOT_RUN')} | ${redact(data.consistencyStatus ?? 'NOT_RUN')} |

## 发布与回滚

- 健康检查：${redact(release.healthCheckStatus ?? 'NOT_RUN')}
- 上线步骤：
${listOrNotRun(release.deploymentSteps)}
- 回滚触发条件：
${listOrNotRun(release.rollbackTriggers)}
- 回滚步骤：
${listOrNotRun(release.rollbackSteps)}
`
}
