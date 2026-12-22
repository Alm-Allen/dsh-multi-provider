/**
 * Password-encrypted transfer files for plugin-owned WorkBuddy accounts.
 *
 * Platform credential stores are machine-bound, so a raw copy cannot open on
 * another computer. This file turns the decrypted login state into a portable
 * envelope encrypted under a passphrase the user chooses, and accepts only the
 * fields a fresh login would establish.
 */
import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto'
import { isRecord } from '../common/json-utils.ts'
import type { WorkBuddyCredentialTransferAccountDto } from '../../shared/workbuddy-contracts.ts'
import { withResolvedIdentity } from './identity.ts'
import { backendForDomain, regionForDomain } from './types.ts'
import { workBuddyAccountId, type WorkBuddyCredentials } from './token-store.ts'

export const WORKBUDDY_CREDENTIAL_TRANSFER_FORMAT = 'dsh-workbuddy-credential-transfer'
export const WORKBUDDY_CREDENTIAL_TRANSFER_VERSION = 1
export const WORKBUDDY_CREDENTIAL_TRANSFER_MIN_PASSPHRASE_LENGTH = 8
export const WORKBUDDY_CREDENTIAL_TRANSFER_MAX_CHARS = 1024 * 1024

const SCRYPT_N = 1 << 16
const SCRYPT_R = 8
const SCRYPT_P = 1
const SCRYPT_MAXMEM = 128 * 1024 * 1024
const KEY_BYTES = 32
const SALT_BYTES = 16
const IV_BYTES = 12
const TAG_BYTES = 16
const MAX_PASSPHRASE_CHARS = 1024
const MAX_TRANSFER_ACCOUNTS = 1000

export class WorkBuddyCredentialTransferError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WorkBuddyCredentialTransferError'
  }
}

interface TransferPlainAccount {
  accessToken: string
  refreshToken: string
  expiresAt: number
  domain: string
  uid?: string
  nickname?: string
  uin?: string
  accountType?: string
  enterpriseId?: string
}

interface TransferPlaintext {
  version: 1
  exportedAt: number
  accounts: TransferPlainAccount[]
}

interface TransferEnvelope {
  format: typeof WORKBUDDY_CREDENTIAL_TRANSFER_FORMAT
  version: 1
  kdf: { name: 'scrypt'; salt: string; n: number; r: number; p: number }
  cipher: { name: 'aes-256-gcm'; iv: string; tag: string }
  data: string
}

function invalid(message: string): WorkBuddyCredentialTransferError {
  return new WorkBuddyCredentialTransferError(message)
}

function isBase64(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(value)
}

function readBase64(value: unknown, bytes: number): Buffer {
  if (!isBase64(value)) throw invalid('The WorkBuddy credential export file is malformed.')
  const decoded = Buffer.from(value, 'base64')
  if (decoded.length !== bytes) throw invalid('The WorkBuddy credential export file is malformed.')
  return decoded
}

function deriveTransferKey(passphrase: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(passphrase, salt, KEY_BYTES, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: SCRYPT_MAXMEM }, (error, key) => {
      if (error !== null) reject(error)
      else resolve(key)
    })
  })
}

function transferAssociatedData(): Buffer {
  // 这里不能写成模板字符串的 \0：构建产物在 Node 的 ESM 解析阶段会报 octal escape 语法错误
  return Buffer.from(WORKBUDDY_CREDENTIAL_TRANSFER_FORMAT + String.fromCharCode(0) + WORKBUDDY_CREDENTIAL_TRANSFER_VERSION, 'utf8')
}

function optionalText(value: unknown, label: string): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw invalid(`The WorkBuddy credential export has an invalid ${label}.`)
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

function requireText(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw invalid(`The WorkBuddy credential export has no ${label}.`)
  }
  return value
}

