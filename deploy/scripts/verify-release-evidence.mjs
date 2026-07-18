import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  evaluateReleaseEvidence,
  readGitHead,
  renderReleaseEvidenceSummary,
} from './release-evidence-lib.mjs'

function option(args, name) {
  const index = args.indexOf(name)
  if (index < 0) return undefined
  const value = args[index + 1]
  if (!value || value.startsWith('--')) throw new Error(`${name} 需要一个值`)
  args.splice(index, 2)
  return value
}

const repositoryRoot = path.resolve(fileURLToPath(new URL('../..', import.meta.url)))
const args = process.argv.slice(2)
const currentSha = await readGitHead(repositoryRoot)
const artifactsRoot = path.resolve(repositoryRoot, option(args, '--artifacts-root') || '.artifacts')
const manifestPath = path.resolve(
  repositoryRoot,
  option(args, '--manifest') || path.join('.artifacts', 'release', currentSha, 'manifest.json'),
)
const summaryPath = path.resolve(
  repositoryRoot,
  option(args, '--summary') || path.join('docs', 'release-evidence', `${currentSha}.md`),
)
if (args.length > 0) throw new Error(`未知参数：${args.join(' ')}`)

const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
const evaluation = await evaluateReleaseEvidence(manifest, {
  expectedSha: currentSha,
  artifactsRoot,
})
await mkdir(path.dirname(summaryPath), { recursive: true })
await writeFile(summaryPath, renderReleaseEvidenceSummary(manifest, evaluation), 'utf8')
process.stdout.write(`${JSON.stringify({
  status: evaluation.status,
  candidateSha: manifest.candidateSha,
  errorCount: evaluation.errors.length,
  summaryPath,
})}\n`)
if (!evaluation.ok) process.exitCode = 1
