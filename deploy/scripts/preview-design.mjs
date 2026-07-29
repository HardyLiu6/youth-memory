// 零依赖静态文件服务器 · 用于预览 docs/design 设计稿

import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import os from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_ROOT = path.resolve(__dirname, '..', '..', 'docs', 'design')
let root = DEFAULT_ROOT

export function parseArguments(argv, defaultRoot = DEFAULT_ROOT) {
  const options = {
    root: defaultRoot,
    host: '127.0.0.1',
    port: 8080,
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
  --port <port>   Listen port, 1-65535 (default: 8080)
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

function safeJoin(base, target) {
  const p = path.normalize(path.join(base, target))
  if (!p.startsWith(base + path.sep) && p !== base) return null
  return p
}

function listDir(dir, urlPath) {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  const rows = entries
    .map((e) => {
      const isDir = e.isDirectory()
      const name = e.name + (isDir ? '/' : '')
      const href = encodeURIComponent(e.name) + (isDir ? '/' : '')
      return `<tr><td><a href="${href}">${name}</a></td><td>${isDir ? '目录' : ''}</td></tr>`
    })
    .join('')
  return `<!doctype html><meta charset="utf-8"><title>${urlPath}</title>
<style>body{font-family:-apple-system,'PingFang SC',sans-serif;max-width:720px;margin:40px auto;padding:0 20px;color:#2f2a25}
h1{font-size:18px}a{color:#8b5e3c;text-decoration:none}a:hover{text-decoration:underline}
table{width:100%;border-collapse:collapse}td{padding:8px 6px;border-bottom:1px solid #ebe2d7}
td:last-child{color:#b6aaa0;font-size:12px;width:80px}</style>
<h1>设计稿预览 · <code>${urlPath}</code></h1>
<p style="color:#8a8178;font-size:13px">目录: <code>${root}</code></p>
<table><tbody>${rows || '<tr><td>空目录</td><td></td></tr>'}</tbody></table>`
}

const server = http.createServer((req, res) => {
  const decoded = decodeURIComponent(req.url.split('?')[0])
  const filePath = safeJoin(root, decoded)
  if (!filePath) {
    res.writeHead(403); res.end('403 Forbidden'); return
  }
  fs.stat(filePath, (err, stat) => {
    if (err || !stat) {
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' })
      res.end(`<h1>404</h1><p>${decoded} 不存在</p>`); return
    }
    if (stat.isDirectory()) {
      const idx = path.join(filePath, 'index.html')
      if (fs.existsSync(idx)) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        fs.createReadStream(idx).pipe(res); return
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(listDir(filePath, decoded)); return
    }
    const ext = path.extname(filePath).toLowerCase()
    res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream' })
    fs.createReadStream(filePath).pipe(res)
  })
})

function displayHost(host) {
  if (host === '0.0.0.0' || host === '::') return '127.0.0.1'
  return host.includes(':') ? `[${host}]` : host
}

function runCli() {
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
  root = options.root
  server.once('error', error => {
    console.error(`[design-preview] 启动失败: ${error.message}`)
    process.exitCode = 1
  })
  server.listen(options.port, options.host, () => {
    const url = `http://${displayHost(options.host)}:${options.port}/`
    console.log('[design-preview] 静态服务已启动')
    console.log(`  目录: ${root}`)
    console.log(`  地址: ${url}`)
    if (options.host !== '127.0.0.1' && options.host !== '::1') {
      console.warn(`  注意: 当前监听 ${options.host}，请确保访问边界受控`)
    }
    if (options.open) openBrowser(url)
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli()
}
