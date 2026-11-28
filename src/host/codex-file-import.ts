import { crc32, inflateRawSync } from 'node:zlib'
import type { StoredOAuthCredentials } from './token-store.ts'
import { extractIdentity, parseJwtClaims } from './codex-identity.ts'

/**
 * Reading a ChatGPT account backup: sub2api's JSON export and CPA's ZIP.
 *
 * BOTH FORMATS CARRY REAL REFRESH TOKENS, so this module is a validator first
 * and a mapper second. An unrecognised shape is refused with a sentence instead
 * of guessed at, every size is bounded before anything is allocated, and a ZIP
 * entry that fails its integrity check aborts the whole archive: a partially
 * imported backup is worse than one that was refused, because the user cannot
 * tell which half landed.
 *
 * The files themselves are only ever READ. Whatever the export came from stays
 * untouched, so a refused or repeated import cannot damage it.
 */

/** Largest upload this line accepts. Mirrored by the route's own 413. */
export const MAX_CREDENTIAL_IMPORT_BYTES = 16 * 1024 * 1024
const MAX_JSON_ACCOUNTS = 1_000
const MAX_ZIP_ENTRIES = 1_000
const MAX_ZIP_ENTRY_BYTES = 2 * 1024 * 1024
const MAX_ZIP_TOTAL_BYTES = 32 * 1024 * 1024

export interface ParsedCodexCredentialFile {
  format: 'cpa' | 'sub2api'
  credentials: StoredOAuthCredentials[]
  /** Records the file carried that are not a usable ChatGPT OAuth account. */
  skipped: number
}

/** The file was read but is not an export this line can import. */
export class CodexCredentialImportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CodexCredentialImportError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

/**
 * When this credential expires, in milliseconds.
 *
 * The token's own `exp` wins, and the export's date fields are the fallback:
 * a converter may hand over an opaque access token (sub2api's native export
 * does), and the pool refuses a credential whose expiry nothing established.
 * A credential without any expiry is therefore skipped rather than imported with
 * a guess, because the guess decides whether the line refreshes it.
 */
function expiry(accessToken: string, record: Record<string, unknown>): number | undefined {
  const exp = parseJwtClaims(accessToken)?.exp
  const milliseconds = typeof exp === 'number' ? Math.round(exp * 1000) : NaN
  if (Number.isSafeInteger(milliseconds) && milliseconds >= 0) return milliseconds
  for (const candidate of [record.expires_at, record.expiresAt, record.expired]) {
    if (typeof candidate !== 'string') continue
    const parsed = Date.parse(candidate)
    if (Number.isFinite(parsed) && parsed >= 0) return parsed
  }
  return undefined
}

/** One OAuth record as a pool credential, or nothing when it is not usable. */
function parseCredential(record: Record<string, unknown>): StoredOAuthCredentials | undefined {
  if (record.disabled === true) return undefined
  const accessToken = text(record.access_token)
  const refreshToken = text(record.refresh_token)
  if (accessToken === undefined || refreshToken === undefined) return undefined
  const expiresAt = expiry(accessToken, record)
  if (expiresAt === undefined) return undefined

  // The export's own fields are read first and the tokens fill the gaps: a
  // converter that states the workspace has already resolved any ambiguity, and
  // the tokens are the fallback for exports that carry only three fields.
  const idToken = text(record.id_token)
  const identity = extractIdentity({ accessToken, ...(idToken === undefined ? {} : { idToken }) })
  const live = isRecord(record.live_identity) ? record.live_identity : {}
  const credentials: StoredOAuthCredentials = {
    accessToken,
    refreshToken,
    expiresAt,
    accountId: text(record.account_id) ?? text(record.chatgpt_account_id) ?? text(live.account_id) ?? identity.accountId,
    userId: text(record.chatgpt_user_id) ?? text(live.user_id) ?? identity.userId,
    email: text(record.email) ?? text(live.email) ?? identity.email,
    planType: text(record.plan_type) ?? text(record.chatgpt_plan_type)
      ?? text(live.plan) ?? text(live.official_plan) ?? identity.planType,
  }
  if (idToken !== undefined) credentials.idToken = idToken
  return credentials
}

