import { useState } from 'react'

interface QoderQuotaDigitProps {
  digit: string
  order: number
}

const QoderQuotaDigit = ({ digit, order }: QoderQuotaDigitProps) => {
  // 进位会改变低位的次序，没换字的数位沿用原延迟，避免重播
  const [turn, setTurn] = useState({ current: digit, previous: '', order })
  if (turn.current !== digit) setTurn({ current: digit, previous: turn.current, order })

  return <span key={digit} className="dshq-composer-quota-digit" style={{ animationDelay: `${turn.order * 70}ms` }}>
    {turn.previous && <span className="dshq-composer-quota-digit-was" aria-hidden="true" data-previous={turn.previous} />}
    <span className="dshq-composer-quota-digit-cell">{digit}</span>
  </span>
}

export default QoderQuotaDigit
