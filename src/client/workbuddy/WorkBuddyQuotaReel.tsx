import WorkBuddyQuotaDigit from './WorkBuddyQuotaDigit.tsx'

const WorkBuddyQuotaReel = ({ text }: { text: string }) => {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text)
  if (!match) return <>{text}</>
  const [, sign, integer, fraction = ''] = match
  return <span className="dsh-wb-quota-reel">
    {sign !== '' && <span className="dsh-wb-quota-reel-static">{sign}</span>}
    {[...integer].map((digit, index) => (
      <WorkBuddyQuotaDigit key={integer.length - index} digit={digit} order={index} />
    ))}
    {fraction && <span className="dsh-wb-quota-reel-static">.</span>}
    {[...fraction].map((digit, index) => (
      <WorkBuddyQuotaDigit key={index} digit={digit} order={integer.length + index} />
    ))}
  </span>
}

export default WorkBuddyQuotaReel
