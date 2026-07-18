import { access, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const FULL_SHA_PATTERN = /^[0-9a-f]{40}$/u
const PROJECT_PATTERN = /^[a-z0-9-]+$/u

export async function inspectBrowserBinary(executablePath) {
  try {
    await access(executablePath)
    return { status: 'READY', reason: null, executablePath }
  } catch (error) {
    return {
      status: 'NOT_RUN',
      reason: 'BROWSER_BINARY_MISSING',
      executablePath,
      errorCode: typeof error?.code === 'string' ? error.code : 'UNKNOWN',
    }
  }
}

export function browserSmokeEvidencePath(repositoryRoot, candidateSha, project) {
  if (!FULL_SHA_PATTERN.test(candidateSha)) throw new Error('候选提交号必须是完整 SHA')
  if (!PROJECT_PATTERN.test(project)) throw new Error('浏览器项目名无效')
  return path.join(
    repositoryRoot,
    '.artifacts',
    'release',
    candidateSha,
    'browser',
    `${project}.json`,
  )
}

export async function writeBrowserSmokeState(file, state) {
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
}
