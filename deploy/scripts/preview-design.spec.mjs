import assert from 'node:assert/strict'
import test from 'node:test'

import {
  browserCommand,
  parseArguments,
} from './preview-design.mjs'

test('uses safe local defaults and parses explicit options', () => {
  assert.deepEqual(parseArguments([], '/repo/docs/design'), {
    root: '/repo/docs/design',
    host: '127.0.0.1',
    port: 8080,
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
