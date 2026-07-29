#!/usr/bin/env node

// 零依赖静态文件服务器 · 用于预览 docs/design 设计稿

import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import os from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_ROOT = path.resolve(__dirname, '..', '..', 'docs', 'design')

export function parseArguments(argv, defaultRoot = DEFAULT_ROOT) {
  const options = {
    root: defaultRoot,
    host: '127.0.0.1',
    port: 4173,
    open: true,
    help: false,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    const value = argv[index + 1]
    if (argument === '--dir' && value) {
      options.root = path.resolve(value)
      index += 1
    } else if (argument === '--host' && value?.trim()) {
      options.host = value.trim()
      index += 1
    } else if (argument === '--port' && value) {
      if (!/^[1-9][0-9]{0,4}$/u.test(value)) {
        throw new Error('Port must be an integer between 1 and 65535')
      }
      const port = Number(value)
      if (port > 65_535) {
        throw new Error('Port must be an integer between 1 and 65535')
      }
      options.port = port
      index += 1
    } else if (argument === '--no-open') {
      options.open = false
    } else if (argument === '--help' || argument === '-h') {
      options.help = true
    } else {
      throw new Error(`Unknown or incomplete argument: ${argument}`)
    }
  }
  return options
}

export function browserCommand(url, runtime) {
  const configuredBrowser = runtime.env.BROWSER?.trim()
  if (configuredBrowser) {
    return { command: configuredBrowser, args: [url] }
  }
  if (runtime.platform === 'darwin') {
    return { command: 'open', args: [url] }
  }
  if (runtime.platform === 'win32') {
    return {
      command: 'cmd.exe',
      args: ['/d', '/s', '/c', 'start', '', url],
    }
  }
  if (runtime.isWsl && runtime.commandExists('wslview')) {
    return { command: 'wslview', args: [url] }
  }
  if (runtime.isWsl) {
    return {
      command: 'cmd.exe',
      args: ['/d', '/s', '/c', 'start', '', url],
    }
  }
  return { command: 'xdg-open', args: [url] }
}

function commandExists(command) {
  const pathEntries = (process.env.PATH || '').split(path.delimiter).filter(Boolean)
  return pathEntries.some(entry => {
    try {
      fs.accessSync(path.join(entry, command), fs.constants.X_OK)
      return true
    } catch {
      return false
    }
  })
}

function runningInWsl() {
  return process.platform === 'linux'
    && (/microsoft/i.test(os.release()) || Boolean(process.env.WSL_DISTRO_NAME))
}

function openBrowser(url) {
  const selected = browserCommand(url, {
    platform: process.platform,
    env: process.env,
    isWsl: runningInWsl(),
    commandExists,
  })
  try {
    const child = spawn(selected.command, selected.args, {
      detached: true,
      stdio: 'ignore',
    })
    child.once('error', () => {
      console.warn(`[design-preview] 无法自动打开浏览器，请手动访问 ${url}`)
    })
    child.unref()
  } catch {
    console.warn(`[design-preview] 无法自动打开浏览器，请手动访问 ${url}`)
  }
}

function usage() {
  return `Usage: node deploy/scripts/preview-design.mjs [options]

Options:
  --dir <path>    Static design directory (default: docs/design)
  --host <host>   Listen host (default: 127.0.0.1)
  --port <port>   Listen port, 1-65535 (default: 4173)
  --no-open       Do not open the system browser
  --help, -h      Show this help
`
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
}

function isWithin(base, candidate) {
  return candidate === base || candidate.startsWith(`${base}${path.sep}`)
}

function safeJoin(base, target) {
  const relativeTarget = target.replace(/^[/\\]+/u, '')
  const candidate = path.resolve(base, relativeTarget)
  return isWithin(base, candidate) ? candidate : null
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

async function listDir(dir, urlPath, rootPath) {
  const entries = await fs.promises.readdir(dir, { withFileTypes: true })
  const rows = entries
    .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'))
    .map(entry => {
      const isDir = entry.isDirectory()
      const name = `${entry.name}${isDir ? '/' : ''}`
      const href = `${encodeURIComponent(entry.name)}${isDir ? '/' : ''}`
      return `<tr><td><a href="${href}">${escapeHtml(name)}</a></td><td>${isDir ? '目录' : ''}</td></tr>`
    })
    .join('')
  return `<!doctype html><meta charset="utf-8"><title>${escapeHtml(urlPath)}</title>
<style>body{font-family:-apple-system,'PingFang SC',sans-serif;max-width:720px;margin:40px auto;padding:0 20px;color:#2f2a25}
h1{font-size:18px}a{color:#8b5e3c;text-decoration:none}a:hover{text-decoration:underline}
table{width:100%;border-collapse:collapse}td{padding:8px 6px;border-bottom:1px solid #ebe2d7}
td:last-child{color:#b6aaa0;font-size:12px;width:80px}</style>
<h1>设计稿预览 · <code>${escapeHtml(urlPath)}</code></h1>
<p style="color:#8a8178;font-size:13px">目录: <code>${escapeHtml(rootPath)}</code></p>
<table><tbody>${rows || '<tr><td>空目录</td><td></td></tr>'}</tbody></table>`
}

function sendText(request, response, status, body, headers = {}) {
  const content = Buffer.from(body)
  response.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'content-length': content.byteLength,
    ...headers,
  })
  if (request.method === 'HEAD') response.end()
  else response.end(content)
}