function parseSub2Api(value: unknown): ParsedCodexCredentialFile {
  if (!isRecord(value) || !Array.isArray(value.accounts)) {
    throw new CodexCredentialImportError('The file is not a sub2api account export.')
  }
  // Native backups omit the type marker. Older bundles and converters include it.
  const nativeExport = value.type === undefined && text(value.exported_at) !== undefined && Array.isArray(value.proxies)
  if (!nativeExport && value.type !== 'sub2api-data' && value.type !== 'sub2api-bundle') {
    throw new CodexCredentialImportError('The file is not a sub2api account export.')
  }
  if (value.accounts.length > MAX_JSON_ACCOUNTS) {
    throw new CodexCredentialImportError(`The export exceeds the ${MAX_JSON_ACCOUNTS}-account import limit.`)
  }
  const credentials: StoredOAuthCredentials[] = []
  let skipped = 0
  for (const account of value.accounts) {
    const parsed = isRecord(account) && account.platform === 'openai' && account.type === 'oauth'
      && account.disabled !== true && isRecord(account.credentials)
      && (account.credentials.type === undefined || account.credentials.type === 'codex')
      ? parseCredential(account.credentials)
      : undefined
    if (parsed === undefined) skipped += 1
    else credentials.push(parsed)
  }
  return { format: 'sub2api', credentials, skipped }
}

function assertRange(buffer: Buffer, offset: number, length: number): void {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0
    || offset + length > buffer.length) {
    throw new CodexCredentialImportError('The CPA ZIP directory is malformed.')
  }
}

/**
 * The JSON entries of a CPA archive, decompressed and verified.
 *
 * A ZIP reader rather than a dependency, because this is the only archive this
 * plugin ever opens: stored and deflated entries are the two methods a backup
 * tool emits, and anything else (encrypted, zip64, a nested directory) is
 * refused instead of half-supported. Every entry is CRC-checked, so a truncated
 * download cannot import garbage.
 */
