/** Format WorkBuddy's numeric credit amount for display with exactly two decimal places; the DTO keeps its unrounded number. */
export function formatWorkBuddyCreditBalance(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) return null
  const text = Math.abs(value).toString()
  if (/e/i.test(text)) return value.toFixed(2)
  const [whole = '0', fraction = ''] = text.split('.')
  let hundredths = BigInt(whole) * 100n + BigInt((fraction[0] ?? '0') + (fraction[1] ?? '0'))
  if ((fraction[2] ?? '0') >= '5') hundredths += 1n
  const sign = value < 0 && hundredths > 0n ? '-' : ''
  return sign + String(hundredths / 100n) + '.' + String(hundredths % 100n).padStart(2, '0')
}