function toTransferAccount(credentials: WorkBuddyCredentials): TransferPlainAccount {
  if (credentials.source !== 'managed') {
    throw invalid('Only plugin-managed WorkBuddy accounts can be exported.')
  }
  if (credentials.accessToken === '' || credentials.refreshToken === '') {
    throw invalid('A WorkBuddy account in this export is missing its login tokens.')
  }
  if (typeof credentials.expiresAt !== 'number' || !Number.isFinite(credentials.expiresAt) || credentials.expiresAt <= 0) {
    throw invalid('A WorkBuddy account in this export has no valid expiry.')
  }
  return {
    accessToken: credentials.accessToken,
    refreshToken: credentials.refreshToken,
    expiresAt: credentials.expiresAt,
    domain: credentials.domain,
    ...(credentials.uid === undefined ? {} : { uid: credentials.uid }),
    ...(credentials.nickname === undefined ? {} : { nickname: credentials.nickname }),
    ...(credentials.uin === undefined ? {} : { uin: credentials.uin }),
    ...(credentials.accountType === undefined ? {} : { accountType: credentials.accountType }),
    ...(credentials.enterpriseId === undefined ? {} : { enterpriseId: credentials.enterpriseId }),
  }
}

function fromTransferAccount(value: unknown): WorkBuddyCredentials {
  if (!isRecord(value)) throw invalid('The WorkBuddy credential export contains an invalid account.')
  const accessToken = requireText(value.accessToken, 'access token')
  const refreshToken = requireText(value.refreshToken, 'refresh token')
  const expiresAt = value.expiresAt
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= 0) {
    throw invalid('The WorkBuddy credential export contains an invalid expiry.')
  }
  const domain = requireText(value.domain, 'domain').trim().toLowerCase()
  const uid = optionalText(value.uid, 'uid')
  const nickname = optionalText(value.nickname, 'nickname')
  const uin = optionalText(value.uin, 'uin')
  const accountType = optionalText(value.accountType, 'accountType')
  const enterpriseId = optionalText(value.enterpriseId, 'enterpriseId')
  return withResolvedIdentity({
    accessToken,
    refreshToken,
    expiresAt,
    domain,
    region: regionForDomain(domain),
    backend: backendForDomain(domain),
    ...(uid === undefined ? {} : { uid }),
    ...(nickname === undefined ? {} : { nickname }),
    ...(uin === undefined ? {} : { uin }),
    ...(accountType === undefined ? {} : { accountType }),
    ...(enterpriseId === undefined ? {} : { enterpriseId }),
    sourceFile: '',
    sourceMtimeMs: 0,
    source: 'managed',
  })
}

export function summarizeCredential(credentials: WorkBuddyCredentials): WorkBuddyCredentialTransferAccountDto {
  return {
    id: workBuddyAccountId(credentials),
    ...(credentials.nickname === undefined ? {} : { nickname: credentials.nickname }),
    region: credentials.region,
    expiresAt: credentials.expiresAt,
  }
}

