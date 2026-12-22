import { describe, expect, it } from 'vitest'
import { formatModelDisplayName } from '../src/shared/model-display-name.ts'
import { formatEffortName } from '../src/shared/effort-display-name.ts'

describe('formatModelDisplayName', () => {
	it.each([
		['gpt-6.3-astra', 'GPT-6.3-Astra'],
		['deepseek-v4.1-flash 1214', 'DeepSeek-V4.1-Flash 1214'],
		['deepseek-v4.1-flash-eco-1214', 'DeepSeek-V4.1-Flash-Eco-1214'],
		['qwen', 'Qwen'],
		['DEEPSEEK-v4.1-FLASH', 'DeepSeek-V4.1-Flash'],
		['openai/gpt-4o-mini', 'OpenAI/GPT-4o-Mini'],
		['o3-mini', 'o3-Mini'],
		['chatglm-4-flashx', 'ChatGLM-4-FlashX'],
		['minimax-m2.7-highspeed', 'MiniMax-M2.7-HighSpeed'],
		['xiaomi/mimo-v2.6-pro', 'Xiaomi/MiMo-V2.6-Pro'],
		['qwen3-vl:235b-a22b-fp16', 'Qwen3-VL:235B-A22B-FP16'],
		['deepseek-r1-distill-qwen-32b', 'DeepSeek-R1-Distill-Qwen-32B'],
		['  自定义/MyLocalModel_v2  0102', '  自定义/MyLocalModel_V2  0102'],
		['6.3 Astra', '6.3 Astra'],
		['Kimi for Coding', 'Kimi for Coding'],
		['GEMINI-HELIUM', 'Gemini-Helium'],
		['Claude Opus 4.5 (latest)', 'Claude Opus 4.5 (latest)'],
		['', ''],
	])('%s → %s', (name, expected) => {
		const displayName = formatModelDisplayName(name)
		expect(displayName).toBe(expected)
		expect(displayName.toLowerCase()).toBe(name.toLowerCase())
		expect(formatModelDisplayName(displayName)).toBe(displayName)
	})
})

describe('formatEffortName', () => {
	it.each([
		['minimal', 'Minimal'],
		['xhigh', 'Xhigh'],
		['high', 'High'],
	])('%s → %s', (name, expected) => {
		expect(formatEffortName(name)).toBe(expected)
	})
})
