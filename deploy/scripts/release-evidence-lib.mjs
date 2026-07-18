import { readFile, realpath, stat } from 'node:fs/promises'
import path from 'node:path'

export const RELEASE_EVIDENCE_GATES = [
  ['CQ-01', 'P0 场景验收'],
  ['CQ-04', '前端核心覆盖率'],
  ['CQ-05', '后端核心覆盖率'],
  ['CQ-06', '构建、迁移与编排'],
  ['API-02', '认证授权矩阵'],
  ['PF-01/02', '核心接口性能基线'],
  ['ST-04', '空库迁移'],
  ['ST-06', '数据库与对象联合恢复'],
  ['SEC-01/03', '敏感信息与依赖风险'],
  ['SEC-04/05', '私有媒体与上传安全'],
  ['UX-01', '桌面与移动核心流程'],
  ['UX-03', '关键流程无障碍抽查'],
  ['UX-04', '用户界面工程文案扫描'],
]

const RELEASE_STATUS = new Set(['NOT_RUN', 'PASS', 'FAIL'])
const FULL_SHA_PATTERN = /^[0-9a-f]{40}$/u

async function optionalText(file) {
  try {
    return await readFile(file, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

/** 读取普通仓库或 linked worktree 的完整 HEAD，避免证据脚本依赖子进程权限。 */
export async function readGitHead(repositoryRoot) {
  const dotGit = path.join(repositoryRoot, '.git')
  const dotGitInfo = await stat(dotGit)
  let gitDirectory = dotGit
  if (!dotGitInfo.isDirectory()) {
    const pointer = (await readFile(dotGit, 'utf8')).trim().match(/^gitdir:\s*(.+)$/u)
    if (!pointer) throw new Error('.git 文件不包含 gitdir 指针')
    gitDirectory = path.resolve(repositoryRoot, pointer[1])
  }

  const head = (await readFile(path.join(gitDirectory, 'HEAD'), 'utf8')).trim()
  if (FULL_SHA_PATTERN.test(head)) return head
  const reference = head.match(/^ref:\s*(refs\/.+)$/u)?.[1]
  if (!reference) throw new Error('HEAD 不是完整提交号或有效引用')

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
      .map(line => line.match(/^([0-9a-f]{40})\s+(.+)$/u))
      .find(candidate => candidate?.[2] === reference)
    if (match) return match[1]
  }
  throw new Error(`无法解析 HEAD 引用：${reference}`)
}

export function createReleaseEvidenceManifest({ candidateSha, environment, owner, createdAt }) {
  return {
    schemaVersion: 1,
    candidateSha,
    buildId: 'NOT_SET',
    environment,
    createdAt,
    owner,
    overallStatus: 'NOT_RUN',
    gates: RELEASE_EVIDENCE_GATES.map(([id, name]) => ({
      id,
      name,
      status: 'NOT_RUN',
      target: 'NOT_SET',
      actual: 'NOT_RUN',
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

async function validateEvidencePath(rawPath, artifactsRoot) {
  if (!configuredText(rawPath) || path.isAbsolute(rawPath)) return '必须是证据根目录内的相对路径'
  const root = path.resolve(artifactsRoot)
  const resolved = path.resolve(root, rawPath)
  const relative = path.relative(root, resolved)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    return '越出了证据根目录'
  }
  try {
    const [realRoot, realResolved] = await Promise.all([realpath(root), realpath(resolved)])
    const realRelative = path.relative(realRoot, realResolved)
    if (!realRelative || realRelative.startsWith('..') || path.isAbsolute(realRelative)) {
      return '实际文件越出了证据根目录'
    }
    const info = await stat(resolved)
    if (!info.isFile() || info.size <= 0) return '不是非空原始证据文件'
  } catch {
    return '原始证据文件不存在'
  }
  return null
}

export async function evaluateReleaseEvidence(manifest, { expectedSha, artifactsRoot }) {
  const errors = []
  if (!isRecord(manifest)) return { ok: false, status: 'FAIL', errors: ['证据清单不是对象'] }
  if (manifest.schemaVersion !== 1) errors.push('schemaVersion 必须为 1')
  if (!/^[0-9a-f]{40}$/u.test(manifest.candidateSha ?? '')) errors.push('candidateSha 必须是完整提交号')
  if (manifest.candidateSha !== expectedSha) errors.push('candidateSha 与当前候选提交不一致')
  if (!configuredText(manifest.environment)) errors.push('environment 未填写')
  if (!configuredText(manifest.owner)) errors.push('owner 未填写')
  if (!configuredText(manifest.buildId)) errors.push('buildId 未填写')
  if (!validDate(manifest.createdAt)) errors.push('createdAt 不是有效时间')
  if (manifest.overallStatus !== 'PASS') errors.push('overallStatus 尚未标记 PASS')

  const gates = Array.isArray(manifest.gates) ? manifest.gates : []
  const expectedGateIds = RELEASE_EVIDENCE_GATES.map(([id]) => id)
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
    if (!RELEASE_STATUS.has(gate.status) || gate.status !== 'PASS') errors.push(`${label}: status 不是 PASS`)
    if (!configuredText(gate.target)) errors.push(`${label}: target 未填写`)
    if (!configuredText(gate.actual)) errors.push(`${label}: actual 未填写`)
    if (!isNonNegativeInteger(gate.numerator)) errors.push(`${label}: numerator 必须是非负整数`)
    if (!Number.isInteger(gate.denominator) || gate.denominator <= 0) {
      errors.push(`${label}: denominator 必须是正整数`)
    } else if (isNonNegativeInteger(gate.numerator) && gate.numerator > gate.denominator) {
      errors.push(`${label}: numerator 不得大于 denominator`)
    }
    if (!configuredText(gate.command)) errors.push(`${label}: command 未填写`)
    if (gate.exitCode !== 0) errors.push(`${label}: exitCode 必须为 0`)
    const evidencePaths = Array.isArray(gate.rawEvidencePaths) ? gate.rawEvidencePaths : []
    if (evidencePaths.length === 0) errors.push(`${label}: rawEvidencePaths 为空`)
    for (const rawPath of evidencePaths) {
      const pathError = await validateEvidencePath(rawPath, artifactsRoot)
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
    const ratio = Number.isInteger(gate.numerator) && Number.isInteger(gate.denominator)
      ? `${gate.numerator}/${gate.denominator}`
      : 'NOT_RUN'
    const evidence = Array.isArray(gate.rawEvidencePaths) && gate.rawEvidencePaths.length > 0
      ? gate.rawEvidencePaths.map(value => `\`${redact(value)}\``).join('<br>')
      : 'NOT_RUN'
    return `| ${redact(gate.id)} | ${redact(gate.name)} | ${redact(gate.status)} | ${redact(gate.target)} | ${redact(gate.actual)} | ${ratio} | ${evidence} |`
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

| ID | 门禁 | 状态 | 目标 | 实测 | 分子/分母 | 原始证据路径 |
|---|---|---|---|---|---|---|
${rows || '| NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN | NOT_RUN |'}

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
