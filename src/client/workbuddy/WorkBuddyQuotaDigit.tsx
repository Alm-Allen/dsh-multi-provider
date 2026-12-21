import { useState } from 'react'

interface WorkBuddyQuotaDigitProps {
  digit: string
  order: number
}

const WorkBuddyQuotaDigit = ({ digit, order }: WorkBuddyQuotaDigitProps) => {
  // 进位会改变低位的次序，没换字的数位沿用原延迟，避免重播
  const [turn, setTurn] = useState({ current: digit, previous: '', order })
  if (turn.current !== digit) setTurn({ current: digit, previous: turn.current, order })

  return <span key={digit} className="dsh-wb-quota-digit" style={{ animationDelay: `${turn.order * 70}ms` }}>
    {turn.previous && <span className="dsh-wb-quota-digit-was" aria-hidden="true" data-previous={turn.previous} />}
    <span className="dsh-wb-quota-digit-cell">{digit}</span>
  </span>
}

export default WorkBuddyQuotaDigit
