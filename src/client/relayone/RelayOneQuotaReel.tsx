import RelayOneQuotaDigit from './RelayOneQuotaDigit.tsx'

const RelayOneQuotaReel = ({ text }: { text: string }) => {
	// 设置页可能同时显示百分比和金额，两个读数各自从最高位开始
	return <>{text.split(/(\s+)/).map(reading => {
		const match = /^(\$?)(-?)(\d+)(?:\.(\d+))?(%?)$/.exec(reading)
		if (!match) return reading
		const [, currency, sign, integer, fraction = '', percent] = match
		return <span key={currency || percent || 'quota'} className="dshro-quota-reel">
			{currency}{sign}
			{[...integer].map((digit, index) => (
				<RelayOneQuotaDigit key={integer.length - index} digit={digit} order={index} />
			))}
			{fraction && '.'}
			{[...fraction].map((digit, index) => (
				<RelayOneQuotaDigit key={index} digit={digit} order={integer.length + index} />
			))}
			{percent}
		</span>
	})}</>
}

export default RelayOneQuotaReel
