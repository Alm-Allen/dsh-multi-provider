/**
 * MiniMax Code 线路的工具参数修复，移植自官方 `edit-prepare-arguments.ts` 与
 * `input-validation.ts`。
 *
 * 模型把工具参数写成 schema 不接受的形状：数字字段写成字符串、`edits` 数组写成
 * JSON 字符串、数组包成 `{"item": [...]}`。DSH 的工具守卫随后按形状拒绝这次
 * 调用，而模型没有任何线索知道自己写错了。这里把它们改回本来的形状。
 *
 * 修复是**无损**的，而且只在真的改动过时才返回修复项：
 *
 * - 数字字符串只在能无损还原成数字时才转，`"2.5"` 遇到 `integer` 不转；
 * - 布尔字符串只在字面是 `"true"` / `"false"` 时才转，`"1"`、`"yes"` 有歧义，不动；
 * - `edits` 解析失败就原样留着，让 schema 校验照常报错——在这里猜一个数组比不猜更糟；
 * - 没有 schema 时只按字段名强转**顶层**，嵌套结构没有依据，猜不得。
 *
 * 入参不被修改：返回值是一份新对象。
 *
 * @module dsh-multi-provider/host/minimax-code/tool-argument-repair
 */

/**
 * 判断一个值是不是普通对象（原型是 `Object.prototype` 或 `null`）。
 * @param value - 任意值。
 * @returns 是普通对象时为 true。
 */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

/**
 * 判断一个值是不是对象（不要求原型，数组也算）。
 * @param value - 任意值。
 * @returns 是对象时为 true。
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** 无损的数字字符串：允许小数、指数、前导负号。 */
const NUMERIC_STRING = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/u

/**
 * 顶层已知的数字字段（没有 schema 时按字段名强转）。
 *
 * 这些是本宿主工具面里**本来就该是数字**的字段：模型把它们写成字符串时，
 * schema 校验会直接失败，而它们强转回来是**无损**的。
 */
export const NUMERIC_TOOL_FIELDS: readonly string[] = Object.freeze([
  'offset',
  'limit',
  'timeout',
  'timeoutMs',
  'timeout_ms',
  'line',
  'delta_x',
  'delta_y',
  'x',
  'y',
  'ref',
])

/**
 * 顶层已知的布尔字段（没有 schema 时按字段名强转）。
 *
 * 只有字面 `"true"` / `"false"` 才转：别的写法（`"1"`、`"yes"`）在布尔
 * 字段上是**有歧义**的，转过去等于替模型猜了一个开关的状态。
 */
export const BOOLEAN_TOOL_FIELDS: readonly string[] = Object.freeze([
  'replace_all',
  'wait',
  'run_in_background',
  'new_tab',
  'multi_select',
])

/** 一次参数修复的结果。 */
export interface MinimaxArgumentRepair {
  /** 修复后的参数；没有修复时与传入值等价。 */
  readonly value: unknown
  /** 修复项的名字，按发生顺序。 */
  readonly fixes: string[]
}

/**
 * 解析一段 JSON，失败时返回 undefined（不抛）。
 * @param text - 待解析的文本。
 * @returns 解析结果，或 undefined。
 */
function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

/**
 * 按 schema 强转一个值，并把强转过程记进 `fixes`。
 *
 * 只认四种形状：
 *
 * - `type: 'array'`：值是单键对象 `{ item: X }` 时拆包（官方 Pi 的
 *   `item_wrapper` 形状），然后按 `items` 递归每个元素；
 * - `type: 'number' | 'integer'`：值是**无损**数字字符串时转成数字
 *   （`integer` 还要求转出来确实是整数，`"2.5"` 不转）；
 * - `type: 'boolean'`：值是 `"true"` / `"false"` 时转成布尔；
 * - `type: 'object'`：按 `properties` 递归。
 *
 * @param value - 当前值。
 * @param schema - 这一层的 JSON Schema。
 * @param fixes - 修复项累加器。
 * @returns 强转后的值。
 */
