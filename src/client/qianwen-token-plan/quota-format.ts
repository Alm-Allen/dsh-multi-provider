/** Format a non-negative decimal credit string for display without changing the DTO's raw value. */
export function formatQianwenCredit(value: string | null): string | null {
  if (value === null) return null
  const text = value.trim()
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text)
  if (match === null) return value
  const whole = match[1]!
  const fraction = match[2] ?? ''
  if (fraction.length <= 1) return value
  let tenths = BigInt(whole) * 10n + BigInt(fraction[0] ?? '0')
  if ((fraction[1] ?? '0') >= '5') tenths += 1n
  const wholePart = tenths / 10n
  const tenthPart = tenths % 10n
  return tenthPart === 0n ? String(wholePart) : String(wholePart) + '.' + String(tenthPart)
}
