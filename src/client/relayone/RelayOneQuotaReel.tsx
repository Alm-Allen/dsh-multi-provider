import RelayOneQuotaDigit from './RelayOneQuotaDigit.tsx'

const RelayOneQuotaReel = ({ text }: { text: string }) => {
	// 设置页可能同时显示百分比和金额，两个读数各自从最高位开始
	return <>{text.split(/(\s+)/).map(reading => {
		const match = /^(\$?)(-?)(\d+)(?:\.(\d+))?(%?)$/.exec(reading)
		if (!match) return reading
		const [, currency, sign, integer, fraction = '', percent] = match
		return <span key={currency || percent || 'quota'} className="dshro-quota-reel">
			{currency !== '' && <span className="dshro-quota-reel-static">{currency}</span>}
			{sign !== '' && <span className="dshro-quota-reel-static">{sign}</span>}
			{[...integer].map((digit, index) => (
				<RelayOneQuotaDigit key={integer.length - index} digit={digit} order={index} />
			))}
			{fraction && <span className="dshro-quota-reel-static">.</span>}
			{[...fraction].map((digit, index) => (
				<RelayOneQuotaDigit key={index} digit={digit} order={integer.length + index} />
			))}
			{percent !== '' && <span className="dshro-quota-reel-static">{percent}</span>}
		</span>
	})}</>
}

export default RelayOneQuotaReel
