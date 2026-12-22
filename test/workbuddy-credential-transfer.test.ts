import { describe, expect, it } from 'vitest'
import {
  createWorkBuddyCredentialTransferFile,
  readWorkBuddyCredentialTransferFile,
  summarizeCredential,
} from '../src/host/workbuddy/credential-transfer.ts'
import type { WorkBuddyCredentials } from '../src/host/workbuddy/token-store.ts'

const PASSPHRASE = 'correct horse battery staple'

function managedCredential(overrides: Partial<WorkBuddyCredentials> = {}): WorkBuddyCredentials {
  return {
    accessToken: 'access-token-1',
    refreshToken: 'refresh-token-1',
    expiresAt: Date.now() + 3_600_000,
    region: 'cn',
    domain: 'copilot.tencent.com',
    backend: 'https://copilot.tencent.com',
    uid: 'uid-1',
    nickname: 'tester',
    uin: '100000000001',
    accountType: 'personal',
    enterpriseId: 'enterprise-1',
    sourceFile: '',
    sourceMtimeMs: 0,
    source: 'managed',
    ...overrides,
  }
}

describe('WorkBuddy credential transfer', () => {
  it('round-trips plugin-managed credentials through a password-encrypted envelope', async () => {
    const domestic = managedCredential()
    const international = managedCredential({
      accessToken: 'access-token-2',
      refreshToken: 'refresh-token-2',
      domain: 'www.workbuddy.ai',
      region: 'intl',
      backend: 'https://www.workbuddy.ai',
      uid: 'uid-2',
      nickname: undefined,
      enterpriseId: undefined,
    })

    const content = await createWorkBuddyCredentialTransferFile([domestic, international], PASSPHRASE, 123456)
    const envelope = JSON.parse(content) as Record<string, any>
    expect(envelope.format).toBe('dsh-workbuddy-credential-transfer')
    expect(envelope.version).toBe(1)
    expect(envelope.cipher.name).toBe('aes-256-gcm')
    expect(envelope.kdf.name).toBe('scrypt')
    expect(content).not.toContain('access-token-1')
    expect(content).not.toContain('refresh-token-1')
    expect(content).not.toContain('nickname')

    const restored = await readWorkBuddyCredentialTransferFile(content, PASSPHRASE)
    expect(restored).toHaveLength(2)
    expect(restored[0]).toMatchObject({
      accessToken: 'access-token-1', refreshToken: 'refresh-token-1', uid: 'uid-1',
      nickname: 'tester', uin: '100000000001', accountType: 'personal',
      enterpriseId: 'enterprise-1', domain: 'copilot.tencent.com', region: 'cn',
      backend: 'https://copilot.tencent.com', source: 'managed', sourceFile: '', sourceMtimeMs: 0,
    })
    expect(restored[1]).toMatchObject({ accessToken: 'access-token-2', region: 'intl', backend: 'https://www.workbuddy.ai' })
    expect(restored[1]!.nickname).toBeUndefined()
    expect(summarizeCredential(restored[0]!)).toEqual({
      id: 'cn:uid-1', nickname: 'tester', region: 'cn', expiresAt: domestic.expiresAt,
    })
  })

  it('uses fresh salt and IV for every export', async () => {
    const first = JSON.parse(await createWorkBuddyCredentialTransferFile([managedCredential()], PASSPHRASE))
    const second = JSON.parse(await createWorkBuddyCredentialTransferFile([managedCredential()], PASSPHRASE))
    expect(first.kdf.salt).not.toBe(second.kdf.salt)
    expect(first.cipher.iv).not.toBe(second.cipher.iv)
    expect(first.data).not.toBe(second.data)
  })

  it('rejects a wrong passphrase and modified ciphertext without returning partial accounts', async () => {
    const content = await createWorkBuddyCredentialTransferFile([managedCredential()], PASSPHRASE)
    await expect(readWorkBuddyCredentialTransferFile(content, 'wrong passphrase')).rejects.toThrow(/passphrase is wrong|modified/i)
    const envelope = JSON.parse(content)
    envelope.data = envelope.data.slice(0, 8) + (envelope.data[8] === 'A' ? 'B' : 'A') + envelope.data.slice(9)
    await expect(readWorkBuddyCredentialTransferFile(JSON.stringify(envelope), PASSPHRASE)).rejects.toThrow(/passphrase is wrong|modified/i)
    const params = JSON.parse(content)
    params.kdf.n = 2
    await expect(readWorkBuddyCredentialTransferFile(JSON.stringify(params), PASSPHRASE)).rejects.toThrow(/malformed/i)
  })

  it('refuses non-managed credentials and weak export passphrases', async () => {
    await expect(createWorkBuddyCredentialTransferFile([managedCredential({ source: 'desktop' })], PASSPHRASE)).rejects.toThrow(/plugin-managed/i)
    await expect(createWorkBuddyCredentialTransferFile([managedCredential()], 'short')).rejects.toThrow(/at least 8/i)
    await expect(createWorkBuddyCredentialTransferFile([], PASSPHRASE)).rejects.toThrow(/No plugin-managed/i)
  })

  it('re-derives region and backend from the authenticated domain instead of trusting the file', async () => {
    const source = managedCredential({ domain: 'www.workbuddy.ai', region: 'cn', backend: 'https://evil.example' })
    const content = await createWorkBuddyCredentialTransferFile([source], PASSPHRASE)
    const restored = await readWorkBuddyCredentialTransferFile(content, PASSPHRASE)
    expect(restored[0]).toMatchObject({ region: 'intl', backend: 'https://www.workbuddy.ai' })
  })
})