/** Seal the selected plugin-managed accounts into a portable, versioned envelope. */
export async function createWorkBuddyCredentialTransferFile(
  credentials: readonly WorkBuddyCredentials[],
  passphrase: string,
  now = Date.now(),
): Promise<string> {
  if (typeof passphrase !== 'string' || passphrase.trim().length < WORKBUDDY_CREDENTIAL_TRANSFER_MIN_PASSPHRASE_LENGTH) {
    throw invalid(`The export passphrase must be at least ${WORKBUDDY_CREDENTIAL_TRANSFER_MIN_PASSPHRASE_LENGTH} characters.`)
  }
  if (passphrase.length > MAX_PASSPHRASE_CHARS) throw invalid('The export passphrase is too long.')
  if (credentials.length === 0) throw invalid('No plugin-managed WorkBuddy accounts are available to export.')
  if (credentials.length > MAX_TRANSFER_ACCOUNTS) throw invalid('Too many WorkBuddy accounts for one export file.')

  const plaintext: TransferPlaintext = {
    version: WORKBUDDY_CREDENTIAL_TRANSFER_VERSION,
    exportedAt: now,
    accounts: credentials.map(toTransferAccount),
  }
  const salt = randomBytes(SALT_BYTES)
  const iv = randomBytes(IV_BYTES)
  const key = await deriveTransferKey(passphrase, salt)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(transferAssociatedData())
  const data = Buffer.concat([cipher.update(JSON.stringify(plaintext), 'utf8'), cipher.final()])
  const envelope: TransferEnvelope = {
    format: WORKBUDDY_CREDENTIAL_TRANSFER_FORMAT,
    version: WORKBUDDY_CREDENTIAL_TRANSFER_VERSION,
    kdf: { name: 'scrypt', salt: salt.toString('base64'), n: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P },
    cipher: { name: 'aes-256-gcm', iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') },
    data: data.toString('base64'),
  }
  return JSON.stringify(envelope, null, 2) + '\n'
}

/** Open and validate a transfer file. Throws before returning if any part fails. */
export async function readWorkBuddyCredentialTransferFile(
  content: string,
  passphrase: string,
): Promise<WorkBuddyCredentials[]> {
  if (typeof content !== 'string' || content.length === 0) throw invalid('The WorkBuddy credential export file is empty.')
  if (content.length > WORKBUDDY_CREDENTIAL_TRANSFER_MAX_CHARS) throw invalid('The WorkBuddy credential export file is too large.')
  if (typeof passphrase !== 'string' || passphrase.length === 0) throw invalid('The export passphrase is required.')
  if (passphrase.length > MAX_PASSPHRASE_CHARS) throw invalid('The export passphrase is too long.')

  let parsed: unknown
  try { parsed = JSON.parse(content) as unknown } catch { throw invalid('The WorkBuddy credential export file is not valid JSON.') }
  if (!isRecord(parsed) || parsed.format !== WORKBUDDY_CREDENTIAL_TRANSFER_FORMAT) {
    throw invalid('This is not a WorkBuddy credential export file.')
  }
  if (parsed.version !== WORKBUDDY_CREDENTIAL_TRANSFER_VERSION) {
    throw invalid('This WorkBuddy credential export version is not supported.')
  }
  const kdf = parsed.kdf
  const cipherInfo = parsed.cipher
  if (!isRecord(kdf) || !isRecord(cipherInfo)
    || kdf.name !== 'scrypt' || kdf.n !== SCRYPT_N || kdf.r !== SCRYPT_R || kdf.p !== SCRYPT_P
    || cipherInfo.name !== 'aes-256-gcm') {
    throw invalid('The WorkBuddy credential export file is malformed.')
  }
  const salt = readBase64(kdf.salt, SALT_BYTES)
  const iv = readBase64(cipherInfo.iv, IV_BYTES)
  const tag = readBase64(cipherInfo.tag, TAG_BYTES)
  if (!isBase64(parsed.data)) throw invalid('The WorkBuddy credential export file is malformed.')
  const data = Buffer.from(parsed.data, 'base64')

  let plaintext: string
  try {
    const key = await deriveTransferKey(passphrase, salt)
    const decipher = createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAAD(transferAssociatedData())
    decipher.setAuthTag(tag)
    plaintext = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
  } catch {
    throw invalid('The passphrase is wrong or the WorkBuddy credential export file has been modified.')
  }

  let payload: unknown
  try { payload = JSON.parse(plaintext) as unknown } catch { throw invalid('The WorkBuddy credential export file is malformed.') }
  if (!isRecord(payload) || payload.version !== WORKBUDDY_CREDENTIAL_TRANSFER_VERSION || !Array.isArray(payload.accounts)) {
    throw invalid('The WorkBuddy credential export file is malformed.')
  }
  if (payload.accounts.length === 0) throw invalid('The WorkBuddy credential export contains no accounts.')
  if (payload.accounts.length > MAX_TRANSFER_ACCOUNTS) throw invalid('The WorkBuddy credential export contains too many accounts.')
  return payload.accounts.map(fromTransferAccount)
}