function zipEntries(buffer: Buffer): Buffer[] {
  if (buffer.length < 22) throw new CodexCredentialImportError('The CPA ZIP file is malformed.')
  let end = -1
  for (let offset = buffer.length - 22; offset >= Math.max(0, buffer.length - 65_557); offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50 && offset + 22 + buffer.readUInt16LE(offset + 20) === buffer.length) {
      end = offset
      break
    }
  }
  if (end < 0) throw new CodexCredentialImportError('The CPA ZIP directory is missing.')
  const count = buffer.readUInt16LE(end + 10)
  const directorySize = buffer.readUInt32LE(end + 12)
  const directoryOffset = buffer.readUInt32LE(end + 16)
  if (buffer.readUInt16LE(end + 4) !== 0 || buffer.readUInt16LE(end + 6) !== 0
    || buffer.readUInt16LE(end + 8) !== count || count > MAX_ZIP_ENTRIES
    || directoryOffset + directorySize !== end) {
    throw new CodexCredentialImportError('The CPA ZIP file is too large or uses an unsupported directory.')
  }
  const directory = buffer.subarray(directoryOffset, end)
  const fileData = buffer.subarray(0, directoryOffset)

  const entries: Buffer[] = []
  let cursor = 0
  let totalBytes = 0
  for (let index = 0; index < count; index += 1) {
    assertRange(directory, cursor, 46)
    if (directory.readUInt32LE(cursor) !== 0x02014b50) {
      throw new CodexCredentialImportError('The CPA ZIP directory is malformed.')
    }
    const flags = directory.readUInt16LE(cursor + 8)
    const method = directory.readUInt16LE(cursor + 10)
    const expectedCrc = directory.readUInt32LE(cursor + 16)
    const compressedSize = directory.readUInt32LE(cursor + 20)
    const uncompressedSize = directory.readUInt32LE(cursor + 24)
    const nameLength = directory.readUInt16LE(cursor + 28)
    const extraLength = directory.readUInt16LE(cursor + 30)
    const commentLength = directory.readUInt16LE(cursor + 32)
    const localOffset = directory.readUInt32LE(cursor + 42)
    assertRange(directory, cursor + 46, nameLength + extraLength + commentLength)
    const name = directory.toString('utf8', cursor + 46, cursor + 46 + nameLength)
    cursor += 46 + nameLength + extraLength + commentLength
    if (!name.toLowerCase().endsWith('.json')) continue
    if ((flags & 1) !== 0 || (method !== 0 && method !== 8)
      || compressedSize === 0xffffffff || uncompressedSize > MAX_ZIP_ENTRY_BYTES
      || totalBytes + uncompressedSize > MAX_ZIP_TOTAL_BYTES) {
      throw new CodexCredentialImportError('The CPA ZIP contains an encrypted, oversized, or unsupported JSON entry.')
    }
    assertRange(fileData, localOffset, 30)
    if (fileData.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new CodexCredentialImportError('The CPA ZIP entry is malformed.')
    }
    const dataOffset = localOffset + 30 + fileData.readUInt16LE(localOffset + 26) + fileData.readUInt16LE(localOffset + 28)
    assertRange(fileData, dataOffset, compressedSize)
    const compressed = fileData.subarray(dataOffset, dataOffset + compressedSize)
    let data: Buffer
    try {
      data = method === 0 ? compressed : inflateRawSync(compressed, { maxOutputLength: Math.max(1, uncompressedSize) })
    } catch {
      throw new CodexCredentialImportError('A CPA ZIP JSON entry cannot be decompressed.')
    }
    if (data.length !== uncompressedSize || crc32(data) !== expectedCrc) {
      throw new CodexCredentialImportError('A CPA ZIP JSON entry failed its integrity check.')
    }
    totalBytes += data.length
    entries.push(data)
  }
  if (cursor !== directory.length) throw new CodexCredentialImportError('The CPA ZIP directory is malformed.')
  return entries
}

function parseCpa(buffer: Buffer): ParsedCodexCredentialFile {
  const entries = zipEntries(buffer)
  const credentials: StoredOAuthCredentials[] = []
  let skipped = 0
  for (const entry of entries) {
    try {
      const value = JSON.parse(entry.toString('utf8')) as unknown
      const parsed = isRecord(value) && value.type === 'codex' ? parseCredential(value) : undefined
      if (parsed === undefined) skipped += 1
      else credentials.push(parsed)
    } catch {
      // One damaged record inside an otherwise intact archive: the archive's own
      // integrity was already verified, so this is a file the converter wrote
      // badly rather than a broken download. Count it and keep the rest.
      skipped += 1
    }
  }
  return { format: 'cpa', credentials, skipped }
}

/**
 * A CPA ZIP or a sub2api JSON export, recognised by content rather than by name.
 *
 * The two formats are told apart by their first four bytes (a ZIP local header),
 * not by the upload's filename: the browser decides the name, and a user who
 * renamed the file has not changed what is in it.
 */
export function parseCodexCredentialFile(buffer: Buffer): ParsedCodexCredentialFile {
  if (buffer.length === 0 || buffer.length > MAX_CREDENTIAL_IMPORT_BYTES) {
    throw new CodexCredentialImportError('The import file is empty or exceeds the 16 MB limit.')
  }
  if (buffer.length >= 4 && buffer.readUInt32LE(0) === 0x04034b50) return parseCpa(buffer)
  try {
    return parseSub2Api(JSON.parse(buffer.toString('utf8')) as unknown)
  } catch (error) {
    if (error instanceof CodexCredentialImportError) throw error
    throw new CodexCredentialImportError('The file is neither a sub2api JSON export nor a CPA ZIP archive.')
  }
}
