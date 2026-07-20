#!/usr/bin/env node

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import {
  assertSyntheticCandidate,
  runSyntheticProbe,
  writeSyntheticProbeReport,
} from './synthetic-probe-lib.mjs'

const HELP = `Usage:
  node deploy/scripts/run-synthetic-probe.mjs \\
    --base-url <frontend-origin> \\
    [--health-url <backend-actuator-url>] \\
    --candidate-sha <full-git-object-id> \\
    --output .artifacts/synthetic-probe/<run-id>/report.json \\
    [--environment <name>] [--timeout-ms <milliseconds>]

Credentials are read only from SYNTHETIC_EMAIL and SYNTHETIC_PASSWORD.
The default health URL is <base-url>/actuator/health; use --health-url when the
H5 proxy and the backend Actuator endpoint use different origins.
`
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))

export async function main({
  argv = process.argv.slice(2),
  env = process.env,
  stdout = process.stdout,
  probeRunner = runSyntheticProbe,
  reportWriter = writeSyntheticProbeReport,
  gitCommandRunner,
} = {}) {
  const { values } = parseArgs({
    args: argv,
    allowPositionals: false,
    strict: true,
    options: {
      help: { type: 'boolean', short: 'h', default: false },
      'base-url': { type: 'string' },
      'health-url': { type: 'string' },
      'candidate-sha': { type: 'string' },
      output: { type: 'string' },
      environment: { type: 'string', default: 'acceptance' },
      'timeout-ms': { type: 'string', default: '10000' },
    },
  })
  if (values.help) {
    stdout.write(HELP)
    return 0
  }
  if (Number.parseInt(process.versions.node.split('.')[0], 10) < 20) {
    throw new Error('Node.js 20 or newer is required')
  }
  for (const required of ['base-url', 'candidate-sha', 'output']) {
    if (typeof values[required] !== 'string' || values[required].length === 0) {
      throw new Error(`--${required} is required`)
    }
  }
  if (!/^\d{1,6}$/u.test(values['timeout-ms'])) throw new Error('--timeout-ms must be a positive integer')

  const repositoryRoot = path.resolve(scriptDirectory, '..', '..')
  await assertSyntheticCandidate({
    repositoryRoot,
    candidateSha: values['candidate-sha'],
    commandRunner: gitCommandRunner,
  })
  const report = await probeRunner({
    baseUrl: values['base-url'],
    healthUrl: values['health-url'],
    candidateSha: values['candidate-sha'],
    environment: values.environment,
    email: env.SYNTHETIC_EMAIL,
    password: env.SYNTHETIC_PASSWORD,
    timeoutMs: Number(values['timeout-ms']),
  })
  await assertSyntheticCandidate({
    repositoryRoot,
    candidateSha: values['candidate-sha'],
    commandRunner: gitCommandRunner,
  })
  await reportWriter({
    repositoryRoot,
    candidateSha: values['candidate-sha'],
    outputFile: path.resolve(repositoryRoot, values.output),
    report,
  })
  stdout.write(`Synthetic probe ${report.status}: ${report.succeeded}/${report.planned} checks.\n`)
  return report.status === 'PASS' ? 0 : 1
}

const isDirectExecution = process.argv[1]
  && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])

if (isDirectExecution) {
  try {
    process.exitCode = await main()
  } catch {
    process.stderr.write('Synthetic probe did not produce a report safely.\n')
    process.exitCode = 1
  }
}
