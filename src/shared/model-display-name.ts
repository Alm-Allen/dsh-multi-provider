const ModelWordCase = new Map([
	'GPT', 'ChatGPT', 'OpenAI', 'DeepSeek', 'Qwen', 'QwQ', 'QVQ', 'GLM', 'ChatGLM', 'CodeGeeX',
	'MiniMax', 'MiMo', 'LongCat', 'Kimi', 'MoonshotAI', 'StepFun', 'Claude', 'Gemini', 'Grok', 'xAI',
	'CodeLlama', 'CodeGemma', 'Llama', 'MistralAI', 'NVIDIA', 'IBM', 'ERNIE', 'Doubao', 'Hunyuan', 'Hy',
	'CogView', 'PaLM', 'InclusionAI', 'ThinkingMachines',
	'AI', 'API', 'LLM', 'VL', 'VLM', 'OCR', 'OSS', 'MoE', 'FP', 'BF', 'GGUF', 'AWQ', 'GPTQ',
	'Astra', 'Sol', 'Luna', 'Terra', 'Codex', 'Flash', 'FlashX', 'Pro', 'Max', 'Mini', 'Turbo', 'HighSpeed', 'UltraSpeed', 'Helium',
].map(word => [word.toLowerCase(), word]))

// 只处理显示名中的英文单词，不改模型 ID、分隔符、版本号和日期
export const formatModelDisplayName = (name: string): string => name.replace(/[a-zA-Z]+/g, (word, offset: number) => {
	const key = word.toLowerCase()
	// OpenAI 的 o 系列和 GPT-4o 使用小写 o
	if (key === 'o' && (name[offset - 1] === '4' || /\d/.test(name.charAt(offset + 1)))) return 'o'
	if (word === 'for' && name[offset - 1] === ' ') return word
	if (name[offset - 1] === '(' && (word === 'latest' || word === 'exp')) return word
	return ModelWordCase.get(key) ?? (word === key ? word.charAt(0).toUpperCase() + word.slice(1) : word)
})