function sendFile(request, response, filePath, stats) {
  const extension = path.extname(filePath).toLowerCase()
  response.writeHead(200, {
    'content-type': MIME[extension] || 'application/octet-stream',
    'content-length': stats.size,
  })
  if (request.method === 'HEAD') {
    response.end()
    return
  }
  const stream = fs.createReadStream(filePath)
  stream.once('error', () => response.destroy())
  stream.pipe(response)
}

async function handleRequest(request, response, rootPath, realRoot) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    sendText(request, response, 405, '405 Method Not Allowed', { allow: 'GET, HEAD' })
    return
  }

  let decoded
  try {
    decoded = decodeURIComponent((request.url || '/').split('?')[0])
  } catch {
    sendText(request, response, 400, '400 Bad Request')
    return
  }
  if (decoded.includes('\0')) {
    sendText(request, response, 400, '400 Bad Request')
    return
  }

  const candidate = safeJoin(realRoot, decoded)
  if (!candidate) {
    sendText(request, response, 403, '403 Forbidden')
    return
  }

  let filePath
  let stats
  try {
    filePath = await fs.promises.realpath(candidate)
    if (!isWithin(realRoot, filePath)) {
      sendText(request, response, 403, '403 Forbidden')
      return
    }
    stats = await fs.promises.stat(filePath)
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
      sendText(request, response, 404, '404 Not Found')
      return
    }
    throw error
  }

  if (stats.isDirectory()) {
    const indexCandidate = path.join(filePath, 'index.html')
    try {
      const indexPath = await fs.promises.realpath(indexCandidate)
      if (!isWithin(realRoot, indexPath)) {
        sendText(request, response, 403, '403 Forbidden')
        return
      }
      const indexStats = await fs.promises.stat(indexPath)
      if (indexStats.isFile()) {
        sendFile(request, response, indexPath, indexStats)
        return
      }
    } catch (error) {
      if (error?.code !== 'ENOENT' && error?.code !== 'ENOTDIR') throw error
    }
    const listing = await listDir(filePath, decoded, rootPath)
    const content = Buffer.from(listing)
    response.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'content-length': content.byteLength,
    })
    if (request.method === 'HEAD') response.end()
    else response.end(content)
    return
  }

  if (!stats.isFile()) {
    sendText(request, response, 404, '404 Not Found')
    return
  }
  sendFile(request, response, filePath, stats)
}

export function createPreviewServer(rootPath) {
  const resolvedRoot = path.resolve(rootPath)
  const realRoot = fs.realpathSync(resolvedRoot)
  return http.createServer((request, response) => {
    handleRequest(request, response, resolvedRoot, realRoot).catch(() => {
      if (!response.headersSent) {
        sendText(request, response, 500, '500 Internal Server Error')
      } else {
        response.destroy()
      }
    })
  })
}

function displayHost(host) {
  if (host === '0.0.0.0' || host === '::') return '127.0.0.1'
  return host.includes(':') ? `[${host}]` : host
}

function invalidDirectoryError(rootPath) {
  const error = new Error(`Design directory must be a regular directory: ${rootPath}`)
  error.code = 'INVALID_DESIGN_DIRECTORY'
  return error
}

export async function startPreview(options, dependencies = {}) {
  let rootStats
  try {
    rootStats = await fs.promises.lstat(options.root)
  } catch {
    throw invalidDirectoryError(options.root)
  }
  if (rootStats.isSymbolicLink() || !rootStats.isDirectory()) {
    throw invalidDirectoryError(options.root)
  }

  const server = (dependencies.createServer || createPreviewServer)(options.root)
  await new Promise((resolve, reject) => {
    const onError = error => {
      server.off('listening', onListening)
      reject(error)
    }
    const onListening = () => {
      server.off('error', onError)
      resolve()
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(options.port, options.host)
  })

  const address = server.address()
  const port = address && typeof address === 'object' ? address.port : options.port
  const url = `http://${displayHost(options.host)}:${port}/`
  console.log('[design-preview] 静态服务已启动')
  console.log(`  目录: ${options.root}`)
  console.log(`  地址: ${url}`)
  if (options.host !== '127.0.0.1' && options.host !== '::1') {
    console.warn(`  注意: 当前监听 ${options.host}，请确保访问边界受控`)
  }
  if (options.open) (dependencies.openBrowser || openBrowser)(url)
  return { server, url }
}

function closeOnSignals(server) {
  let closing = false
  const close = () => {
    if (closing) return
    closing = true
    server.close(() => {
      process.exitCode = 0
    })
  }
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
}

async function runCli() {
  let options
  try {
    options = parseArguments(process.argv.slice(2))
  } catch (error) {
    console.error(`[design-preview] ${error.message}`)
    console.error(usage())
    process.exitCode = 2
    return
  }
  if (options.help) {
    process.stdout.write(usage())
    return
  }

  try {
    const running = await startPreview(options)
    closeOnSignals(running.server)
  } catch (error) {
    console.error(`[design-preview] 启动失败: ${error.message}`)
    process.exitCode = error?.code === 'INVALID_DESIGN_DIRECTORY' ? 2 : 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runCli()
}
