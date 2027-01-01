import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT_DIR = path.resolve(__dirname, '../..')

describe('DSH 0.4.1-alpha.2 host baseline', () => {
  it('keeps the package on the alpha.1 development line without a DSH version gate', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8')) as {
      engines?: { dsh?: string }
      devDependencies: Record<string, string>
      peerDependencies: Record<string, string>
    }
    expect(pkg.engines?.dsh).toBeUndefined()
    expect(pkg.devDependencies['@deepseek-ai/dsh-llm']).toBe('0.4.1-alpha.2')
    expect(pkg.devDependencies['@deepseek-ai/cordis']).toBe('4.3.1-alpha.3')
    expect(pkg.devDependencies['@deepseek-ai/cordis-plugin-loader']).toBe('1.3.1-alpha.3')
    expect(pkg.devDependencies['@deepseek-ai/schemastery']).toBe('3.21.1-alpha.3')
    expect(pkg.peerDependencies['@deepseek-ai/dsh-llm']).toBe('*')
  })

  it('keeps the main loader row on the exact package name for web client discovery', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8')) as { name: string }
    const patch = fs.readFileSync(path.join(ROOT_DIR, 'cordis.patch.yml'), 'utf8')
    expect(patch).toMatch(new RegExp(`id: dsh-multi-provider[\\s\\S]*name: '${pkg.name.replaceAll('/', '\\/')}'`))
  })
})
