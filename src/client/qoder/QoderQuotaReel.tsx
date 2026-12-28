import QoderQuotaDigit from './QoderQuotaDigit.tsx'

const QoderQuotaReel = ({ text }: { text: string }) => {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text)
  if (!match) return <>{text}</>
  const [, sign, integer, fraction = ''] = match
  return <span className="dshq-composer-quota-reel">
    {sign !== '' && <span className="dshq-composer-quota-reel-static">{sign}</span>}
    {[...integer].map((digit, index) => (
      <QoderQuotaDigit key={integer.length - index} digit={digit} order={index} />
    ))}
    {fraction && <span className="dshq-composer-quota-reel-static">.</span>}
    {[...fraction].map((digit, index) => (
      <QoderQuotaDigit key={index} digit={digit} order={integer.length + index} />
    ))}
  </span>
}

export default QoderQuotaReel
