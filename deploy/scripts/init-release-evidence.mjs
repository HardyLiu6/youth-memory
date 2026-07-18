import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createReleaseEvidenceManifest,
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
const force = args.includes('--force')
if (force) args.splice(args.indexOf('--force'), 1)
const currentSha = await readGitHead(repositoryRoot)
const candidateSha = option(args, '--sha') || currentSha
const environment = option(args, '--environment') || process.env.RELEASE_ENVIRONMENT || 'NOT_SET'
const owner = option(args, '--owner') || process.env.RELEASE_OWNER || 'NOT_SET'
const artifactsRoot = path.resolve(repositoryRoot, option(args, '--artifacts-root') || '.artifacts')
const summaryRoot = path.resolve(repositoryRoot, option(args, '--summary-root') || 'docs/release-evidence')
if (args.length > 0) throw new Error(`未知参数：${args.join(' ')}`)
if (candidateSha !== currentSha) throw new Error('初始化提交号必须与当前 HEAD 完全一致')

const manifest = createReleaseEvidenceManifest({
  candidateSha,
  environment,
  owner,
  createdAt: new Date().toISOString(),
})
const releaseDirectory = path.join(artifactsRoot, 'release', candidateSha)
const manifestPath = path.join(releaseDirectory, 'manifest.json')
const summaryPath = path.join(summaryRoot, `${candidateSha}.md`)
await mkdir(releaseDirectory, { recursive: true })
await mkdir(summaryRoot, { recursive: true })
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { encoding: 'utf8', flag: force ? 'w' : 'wx' })
await writeFile(summaryPath, renderReleaseEvidenceSummary(manifest), { encoding: 'utf8', flag: force ? 'w' : 'wx' })
process.stdout.write(`${JSON.stringify({ status: 'NOT_RUN', manifestPath, summaryPath })}\n`)
