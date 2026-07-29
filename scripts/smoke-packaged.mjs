import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const executable = resolve('release', 'win-unpacked', 'ObjectBuilder Studio.exe')
if (!existsSync(executable)) throw new Error(`Packaged executable not found: ${executable}`)
const result = spawnSync(executable, ['--smoke-test'], { encoding: 'utf8', timeout: 30_000 })
if (result.error) throw result.error
if (result.status !== 0) throw new Error(`Packaged application exited with ${result.status}.\n${result.stderr}`)
console.log(`Packaged smoke test passed: ${executable}`)
