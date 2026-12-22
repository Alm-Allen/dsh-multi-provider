/** Format a non-negative decimal credit string with exactly two decimal places without changing the DTO's raw value. */
export function formatQianwenCredit(value: string | null): string | null {
  if (value === null) return null
  const text = value.trim()
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text)
  if (match === null) return value
  const whole = match[1]!
  const fraction = match[2] ?? ''
  let hundredths = BigInt(whole) * 100n + BigInt((fraction[0] ?? '0') + (fraction[1] ?? '0'))
  if ((fraction[2] ?? '0') >= '5') hundredths += 1n
  const wholePart = hundredths / 100n
  const fractionalPart = (hundredths % 100n).toString().padStart(2, '0')
  return String(wholePart) + '.' + fractionalPart
}
