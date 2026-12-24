# 架构设计与开发维护指南

本文档面向参与 `@alm-allen/dsh-multi-provider` 二次开发、新增供应线路、跟进 DSH Harness 版本升级及发布维护的贡献者。

---

## 目录

1. [目录结构与包导出边界](#1-目录结构与包导出边界)
2. [单组件接线与 `volatile` 配置](#2-单组件接线与-volatile-配置)
3. [共享内核（Shared Kernel）](#3-共享内核shared-kernel)
4. [线路适配器与请求生命周期](#4-线路适配器与请求生命周期)
5. [客户端扩展与三语国际化（i18n）](#5-客户端扩展与三语国际化i18n)
6. [DSH 兼容边界](#6-dsh-兼容边界)
7. [开发、验证与发版流程](#7-开发验证与发版流程)

---

## 1. 目录结构与包导出边界

```text
.
├── src/
│   ├── index.ts                  # 唯一宿主入口：Config schema、30 条线路接线、公开类型再导出
│   ├── compat.ts                 # 跨层常量：ROUTE_PREFIX、PLUGIN_VERSION、Codex 的 OAuth 与上游端点
│   ├── host/                     # Node.js 宿主侧实现
│   │   ├── common/               # 共享内核（号池、存储、代理、看门狗、图片预算、思考档位记忆、i18n 等）
│   │   ├── claude/               # Claude（订阅）线路
│   │   ├── claude-api/           # Claude API：加密账号池、官方 Claude Code 形态、服务端压缩
│   │   ├── kimi-code/            # Kimi Code 线路
│   │   ├── minimax-code/         # MiniMax Code 线路
│   │   ├── command-code/         # Command Code 线路
│   │   ├── glm-coding-plan/      # GLM（ZCode 账号）线路
│   │   ├── step-code/            # Step Code 线路
│   │   ├── cline-pass/           # Cline Pass 线路
│   │   ├── qoder/                # Qoder 线路
│   │   ├── opendesign/           # OpenDesign 线路
│   │   ├── workbuddy/            # WorkBuddy 线路
│   │   ├── ollama/               # Ollama Cloud 线路
│   │   ├── qianwen-token-plan/   # Qwen Token Plan：单 Key、显式缓存与密文思考回放
│   │   ├── relayone/             # MOSSBRIDGE：动态分组、三协议、Key 号池（手动切换）
│   │   ├── opencode-go/          # OpenCode Go：多 Key 号池、四协议面、额度窗口
│   │   ├── copilot/              # GitHub Copilot 订阅线路
│   │   ├── grok/                 # Grok 线路（媒体工具不导入）
│   │   ├── sub2api/              # Sub2API 线路：按模型自动选四协议形状
│   │   ├── chatgpt-api/          # ChatGPT API 线路：Responses 单面
│   │   ├── opencode-zen/         # OpenCode Zen 线路：免 Key 与三形状
│   │   ├── longcat/              # LongCat 线路
│   │   ├── qianfan-token-plan/   # 千帆 Token Plan（百度）线路
│   │   ├── xiaomi-mimo/          # 小米 MiMo Token Plan 线路
│   │   ├── tencent-tokenhub/     # 腾讯 TokenHub 线路
│   │   ├── alibaba-token-plan/   # 阿里云百炼 Token Plan 线路
│   │   ├── volcengine-ark/       # 火山方舟（Ark 套餐）线路
│   │   └── <根目录文件>           # Codex（ChatGPT 订阅）线路本体：adapter / oauth-service / responses-client / responses-mapper / codex-account-pool / codex-file-import / routes 等
│   ├── client/                   # Web 浏览器侧实现（React + CSS-in-TS + Slots）
│   │   ├── index.tsx             # 唯一浏览器入口（打包为 lib/client.js）
│   │   ├── hub/                  # 订阅服务总览页与线路卡片注册表
│   │   ├── common/               # 共享号池卡片、模型勾选表、语言镜像与样式
│   │   ├── locales-ru/           # 俄语语言包
│   │   └── <line>/               # 各线路独立设置页与 API 封装
│   └── shared/                   # Host 与 Client 共享的无副作用纯类型与 DTO 契约
├── test/                         # Vitest 单元与集成测试套件（严禁依赖外网或真实凭据）
└── docs/                         # 参考手册
```

`src/host/` 根目录下的文件就是 Codex 线路本身（`adapter.ts`、`oauth-service.ts`、`responses-client.ts`、`responses-mapper.ts`、`codex-account-pool.ts`、`codex-catalog.ts`、`routes.ts`）；其余 26 条线路各占一个子目录。新增线路时按 `.dsh/skills/add-subscription-line/SKILL.md` 的接缝清单推进。

### 包导出（`package.json#exports`）

| 子路径 | 构建产物 / 目标 | 用途 |
| --- | --- | --- |
| `.` | `lib/index.js` | 核心宿主插件入口 |
| `./client` | `lib/client.js` | Web 界面插件包（通过 `window.__ModuleLoader__` 注入） |
| `./package.json` | `package.json` | 供宿主读取插件元数据 |

没有独立子入口，也没有随包静态资源目录。`cordis.patch.yml` 只插入一行 `id: dsh-multi-provider`；宿主半边挂路由，浏览器半边由 `dsh.client` 声明加载 `exports["./client"]`。

---

## 2. 单组件接线与 `volatile` 配置

整份插件只有一个 loader 条目，所有设置字段都声明在 `src/index.ts` 的 `Config` 上。

- DSH Profile 的 `cordis.patch.yml` 按条目 `id` **整行覆盖** `config`：字段一旦拆到另一个 loader 行，用户早先写在核心行里的键就再也传不进来。
- `cacheAffinity` 在 Schemastery schema 里标了 `.volatile()`，宿主设置面板保存时直接更新内存中的活引用（`Volatile<T>`），不重挂插件行，下一步模型调用即刻生效。其余字段（`poolStorage`、`fetchProvider`、`fetchMaxBodyChars`、`fetchMaxResponseBytes`、`codexStreamIdleTimeoutMs`、`promptCacheOverrides`）都是非 volatile 的部署级配置，改完重载插件。
- `Config`（运行期形状，volatile 字段是活引用）与 `ConfigInput`（profile 里写的普通值）必须分开声明：`z<S, T>` 是输入/输出二元组，合并成一个接口会让 schema 与声明互相矛盾。
- `poolStorage` 例外：设置卡会把自己的选择写进插件存储文档并优先于 profile 值，因此运行时通过 `configurePoolStorage` 的 getter 每次重解析，见第 3 节。

---

## 3. 共享内核（Shared Kernel）

新增或修改供应线路时，应优先复用 `src/host/common/` 与 `src/client/common/` 的共享设施，禁止复制粘贴造轮子：

- **统一多账号池（`account-pool.ts` + `pool-storage.ts`）**：提供 `sequential`（顺序耗尽）、`round-robin`（轮询）、`sticky`（粘性固定）三种轮转策略、429 冷却计时、401 失效标记、主账号指定与备注；支持 `keyring` 与 `credentials` 双存储后端，后端由 `PoolStorageSettings` 的活引用决定并在每次使用时重解析。账号主键必须使用**不可变内部 ID / 记录槽标识**，严禁用会轮换的 `refresh_token` 或其哈希做主键。
- **路由归属声明（`provider-route.ts`）**：通过 `claimProviderRoute` 安全调用 `ctx.llm.registerAdapter`，遇到 `DUPLICATE_ADAPTER`（如与其他插件撞 Provider ID）时平滑降级为卡片冲突提示，并在占用解除后自动接管，绝不导致整个插件挂载崩溃。
- **目录快照持久化（`catalog-snapshot.ts`）**：把实时拉取的上游模型清单落盘到 `<DSH_HOME>/storages/`，重启后零网络等待即可渲染模型选择器。
- **双阶段流式空闲看门狗（`idle-watchdog.ts`）**：默认 120 秒阈值，并在**收到响应头时脉冲重置一次**，从而把「慢首包预填充」与「流中途卡死」解耦。Kimi 使用 360 秒首帧预算与 420 秒响应头传输兜底，首 chunk 后恢复 120 秒；Ollama 单独设为 300 秒。看门狗 TIMEOUT 不自动重试，是否重试由线路自己的 `providerRetryPolicy` 决定。
- **上下文溢出与输出预留（`context-overflow.ts` + `output-reservation.ts`）**：统一识别各网关的 token 超限报错并转为 `CONTEXT_WINDOW_EXCEEDED` 交由宿主压缩恢复；对「输入能放下但输入 + 输出预留超限」的 HTTP 400/422 自动下调单次输出上限重试一次。GPT 线路另有 `openai-gpt-defaults.ts`：GPT-6.2 / 6.3 使用 500K、其他已知 GPT 按目录值或 272K 水位，规划压缩时最多预留 32,768 输出 token；用户逐模型覆盖仍然优先。
- **Responses 摘要协商与断流分类（`gateway-responses.ts` + `responses-summary.ts`）**：网关明确拒绝 `reasoning.summary` 时只去掉该字段重试一次并按 URL、Key 与模型记住；摘要的 delta、part、item 与终态副本按 part 去重后合并，可见文本上限 12,000 字符。共享 Responses 解析器把裸失败帧、`upstream_stream_read_error` 等断流归为可重试的 `SERVER_ERROR`，并在终态帧到达后停止等待上游关闭连接。
- **实际载荷图片预算（`request-images.ts` + `sticky-image-budget.ts`）**：依次执行 `normalize`、`resolveRequestImages` 与 `offloadOldestRequestImages`，按实际上线 base64 体积计量并按最旧优先替换为明确文字占位；每条线路保留各自经实测验证的字节上限，粘性预算可跨轮保持选图。Codex 的压缩调度另有 `estimateCodexPayloadTokens`：内联 `input_image` 按 `detail: 'low'` 计 256、其他计 2,048，base64 本身不再当文本计数。
- **视频载荷（`video.ts` + `video-request.ts`）**：视频块的遍历、字节预算与 base64 编码是共享的，各线路只保留「哪些模型收视频」与「发不出去时怎么措辞」。
- **缓存策略与请求协调（`prompt-cache-policy.ts` + `prefix-request-coordinator.ts` + `prefix-stability.ts`）**：线路显式声明 TTL、账号作用域与可用机制；冷启动协调只支持 in-flight-only，未知 TTL 不得宣称 warm；亲和与提示都受策略门控。
- **并发与请求形状（`concurrency-gate.ts` + `model-request-control.ts` + `context-budget-fetch.ts`）**：按凭据指纹限制在途生成请求，认证、续期、目录与额度查询绕行闸门；`model-request-control` 统一收口受控线路的出站 fetch 与请求体上限。
- **诊断与错误（`request-diagnostics.ts` + `failure-classification.ts` + `stream-error.ts`）**：脱敏耗时与 token 统计、跨线路错误分类与流内错误解析。
- **工具声明（`tool-schema.ts`）**：各 mapper 共用同一套工具 schema 归一逻辑，避免同一条线路上两个协议面声明不一致。
- **思考档位记忆（`session-effort-memory.ts`）**：压缩摘要、时间线报告这类辅助请求沿用本会话主轮次用过的 `reasoningEffort`。档位本身就是上游缓存前缀的一部分，辅助请求换档等于把整段对话冷读一遍；自动会话标题不参与（它是另一条被短路的请求）。
- **思考回放判定（`reasoning-replay.ts` + `llm-compat.ts`）**：Chat 协议面的 `reasoning_content` 只回放同一线路、同一模型自己的历史思考；别人的思考会被模型当成自己的风格学走。工具增删产生的同轮消息统一渲染成 `<system-reminder>` 回合，避免网关不认 `developer` 角色时丢缓存。
- **三语运行时（`i18n/`）**：宿主侧文案集中在这里，`en` 与 `ru` 以 `keyof typeof zh` 做编译期校验。

---

## 4. 线路适配器与请求生命周期

每条线路都实现 `@deepseek-ai/dsh-llm` 的 `LlmAdapter`，只覆写需要的接缝：

- `providerInfo` / `providerRetryPolicy`：线路显示名（经 `localizedProviderName` 走三语）与可重试错误码、退避曲线。
- `listModels` / `resolveModel`：模型目录与逐模型能力（上下文窗口、思考档位、图片与视频支持）。实时目录优先，随包兜底表在拉取失败时接管，两者都不会让选择器报错。
- `prepareCall`：**一次调用绑定一次目录解析**。模型解析与请求协议必须来自同一次目录快照，否则回退模型可能用到另一套协议形状。
- `stream`：把 DSH 的 `GenerateOptions` 交给本线路的 client，产出统一 `StreamChunk`。

**显示名与标识分离**：`listModels` 的 `name` 和设置页的模型名称共用 `formatModelDisplayName`。`resolveModel` 的 `reasoning.efforts` 由 `toReasoningEffort` 生成，档位的 `name` 与设置页共用 `formatEffortName`。格式化只用于展示；模型选择、上下文覆盖、缓存匹配和请求仍使用原始 ID，`defaultEffort` 也始终引用原始档位 ID。

一次模型请求在线路内的固定顺序：

1. **凭据**：`token-store` 取出账号，临期先续期（并发单飞），失效则按号池策略换号。
2. **代理**：由 `ProxyManager` 按线路解析出该请求实际使用的代理，回环地址与旁路列表始终直连。
3. **并发**：进入按凭据指纹的生成闸门，队列超时即失败而不是无限等待。
4. **载荷整形**：图片与视频按实际 base64 体积计预算，超限按最旧优先换成文字占位；请求体超限抛出上下文溢出，交由宿主压缩后重试。
5. **序列化与签名**：mapper 产出上游协议 body，client 加上该线路的身份头（Codex 的 `originator`、Claude 的第一方头与 cch 计费块、Qoder 的 COSY 签名等）。
6. **流解析**：SSE/JSONL 解析成统一 chunk，空闲看门狗按传输活动计时。
7. **错误与重试**：`failure-classification` 判定可重试性，额度类错误标记账号冷却，鉴权类错误标记账号失效，其余按策略退避。

各线路的 mapper 只做协议翻译，不做网络与凭据；client 只做传输与流解析，不做协议翻译。这条分工是新增线路时必须保持的接缝。

---

## 5. 客户端扩展与三语国际化（i18n）

客户端入口 `src/client/index.tsx` 挂载以下界面能力：

- **主导航「代理」**：`sidebar.panellist` 和 `main` 共用 `dsh-multi-provider`。`ProviderPanelIcon` 绘制单色链路图标，`ProviderHubPage` 提供主列外壳与滚动，`ProviderHubSection` 根据 `src/client/hub/providers.tsx` 的注册表显示总览和详情。总览保留品牌、名称和启用操作，账号与模型摘要在详情侧栏。
- **共享号池 UI**：`AccountPoolSection` 区分首选账号与当前使用账号，按线路能力提供轮换、设为主账号、清除冷却等操作。账号与模型冷却共用时间格式；账号协议选择器在信息行末尾。
- **详情控件**：`ModelChecklist` 与 `ContextWindowEditor` 共用模型品牌映射。`DetailHint` 显式渲染帮助图标，不在渲染后移动 DOM 节点。重要错误保留在原操作旁。
- **全栈三语国际化（`zh` / `en` / `ru`）**：
  - 客户端以 `LocaleNamespaceMap` 为主界面、共享模型清单及线路注册强类型文案；
  - 客户端通过 `installHostLocaleMirror` 把当前激活语言同步到宿主 `POST /api/dsh-multi-provider/i18n/locale`，使宿主侧的线路显示名、号池报错、登录引导与限流文案同步支持三种语言。

---

## 6. DSH 兼容边界

当前兼容目标是桌面版 DSH `@deepseek-ai/dsh` `0.3.0-rc.5` 与 Web UI 版 `0.4.0-alpha.1`。`package.json` 不声明 `engines.dsh`，DSH 各包的 `peerDependencies` 统一写成 `*`（表示由宿主提供），不维护版本白名单，也不为旧代际新增分支。

仍然保留的结构归一化层有三处，改版本敏感代码时要知道它们在做什么：

1. **消息与工具结果模型（`llm-compat.ts`）**：DSH 以独立的 `role: 'tool'` 消息交付工具结果；所有 mapper 读同一套内部 `Message` 词汇。`normalizeGenerateOptions` 在 adapter 边界做一次转换，不按运行时版本分支。
2. **可选服务的结构探测（`settings-compat.ts` / `credentials-compat.ts`）**：按结构探测可选 settings / credentials 服务，缺失时使用本地 JSON 或平台密钥环；这不代表旧版本支持声明。
3. **中段系统消息与图片请求目标（`llm-compat.ts` / `request-images.ts`）**：一条 `system` 消息可带多个文本块，也会在历史中段增量注入。所有 mapper 统一走四个 helper——`extractSystemText` 按 `\n\n` 拼接文本块，`leadingSystemEndIndex` 只认前导连续 system，`midConversationSystemToUserMessage` 把中段的转成原位 `user` + `<system-reminder>` 回合，`formatMidConversationSystemReminder` 负责包裹与转义。折叠中段 system 会改写缓存前缀的头部，因此除前导那一段外一律不动位置。图片请求目标只使用当前的 `width` / `height` / `maxImageBytes` / `imageTargetBytes`。

新增或扩展线路前按 `.dsh/skills/add-subscription-line/SKILL.md` 的接缝清单推进；改动版本敏感接缝时只在上述归一化层里动手。

---

## 7. 开发、验证与发版流程

### 常用命令

```sh
# 1. 类型检查（宿主工程 + 客户端工程 + test/tsconfig.json）
npm run typecheck

# 改动公共类型或依赖后，用 --force 绕开增量 tsbuildinfo 缓存做一次全量重编
npx tsc -b --force && npx tsc -p test/tsconfig.json --noEmit

# 2. 运行全量离线测试套件（Vitest）
npm test

# 3. 构建 ESM 宿主产物与浏览器 CJS bundle
npm run build

# 4. 校验 npm 发布包内容清单与体积
npm pack --dry-run
```

### 测试与构建注意事项

- **离线可重复测试**：所有单元测试（`test/*.test.ts`）基于本地 mock 与脱敏 fixture，绝不依赖真实账号凭据或公网连接；浏览器 DOM 测试在文件顶部声明 `// @vitest-environment jsdom`。
- **并发与超时配置**：`vitest.config.ts` 把 `maxWorkers` 设为 `4`、`testTimeout` 设为 `60s`，因为 Windows DPAPI 存储用例会真实拉起 `powershell.exe` 子进程，盲目调高并发或压低超时会带来跨用例假阳性。
- **严禁 UTF-8 BOM**：`test/package-integrity.test.ts` 会扫描 `package.json`、源码与核心文档，确保不含 BOM 字节头，并校验 `src/compat.ts` 的 `PLUGIN_VERSION` 与 `package.json` 的 `version` 一致。
- **发版前清理陈旧产物**：`tsc -b` 与 `tsdown` 默认增量输出到 `lib/`，已删除源码残留的 `.d.ts` 会留在原处。正式发布前按 `.dsh/skills/release-plugin/SKILL.md` 做干净构建核对，严禁对可能含目录联接（junction / symlink）的树执行盲目递归删除。

### MOSSBRIDGE 动态目录

`src/host/relayone/catalog-manager.ts` 把本地快照恢复与网络刷新分离。快照名含 Key 的 SHA-256 指纹；`model-catalog.ts` 合并 live 可用性与公开协议/分组元数据。adapter 在 `prepareCall` 绑定同一次目录解析出的模型与协议，避免选择器和请求使用不同目录。

### Composio Arena（`composio`）多模型桥接

`src/host/composio/` 直接继承 `LlmAdapter`。主机通过账号池、设置存储和通用路由表接线；`arena-client.ts` 用加密保存的 Dashboard 会话调用 `/api/arena`，解析 SSE 文本与 usage，按 DSH 不重叠语义归一化；`mapper.ts` 做确定性文本/图片投影（图片位置标记、按序文件、1.1 倍码点加每图 1,600 tokens 的本地估算与最小 4,416 上下文），`adapter.ts` 解析 DSH 图片附件、只发送新增内容、持久化完整协议是否已注入，对未声明或畸形工具回复在同一会话内有界纠正并合并拒绝轮次用量，且只合成 text/usage/finish 输出块、不广告 `defaultMaxTokens`。`model-catalog.ts` 声明 Dashboard 当前可用的 13 个 Arena 模型、各自推理档位与逐模型图片能力（仅 DeepSeek V4 Pro 为纯文本）；`model-facts-data.ts` 的 unknown 行保留合成 id 但不继承全局 tier。Composio 主包字典仅 zh/en，俄语由独立语言包注册一次；客户端复用共享账号池与 API-key 卡片和 Hub 描述表。