function coerceBySchema(value: unknown, schema: unknown, fixes: string[]): unknown {
  if (!isRecord(schema)) return value
  const type = schema['type']

  if (type === 'array') {
    let current = value
    if (isPlainRecord(current) && Object.keys(current).length === 1 && 'item' in current) {
      const inner = current['item']
      current = Array.isArray(inner) ? [...inner] : [inner]
      fixes.push('item_wrapper')
    }
    const items = schema['items']
    if (Array.isArray(current) && items !== undefined) {
      current = current.map(entry => coerceBySchema(entry, items, fixes))
    }
    return current
  }

  if (type === 'number' || type === 'integer') {
    if (typeof value === 'string' && NUMERIC_STRING.test(value)) {
      const parsed = Number(value)
      if (Number.isFinite(parsed) && (type !== 'integer' || Number.isInteger(parsed))) {
        fixes.push('number_string')
        return parsed
      }
    }
    return value
  }

  if (type === 'boolean') {
    if (value === 'true') {
      fixes.push('boolean_string')
      return true
    }
    if (value === 'false') {
      fixes.push('boolean_string')
      return false
    }
    return value
  }

  if (type === 'object') {
    const properties = schema['properties']
    if (!isPlainRecord(value) || !isRecord(properties)) return value
    const next: Record<string, unknown> = { ...value }
    for (const [key, subSchema] of Object.entries(properties)) {
      if (!(key in next)) continue
      next[key] = coerceBySchema(next[key], subSchema, fixes)
    }
    return next
  }

  // 没有显式 type 时仍然按 properties / items 递归：不少 schema 只写了结构。
  const properties = schema['properties']
  if (isPlainRecord(value) && isRecord(properties)) {
    const next: Record<string, unknown> = { ...value }
    for (const [key, subSchema] of Object.entries(properties)) {
      if (!(key in next)) continue
      next[key] = coerceBySchema(next[key], subSchema, fixes)
    }
    return next
  }
  const items = schema['items']
  if (Array.isArray(value) && items !== undefined) {
    return value.map(entry => coerceBySchema(entry, items, fixes))
  }
  return value
}

/**
 * 没有 schema 时按字段名做的顶层强转。
 *
 * 只动**顶层**的已知字段：嵌套结构没有 schema 就没有依据，猜不得。
 * @param args - 参数副本。
 * @param fixes - 修复项累加器。
 */
function coerceByKnownFields(args: Record<string, unknown>, fixes: string[]): void {
  for (const field of NUMERIC_TOOL_FIELDS) {
    const current = args[field]
    if (typeof current !== 'string' || !NUMERIC_STRING.test(current)) continue
    const parsed = Number(current)
    if (!Number.isFinite(parsed)) continue
    args[field] = parsed
    fixes.push('number_string')
  }
  for (const field of BOOLEAN_TOOL_FIELDS) {
    const current = args[field]
    if (current === 'true') {
      args[field] = true
      fixes.push('boolean_string')
    } else if (current === 'false') {
      args[field] = false
      fixes.push('boolean_string')
    }
  }
}

/**
 * 修复一次工具调用的参数。
 *
 * 三步，顺序固定：
 *
 * 1. **`edits` 字符串解析**：`edits` 是 JSON 字符串时解析回数组。解析失败就
 *    **原样留着**，让 schema 校验照常报错。
 * 2. **按 schema 强转**：`item_wrapper` 拆包、数字字符串转数字、布尔字符串转布尔，
 *    并递归进 `properties` 与 `items`。
 * 3. **按字段名强转**：**没有传 schema** 时才做，因为那时唯一的依据就是字段名。
 *
 * 入参**不被修改**：返回值是一份新对象。
 *
 * @param toolName - 工具名（只用于将来按工具定制规则）。
 * @param args - 原始参数。
 * @param schema - 该工具的 JSON Schema（参数面），可选。
 * @returns 修复后的参数与修复项列表。
 */
export function repairMinimaxToolArguments(
  toolName: string,
  args: unknown,
  schema?: unknown,
): MinimaxArgumentRepair {
  void toolName
  if (!isPlainRecord(args)) return { value: args, fixes: [] }

  const fixes: string[] = []
  const working: Record<string, unknown> = { ...args }

  // 1) edits 的 JSON 字符串。
  if (typeof working['edits'] === 'string') {
    const parsed = tryParseJson(working['edits'])
    if (Array.isArray(parsed)) {
      working['edits'] = parsed
      fixes.push('edits_json_string')
    }
  }

  // 2) 按 schema 强转。
  if (schema !== undefined) {
    const coerced = coerceBySchema(working, schema, fixes)
    if (isPlainRecord(coerced)) Object.assign(working, coerced)
  } else {
    // 3) 没有 schema：按字段名强转顶层。
    coerceByKnownFields(working, fixes)
  }

  return { value: working, fixes }
}

/**
 * 把一段流式累积出来的参数串修复成可直接上线的形状。
 *
 * 空串是线上允许、宿主拒绝的唯一形状，变成 `{}`；解析不出对象、或修复项为空时
 * 原样返回——需要修复的才改写，不需要的保持字节不变，好让上游缓存看见同一份前缀。
 *
 * @param name - 工具名。
 * @param rawArguments - 流式拼起来的原始参数字符串。
 * @param schema - 该工具的 JSON Schema，可选。
 * @returns 可上线的参数串。
 */
export function repairStreamedToolArguments(name: string, rawArguments: string, schema?: unknown): string {
  if (rawArguments === '') return '{}'
  const parsed = tryParseJson(rawArguments)
  if (!isRecord(parsed)) return rawArguments
  const repaired = repairMinimaxToolArguments(name, parsed, schema)
  if (repaired.fixes.length === 0) return rawArguments
  return JSON.stringify(repaired.value)
}
