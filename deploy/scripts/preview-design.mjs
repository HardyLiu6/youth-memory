// 零依赖静态文件服务器 · 用于在 CNB 云原生开发环境预览 docs/design 设计稿
// 监听 0.0.0.0:8080（cloud dev env 必须绑 0.0.0.0 才能被端口转发访问）
// 用法: node deploy/scripts/preview-design.mjs [dir] [port]

import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'docs', 'design'))
const port = Number(process.argv[3] || 8080)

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

server.listen(port, '0.0.0.0', () => {
  console.log(`[design-preview] 静态服务已启动`)
  console.log(`  目录: ${root}`)
  console.log(`  本地: http://localhost:${port}/`)
  console.log(`  设计稿对比页: http://localhost:${port}/${encodeURIComponent('同学录-界面对比.html')}`)
  console.log(`  绑定 0.0.0.0 —— CNB 端口预览可访问`)
})
