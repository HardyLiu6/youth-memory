import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import http from 'node:http'
import {
  mkdir,
  mkdtemp,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'

import {
  browserCommand,
  createPreviewServer,
  parseArguments,
  startPreview,
} from './preview-design.mjs'

const execFileAsync = promisify(execFile)
const scriptPath = new URL('./preview-design.mjs', import.meta.url)

async function createFixture(context) {
  const parent = await mkdtemp(join(tmpdir(), 'youth-memory-design-preview-'))
  const root = join(parent, 'designs')
  await mkdir(root)
  await writeFile(join(root, 'index.html'), '<h1>design gallery</h1>')
  await writeFile(join(root, 'styles.css'), 'body { color: brown; }')
  await writeFile(join(parent, 'outside.html'), 'must not be served')
  await mkdir(join(root, 'without-index'))
  await writeFile(join(root, 'without-index', '<unsafe>.html'), 'safe listing')
  context.after(() => rm(parent, { recursive: true, force: true }))
  return { root }
}

async function listenFixture(root, context) {
  const server = createPreviewServer(root)
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  assert(address && typeof address === 'object')
  context.after(() => new Promise(resolve => server.close(resolve)))
  return {
    port: address.port,
    url: `http://127.0.0.1:${address.port}`,
  }
}

function rawRequest(port, requestPath, method = 'GET') {
  return new Promise((resolve, reject) => {
    const request = http.request({
      host: '127.0.0.1',
      port,
      path: requestPath,
      method,
    }, response => {
      response.resume()
      response.once('end', () => resolve(response))
    })
    request.once('error', reject)
    request.end()
  })
}

test('uses safe local defaults and parses explicit options', () => {
  assert.deepEqual(parseArguments([], '/repo/docs/design'), {
    root: '/repo/docs/design',
    host: '127.0.0.1',
    port: 4173,
    open: true,
    help: false,
  })
  assert.deepEqual(
    parseArguments(
      ['--dir', '/tmp/designs', '--host', '0.0.0.0', '--port', '4173', '--no-open'],
      '/repo/docs/design',
    ),
    {
      root: '/tmp/designs',
      host: '0.0.0.0',
      port: 4173,
      open: false,
      help: false,
    },
  )
  assert.equal(parseArguments(['--help'], '/repo/docs/design').help, true)
  assert.equal(parseArguments(['-h'], '/repo/docs/design').help, true)
})

test('rejects unknown, incomplete, positional, and invalid port arguments', () => {
  for (const args of [
    ['legacy-path'],
    ['--dir'],
    ['--host'],
    ['--port'],
    ['--port', '0'],
    ['--port', '65536'],
    ['--port', '8.5'],
    ['--unknown'],
  ]) {
    assert.throws(
      () => parseArguments(args, '/repo/docs/design'),
      /argument|port/i,
      `expected ${JSON.stringify(args)} to be rejected`,
    )
  }
})

test('selects explicit, macOS, Windows, WSL, and Linux browser commands', () => {
  const url = 'https://example.test'
  assert.deepEqual(browserCommand(url, {
    platform: 'darwin',
    env: {},
    isWsl: false,
    commandExists: () => false,
  }), { command: 'open', args: [url] })
  assert.deepEqual(browserCommand(url, {
    platform: 'linux',
    env: { BROWSER: 'firefox' },
    isWsl: false,
    commandExists: () => false,
  }), { command: 'firefox', args: [url] })
  assert.deepEqual(browserCommand(url, {
    platform: 'win32',
    env: {},
    isWsl: false,
    commandExists: () => false,
  }), {
    command: 'cmd.exe',
    args: ['/d', '/s', '/c', 'start', '', url],
  })
  assert.deepEqual(browserCommand(url, {
    platform: 'linux',
    env: {},
    isWsl: true,
    commandExists: command => command === 'wslview',
  }), { command: 'wslview', args: [url] })
  assert.deepEqual(browserCommand(url, {
    platform: 'linux',
    env: {},
    isWsl: false,
    commandExists: () => false,
  }), { command: 'xdg-open', args: [url] })
})

test('serves the design index and static files with GET and HEAD', async context => {
  const fixture = await createFixture(context)
  const running = await listenFixture(fixture.root, context)

  const getResponse = await fetch(`${running.url}/`)
  assert.equal(getResponse.status, 200)
  assert.match(getResponse.headers.get('content-type'), /^text\/html/u)
  assert.match(await getResponse.text(), /design gallery/u)

  const cssResponse = await fetch(`${running.url}/styles.css`)
  assert.equal(cssResponse.status, 200)
  assert.match(cssResponse.headers.get('content-type'), /^text\/css/u)

  const headResponse = await fetch(`${running.url}/index.html`, { method: 'HEAD' })
  assert.equal(headResponse.status, 200)
  assert.match(headResponse.headers.get('content-type'), /^text\/html/u)
  assert.equal(await headResponse.text(), '')
})

test('returns explicit errors for missing resources and unsafe requests', async context => {
  const fixture = await createFixture(context)
  const running = await listenFixture(fixture.root, context)

  assert.equal((await fetch(`${running.url}/missing.html`)).status, 404)
  assert.equal((await fetch(`${running.url}/`, { method: 'POST' })).status, 405)
  assert.equal((await rawRequest(running.port, '/%E0%A4%A')).statusCode, 400)
  assert.equal((await rawRequest(running.port, '/..%2Foutside.html')).statusCode, 403)
})

test('escapes names rendered in directory listings', async context => {
  const fixture = await createFixture(context)
  const running = await listenFixture(fixture.root, context)

  const response = await fetch(`${running.url}/without-index/`)
  assert.equal(response.status, 200)
  const body = await response.text()
  assert.match(body, /&lt;unsafe&gt;\.html/u)
  assert.doesNotMatch(body, /<unsafe>/u)
  assert.match(body, /%3Cunsafe%3E\.html/u)
})

test('opens the resolved preview URL after the foreground server starts', async context => {
  const fixture = await createFixture(context)
  const openedUrls = []
  const running = await startPreview({
    root: fixture.root,
    host: '127.0.0.1',
    port: 0,
    open: true,
    help: false,
  }, {
    openBrowser: url => openedUrls.push(url),
  })
  context.after(() => new Promise(resolve => running.server.close(resolve)))

  assert.match(running.url, /^http:\/\/127\.0\.0\.1:[1-9][0-9]*\/$/u)
  assert.deepEqual(openedUrls, [running.url])
  assert.equal((await fetch(running.url)).status, 200)
})

test('prints CLI help without starting a server', async () => {
  const result = await execFileAsync(process.execPath, [
    scriptPath.pathname,
    '--help',
  ])

  assert.match(result.stdout, /--dir/u)
  assert.match(result.stdout, /--host/u)
  assert.match(result.stdout, /--port/u)
  assert.match(result.stdout, /--no-open/u)
  assert.equal(result.stderr, '')
})

test('rejects invalid CLI input with exit code 2', async () => {
  await assert.rejects(
    execFileAsync(process.execPath, [
      scriptPath.pathname,
      '--port',
      '0',
    ]),
    error => error.code === 2 && /port/i.test(error.stderr),
  )
})
