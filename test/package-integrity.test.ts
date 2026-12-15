import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT_DIR = path.resolve(__dirname, '..')

function getFilesRecursively(dir: string, extensions: string[]): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  const result: string[] = []
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'lib') {
        continue
      }
      result.push(...getFilesRecursively(fullPath, extensions))
    } else if (entry.isFile() && extensions.some((ext) => entry.name.endsWith(ext))) {
      result.push(fullPath)
    }
  }
  return result
}

describe('Package Integrity & BOM Checks', () => {
  it('ensures package.json has no UTF-8 BOM and is valid JSON', () => {
    const pkgPath = path.join(ROOT_DIR, 'package.json')
    const rawBuffer = fs.readFileSync(pkgPath)

    // Check BOM bytes (0xEF, 0xBB, 0xBF)
    const hasBom = rawBuffer.length >= 3 && rawBuffer[0] === 0xef && rawBuffer[1] === 0xbb && rawBuffer[2] === 0xbf
    expect(hasBom, 'package.json must not contain UTF-8 BOM').toBe(false)

    // Check JSON.parse directly on raw string
    const rawText = rawBuffer.toString('utf8')
    expect(rawText.charCodeAt(0), 'package.json first char must not be 0xFEFF').not.toBe(0xfeff)
    expect(() => JSON.parse(rawText), 'package.json must parse successfully without BOM stripping').not.toThrow()
  })

  it('ensures all source, config, and documentation files contain no UTF-8 BOM', () => {
    const files = [
      path.join(ROOT_DIR, 'package.json'),
      path.join(ROOT_DIR, 'cordis.patch.yml'),
      path.join(ROOT_DIR, 'CHANGELOG.md'),
      path.join(ROOT_DIR, 'README.md'),
      path.join(ROOT_DIR, 'tsconfig.json'),
      path.join(ROOT_DIR, 'tsconfig.host.json'),
      path.join(ROOT_DIR, 'tsconfig.client.json'),
      path.join(ROOT_DIR, 'tsdown.config.ts'),
      path.join(ROOT_DIR, 'vitest.config.ts'),
      ...getFilesRecursively(path.join(ROOT_DIR, 'src'), ['.ts', '.tsx', '.json', '.css']),
      ...getFilesRecursively(path.join(ROOT_DIR, 'test'), ['.ts', '.tsx']),
    ]

    const filesWithBom: string[] = []
    for (const file of files) {
      if (fs.existsSync(file)) {
        const buf = fs.readFileSync(file)
        if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
          filesWithBom.push(path.relative(ROOT_DIR, file))
        }
      }
    }

    expect(filesWithBom, 'No project files should contain UTF-8 BOM').toEqual([])
  })

  it('covers every @deepseek-ai devDependency with its peerDependency', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'))
    const peerDeps = pkg.peerDependencies || {}
    const devDeps = pkg.devDependencies || {}
    expect(pkg.engines?.dsh, 'package.json must not gate DSH versions').toBeUndefined()

    const rangesOf = (spec: string): string[] => spec.split('||').map((part) => part.trim())
    const dshPeerKeys = Object.keys(peerDeps).filter((k) => k.startsWith('@deepseek-ai/'))
    for (const key of dshPeerKeys) {
      if (!devDeps[key]) continue
      // DSH peers use '*' so any harness release loads without a version
      // whitelist. Non-DSH peer ranges still declare the tested generation.
      const peerRanges = new Set(rangesOf(peerDeps[key]))
      for (const devRange of rangesOf(devDeps[key])) {
        const covered = peerRanges.has('*')
          || peerRanges.has(devRange)
          || (/^\d+\.\d+\.\d+$/.test(devRange) && peerRanges.has(`^${devRange}`))
        expect(
          covered,
          `devDependency ${key} range ${devRange} must be covered by peerDependency ${key}`,
        ).toBe(true)
        if (key.startsWith('@deepseek-ai/dsh')) {
          expect(peerRanges.has('*'), `DSH requirement ${key} must not restrict versions`).toBe(true)
        }
      }
    }
  })

  it('never installs a kernel package into the profile beside the running harness', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'))
    const dependents = pkg.dependencies || {}

    // Issue #104: shipping a kernel package as a real dependency made npm copy it
    // into the profile, where the pinned copy shadowed the desktop kernel's own
    // version and broke the `standard` preset on every drift. No @deepseek-ai
    // package may appear in `dependencies` — the kernel supplies them all.
    const kernelDeps = Object.keys(dependents).filter((key) => key.startsWith('@deepseek-ai/'))
    expect(kernelDeps, 'kernel packages must be peers, never dependencies').toEqual([])
  })

  it('declares a Node engines floor at least as new as the transport it bundles', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'))
    const node = pkg.engines?.node

    // Without an engines floor npm installs this plugin happily on an old LTS and
    // the failure only surfaces at runtime, as a syntax/runtime error inside the
    // bundled transport rather than as an install-time refusal.
    expect(node, 'package.json must declare engines.node').toBeTruthy()

    const floor = String(node).match(/^>=\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?$/)
    expect(floor, `engines.node must be a plain ">=X.Y.Z" floor, got ${String(node)}`).toBeTruthy()

    const declared = [Number(floor![1]), Number(floor![2] ?? 0), Number(floor![3] ?? 0)]
    // undici ^8 is bundled into lib/index.js and declares node >=22.19.0. A weaker
    // floor would advertise support for a runtime the bundled transport cannot use,
    // which is exactly what this guard exists to stop (>=18.0.0 was proposed once).
    const required = [22, 19, 0]
    const comparison = declared[0] - required[0] || declared[1] - required[1] || declared[2] - required[2]
    expect(
      comparison >= 0,
      `engines.node ${String(node)} is weaker than the bundled undici floor >=22.19.0`,
    ).toBe(true)
  })


  it('宿主入口保留外部模块导入，不内联宿主实现', () => {
    const content = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'index.js'), 'utf8')
    const hostImports = content.matchAll(/^import\s+[^;"']+\s+from\s+["'](@deepseek-ai\/[^"']+)["']/gm)
    const hostImportList = Array.from(hostImports, (match) => match[1])
    expect(hostImportList).toEqual(expect.arrayContaining([
      '@deepseek-ai/dsh-llm',
      '@deepseek-ai/dsh-settings',
      '@deepseek-ai/dsh-timeout',
      '@deepseek-ai/dsh-tools',
      '@deepseek-ai/dsh-web',
      '@deepseek-ai/schemastery',
    ]))
    expect(content.match(/node_modules[/\\]@deepseek-ai[/\\][^/\\\s]+/g)).toBeNull()
  })

  it('ensures built lib/index.js does not statically import CallId from @deepseek-ai/dsh-llm', () => {
    const content = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'index.js'), 'utf8')
    expect(content).not.toMatch(/import\s*\{[^}]*\bCallId\b[^}]*\}\s*from\s*["']@deepseek-ai\/dsh-llm["']/)
  })
})
