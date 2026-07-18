import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { fileURLToPath } from 'node:url'

function normalizedPath(file) {
  if (file instanceof URL) return fileURLToPath(file).replaceAll('\\', '/')
  if (typeof file === 'string' || Buffer.isBuffer(file)) return String(file).replaceAll('\\', '/')
  return ''
}

function isProtectedErrorContext(file) {
  const path = normalizedPath(file)
  return (
    path.includes('/.playwright/e2e-results/')
    || path.includes('/.playwright/release-results/')
  ) && path.endsWith('/error-context.md')
}

if (process.env.YOUTH_MEMORY_E2E_ARTIFACT_GUARD === '1') {
  const writeFile = fs.promises.writeFile.bind(fs.promises)
  fs.promises.writeFile = async (file, ...args) => {
    if (isProtectedErrorContext(file)) return
    return writeFile(file, ...args)
  }
  syncBuiltinESMExports()
}
