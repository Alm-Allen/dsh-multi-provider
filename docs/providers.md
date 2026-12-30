# 供应线路完整指南与接口参考

本文档详细记录 `@alm-allen/dsh-multi-provider` 接入的全部 **30 条供应线路**（Provider）的鉴权方式、协议细节、模型目录策略、多模态输入与思考档位映射、验证边界以及宿主 HTTP 路由表。

> 跨线路共用的号池调度、存储后端（`poolStorage`）、统一网络代理与环境变量详见 [部署配置与安全参考](configuration.md)。

---

## 目录

1. [线路总览与合规提示](#1-线路总览与合规提示)
2. [本机登录态收编（Adopt）](#2-本机登录态收编adopt)
3. [Codex（ChatGPT 订阅）：`codex-chatgpt`](#3-codexchatgpt-订阅codex-chatgpt)
4. [Claude（订阅）：`claude-subscription`](#4-claude订阅claude-subscription)
5. [Kimi Code：`kimi-code`](#5-kimi-codekimi-code)
6. [MiniMax Code（编程订阅）：`minimax-code`](#6-minimax-code编程订阅minimax-code)
7. [Command Code：`command-code`](#7-command-codecommand-code)
8. [GLM（ZCode 账号）：`glm-coding-plan`](#8-glmzcode-账号glm-coding-plan)
9. [Step Code（Step Plan 订阅）：`step-code`](#9-step-codestep-plan-订阅step-code)
10. [Cline Pass：`cline-pass`](#10-cline-passcline-pass)
11. [Qoder（订阅）：`qoder`](#11-qoder订阅qoder)
12. [OpenDesign：`opendesign`](#12-opendesignopendesign)
13. [WorkBuddy（CodeBuddy 订阅）：`workbuddy-subscription`](#13-workbuddycodebuddy-订阅workbuddy-subscription)
14. [Ollama：`ollama`](#14-ollamaollama)
15. [Qwen Token Plan（千问）：`qianwen-token-plan`](#15-qwen-token-plan千问qianwen-token-plan)
16. [MOSSBRIDGE：`relayone`](#16-mossbridgerelayone)
17. [Claude API：`claude-api`](#17-claude-apiclaude-api)
18. [OpenCode Go（订阅）：`opencode-go`](#18-opencode-go订阅opencode-go)
19. [GitHub Copilot（订阅）：`copilot`](#19-github-copilot订阅copilot)
20. [火山方舟（Ark 套餐）：`volcengine-ark`](#20-火山方舟ark-套餐volcengine-ark)
21. [千帆 Token Plan（百度）：`qianfan-token-plan`](#21-千帆-token-plan百度qianfan-token-plan)
22. [LongCat：`longcat`](#22-longcatlongcat)
23. [小米 MiMo Token Plan：`xiaomi-mimo`](#23-小米-mimo-token-planxiaomi-mimo)
24. [腾讯 TokenHub（Token Plan）：`tencent-tokenhub`](#24-腾讯-tokenhubtoken-plan-tencent-tokenhub)
25. [阿里云百炼（Token Plan）：`alibaba-token-plan`](#25-阿里云百炼token-plan-alibaba-token-plan)
26. [OpenCode Zen：`opencode-zen`](#26-opencode-zenopencode-zen)
27. [ChatGPT API：`chatgpt-api`](#27-chatgpt-apichatgpt-api)
28. [Grok：`grok`](#28-grokgrok)
29. [Sub2API：`sub2api`](#29-sub2apisub2api)
30. [华为云 CodeArts（码道）：`codearts`](#30-华为云-codearts码道codearts)
31. [Vercel Token Pass：`vercel-token-pass`](#31-vercel-token-passvercel-token-pass)

---

## 1. 线路总览与合规提示

每条线路独立注册 DSH `LlmAdapter`、独立维护凭据/账号池（按线路能力）与模型偏好、独立挂载宿主路由与设置卡；单条线路的登录异常、额度耗尽或上游故障**不会**波及其余线路。

**显示名与请求值**：下文的模型 ID 和思考档位按接口原值书写。例如，界面中的 `GPT-6.3-Astra` 和 `Xhigh` 对应 `gpt-6.3-astra` 和 `xhigh`。插件只调整显示名的大小写，保留供应商提供的短名、版本号、日期和分隔符。在设置页悬停模型行可核对原始 ID；手写配置时请使用原始值，不要从显示名反推 ID。

| Provider ID | 界面名称（中文） | 上游协议 | 登录 / 凭据方式 | 模型目录来源 | 路由前缀 |
| --- | --- | --- | --- | --- | --- |
| `codex-chatgpt` | Codex（ChatGPT 订阅） | OpenAI Responses / Responses Lite | 浏览器 OAuth（`localhost:1455`）/ 设备码 / 只读导入 Codex CLI | 实时 `/backend-api/codex/models` + 随包兜底 | `/api/dsh-multi-provider` |
| `claude-subscription` | Claude（订阅） | Anthropic Messages | PKCE 手动粘贴 `<code#state>` / loopback 回调 / 只读收编 Claude Code | 实时 `/v1/models` + 随包能力表 | `/claude/api` |
| `kimi-code` | Kimi Code | OpenAI Chat Completions（可选 Anthropic Messages） | RFC 8628 设备码（`auth.kimi.com` / `.ai`）/ 套餐 API Key | 实时 `/v1/models` + 随包兜底 | `/kimi-code/api` |
| `minimax-code` | MiniMax Code（编程订阅） | Anthropic Messages | 复用/导入桌面端 `auth.json` 或 RFC 8628 设备码 | 随包硬编码目录（6 款模型，含 `DeepSeek-Flash`） | `/minimax-code/api` |
| `command-code` | Command Code | Anthropic Messages（`claude-*`）/ OpenAI Chat Completions（其余） | 浏览器 loopback OAuth（`127.0.0.1:5959+`）或粘贴 API Key | 实时 `/provider/v1/models` + 官方 109 条能力表 | `/command-code/api` |
| `glm-coding-plan` | GLM（ZCode 账号） | Anthropic Messages（Coding Plan 端点） | ZCode 浏览器轮询 OAuth / 手工粘贴 / 只读导入 ZCode | 随包目录（转录自官方 `zcode-builtin.json`） | `/glm-coding-plan/api` |
| `step-code` | Step Code（Step Plan 订阅） | OpenAI Chat Completions | 云端轮询浏览器授权 / Platform API Key / 只读导入 `stepcode` | 纯实时运行时发现 | `/step-code/api` |
| `cline-pass` | Cline Pass | OpenAI Chat Completions | WorkOS 设备码 OAuth（自动续期）/ API Key 兼容回退 | 随包兜底 + `recommended-models` / models.dev / 网关目录 | `/cline-pass/api` |
| `qoder` | Qoder（订阅） | Qoder 自有（COSY 签名 + 信封 SSE） | 浏览器设备流（全球区 / 中国站） | 实时 COSY 签名发现 + 随包能力兜底表 | `/qoder/api` |
| `opendesign` | OpenDesign | OpenAI Chat Completions | AMR 浏览器设备授权（签发控制 Key + 运行时 Key）/ 粘贴 API Key | 随包 47 模型表 + AMR 控制面与实时 `/v1/models` | `/opendesign/api` |
| `workbuddy-subscription` | WorkBuddy（CodeBuddy 订阅） | OpenAI `/v2/chat/completions`；国区 Claude 走 `/v1/messages` | 浏览器轮询授权 / 只读采纳 CodeBuddy 桌面端登录态 | 实时 `/v3/config` + 本地快照与随包兜底 | `/workbuddy/api` |
| `ollama` | Ollama | Ollama Native `/api/chat` + OpenAI `/v1/chat/completions` | 粘贴 Ollama Cloud API Key | 实时 `/api/tags` + `/api/show` 按模型元数据探测 | `/ollama/api` |
| `qianwen-token-plan` | Qwen Token Plan（千问） | OpenAI Chat Completions | 单个 Token Plan 专属 API Key，系统加密存储；无账号池 | 官方个人版/团队版 24 个文本与视觉理解模型静态能力表 | `/qianwen-token-plan/api` |
| `relayone` | MOSSBRIDGE | Responses / Chat / Anthropic Messages | 多 API Key 存储 + 手动切换，系统加密存储 | 当前 Key live listing + 分组/端点元数据 + 凭据隔离快照 | `/relayone/api` |
| `claude-api` | Claude API | Anthropic Messages（官方 Claude Code 形态） | 加密账号池；每账号独立 API Key + 端点，主备/轮询/粘性调度 | 主账号 live listing + 随包能力表 + 凭据隔离快照 | `/claude-api/api` |
| `copilot` | GitHub Copilot（订阅） | OpenAI Chat Completions | GitHub 设备码 OAuth（Copilot 编辑器同款 OAuth App）+ 会话令牌换取 | 实时 `api.githubcopilot.com/models` + 落盘快照 + 随包兜底 | `/copilot/api` |
| `volcengine-ark` | 火山方舟（Ark 套餐） | OpenAI Chat Completions | 套餐专属推理 Key；账号 AccessKey ID/Secret 仅用于签名查询套餐窗口 | 随包套餐目录（Coding/Agent 两套端点） | `/volcengine-ark/api` |
| `qianfan-token-plan` | 千帆 Token Plan（百度） | OpenAI Chat Completions | 套餐专属 API Key（个人版 / 企业版） | 随包 14 模型表（套餐无 listing） | `/qianfan-token-plan/api` |
| `longcat` | LongCat | OpenAI Chat Completions | 单一 API Key | 实时 `/models` + 落盘快照 + 随包兜底 | `/longcat/api` |
| `xiaomi-mimo` | Xiaomi MiMo Token Plan（小米） | OpenAI Chat Completions | Token Plan API Key（三区域站点） | 随包区域模型表 | `/xiaomi-mimo/api` |
| `tencent-tokenhub` | 腾讯 TokenHub（Token Plan） | OpenAI Chat Completions | 套餐 Key `sk-tp-`；额度可选账号 SecretId/SecretKey | 随包双站模型表（中国 / 全球） | `/tencent-tokenhub/api` |
| `alibaba-token-plan` | 阿里云百炼（Token Plan） | OpenAI Chat Completions | 套餐 Key `sk-sp-`；额度可选账号 AccessKey | 随包三部署模型表 | `/alibaba-token-plan/api` |
| `opencode-zen` | OpenCode Zen | OpenAI Chat / Responses + Anthropic Messages | 可无凭据（免费模型免 Key）；付费模型用 Key | 实时公开 `/models` + 落盘快照 | `/opencode-zen/api` |
| `chatgpt-api` | ChatGPT API | OpenAI Responses | 加密账号池；每账号独立 API Key + Base URL，主备/轮询/粘性调度 | 实时 `/v1/models` + 凭据/端点隔离快照 + 随包兜底 | `/chatgpt-api/api` |
| `grok` | Grok | OpenAI Chat Completions / Responses | Grok Build 设备码 OAuth / 只读导入 `~/.grok/auth.json` / xAI API Key；多账号池 | 实时 `/v1/models` + 落盘快照 + 随包 Grok 4.6/4.5 | `/grok/api` |
| `sub2api` | Sub2API | Responses / Anthropic Messages / Gemini / Chat Completions（默认按模型自动选择） | 自托管 Base URL + API Key；加密账号池 | 当前 Key 实时 `/v1/models`（OpenAI / Anthropic / Gemini 三形状）+ 账号隔离快照 | `/sub2api/api` |
| `opencode-go` | OpenCode Go（订阅） | 按目录逐模型：Chat Completions / Responses / Messages / Gemini generateContent | OpenCode Console API Key（可多个），独立账号池；`OPENCODE_API_KEY` 作为既有安装的单账号投影 | 当前账号 live `/v1/models` + 按账号隔离快照 | `/opencode-go/api` |
| `vercel-token-pass` | Vercel Token Pass | OpenAI Chat Completions | 单个 Vercel AI Gateway API Key（主机加密存储，无账号池） | 公开 AI Gateway `/v1/models` 的 Token Pass featured 模型 + 本地快照 + 随包 8 条兜底 | `/vercel-token-pass/api` |

> **合规与风险声明**：
> - `claude-subscription` 使用订阅 OAuth 凭据模拟客户端身份转发请求，与 Anthropic 现行服务条款冲突，未获官方授权，存在账号受限或封禁风险。
> - `copilot` 以 Copilot 编辑器同款 OAuth App 的设备码换取订阅令牌，并发送官方 CLI 的客户端标识头转发请求；这不是 GitHub 公开的第三方接入方式，存在账号受限风险。
> - `workbuddy-subscription`、`qoder` 等线路依赖非公开或逆向协议契约，上游可能随时收紧渠道校验或风控策略。
> - `step-code` 的额度查询使用非公开开发者中心接口（与模型请求完全隔离，失败不影响对话）。
> 请在使用前自行评估账号与合规风险。

### 云端压缩阈值

在「代理」中打开 MOSSBRIDGE、Sub2API、Codex 或 ChatGPT API 的「模型」页，在上下文窗口上方设置「云端压缩阈值」。每条线路独立保存，接受 1 到 100 的整数百分比。例如，窗口设为 500K、阈值设为 80% 时，触发点为 400K tokens。设为 100% 时没有提前量，可能先触发上游的窗口限制。

- MOSSBRIDGE 和 Sub2API 仅在支持远程压缩的 GPT 或 Codex Responses 请求上生效。默认 80%。
- Codex 默认为自动，取目录指定的 `auto_compact_token_limit` 和窗口 80% 中的较小值。手动保存百分比会覆盖目录阈值，点击「恢复默认」恢复自动判断。
- ChatGPT API 仅在模型支持并开启「服务端压缩」时生效。默认 80%，`compact_threshold` 仍限制在 1,000 到 10,000,000 tokens。关闭开关会保留已保存的比例。

配置字段 `compactionThresholdPercent` 通过各自的设置接口更新。省略时保持原值，传 `null` 恢复默认。

### 手动压缩与回退

- 通过 DSH 面板或 `/compact` 手动压缩时，DSH 先选取可压缩的历史。当前模型与摘要请求的线路和模型一致，且支持云端压缩时，插件直接请求压缩，忽略百分比阈值。没有可压缩历史、会话忙碌或已取消时由 DSH 处理。独立配置的其他摘要模型继续按 DSH 设置执行。
- MOSSBRIDGE、Sub2API 和 Codex 使用与自动压缩相同的 Responses `compaction_trigger` 协议。手动请求沿用同一会话和模型的主请求输出上限及推理档位，重启后可从 DSH 请求头恢复配置。若 DSH 根据剩余窗口下调本次输出上限，插件遵守较低值。ChatGPT API 开启服务端压缩时使用 `POST /v1/responses/compact`，仅传该端点支持的模型、历史和指令。
- 成功时只请求一次云端压缩。插件把简短的完成状态和本次用量交给 DSH，由 DSH 校验压缩前后的长度并提交。上游拒绝压缩或未返回有效检查点时，保留原指令与摘要输出上限，交回 DSH 生成文本摘要。
- 压缩与回退沿用可用的会话缓存键、系统提示、工具定义和历史前缀。Sub2API 继续使用同一 `x-session-affinity`，Codex 优先选取本会话上一次使用且仍可用的账号。切换账号、截短超长输入或缓存过期都可能导致缓存未命中。
- 只有 DSH 写入对应的 `compact-checkpoint` 后，插件才将加密检查点写入 `$DSH_HOME/storages/dsh-multi-provider-manual-compaction.json`，最多保留 32 项。ChatGPT API 如同时返回需保留的用户输入项，完整结果只在内存中回放。
- 仅在会话、检查点、线路、模型和凭据范围匹配时回放。检查点缺失、切换到不兼容的线路或账号、关闭压缩或上游明确拒绝回放时，插件从 DSH 会话事件恢复被替换的历史。恢复后输入可能变长，压力或溢出仍由 DSH 处理。
- 自动压缩在下一次主请求发送前判断，优先参考上次服务端输入计数和本次增量。DSH 面板的占用估算可能不同。ChatGPT API 由服务端判断。

### 远程压缩提示

自动压缩成功后，聊天区显示「上下文已压缩」以及线路和模型。手动压缩使用 DSH 自带的完成提示。插件不提供摘要预览，不摘录对话，也不为提示额外调用模型。

---

## 2. 本机登录态收编（Adopt）

多条线路支持一键导入本机已安装的官方 CLI 或桌面客户端登录态，免去重复授权：

| 线路 | 探测路径 | 续期与写回策略 |
| --- | --- | --- |
| `codex-chatgpt` | `$CODEX_HOME/auth.json`（默认 `~/.codex/auth.json`） | **只读快照，永不刷新**；绝不写入或删除 CLI 文件 |
| `claude-subscription` | `$CLAUDE_CONFIG_DIR/.credentials.json`（默认 `~/.claude/.credentials.json`） | **只读快照，永不刷新**；绝不写入或删除 Claude Code 文件 |
| `minimax-code` | `~/.minimax/auth/<buildEnv>/<region>/mcode-public/auth.json` | 有效期内只读复用；临期（5 分钟内）通过临时文件 + `rename` 原子写回，不碰 `auth.lock`，登出绝不删除桌面凭据 |
| `glm-coding-plan` | `~/.zcode/v2/credentials.json`（`ZCODE_DATA_BASE_DIR` 可覆盖） | **只读导入**并走同一兑换链换取 Coding Plan Key（设置 `ZCODE_CREDENTIAL_SECRET` 时无法推导密钥，回落浏览器登录） |
| `step-code` | `~/.stepcode/auth.json` | **只读导入**，不修改原文件 |
| `workbuddy-subscription` | CodeBuddy 桌面端认证目录（`CODEBUDDY_AUTH_DIR` / `WORKBUDDY_CONFIG_DIR` 可覆盖） | **只读采纳**，桌面账号只能隐藏、绝不删除 |
| `grok` | `~/.grok/auth.json`（`GROK_AUTH_PATH` 可覆盖） | **只读导入**：令牌刷新后只写本插件存储，不回写官方文件 |

**为什么 Codex CLI 与 Claude Code 的导入快照永不刷新？**
这两家的 `refresh_token` 采用单次轮换（rotation），官方 CLI 会在原地刷新自己的凭据文件。若插件与官方 CLI 跨进程各自刷新同一枚令牌，后刷新的一方会触发作废，导致用户被踢出官方 CLI。因此：
- 打开设置页时只做 `stat` 检查文件是否存在，**点击导入前绝不读取令牌内容**；
- 导入行在快照过期后自动退出号池调度，回官方 CLI 重新登录后再点一次导入即可原地更新；
- 点击「停止导入 / 停止收编」只清理插件侧保存的快照，原客户端文件逐字节不变。

---

## 3. Codex（ChatGPT 订阅）：`codex-chatgpt`

- **登录方式**：
  - 浏览器 OAuth（PKCE S256，一次性监听 `http://localhost:1455/auth/callback`，5 分钟超时）；
  - 设备码登录（无本地浏览器或远程主机场景）；
  - 只读导入本机 Codex CLI 登录态。
- **上游固定端点**（无自定义 baseURL 覆盖，保障凭据边界）：
  - OAuth 令牌：`https://auth.openai.com/oauth/token`
  - 模型响应：`https://chatgpt.com/backend-api/codex/responses`（携带 `openai-beta: responses=experimental`）
  - 搜索：`https://chatgpt.com/backend-api/codex/alpha/search`（可在设置页切换为 DSH 搜索后端）
  - 额度：`https://chatgpt.com/backend-api/wham/usage`（含 Codex、Code Review 窗口、Credits 与 Reset Credits）
- **输入框下沿额度**：选用 ChatGPT 订阅模型时，输入框下方的居中统计栏在上下文占用右侧显示 Lucide Coins 图标和 5 小时剩余百分比（如 `64%`）。取窗口时长最短的一档，按 `100 - usedPercent` 计算；悬停的 DSH 原生 Tooltip 同时列出 5 小时与每周的剩余百分比，点击可强制刷新。页面可见时每 60 秒读取一次 `/status`，`quotaRefreshing` 的应答会短间隔跟进，刷新中保留上一次的读数。
- **请求压缩**：官方 Codex 后端的大 JSON POST 使用 zstd 并移除手工 `Content-Length`，小请求与 WebSocket 不压缩；失败或编码被拒后同账号原文重发一次并按端点暂停压缩 30 分钟。`DSH_CODEX_REQUEST_COMPRESSION=0` 可关闭。
- **协议与参数对齐官方 Codex CLI**：
  - 支持标准 Responses 与 `Responses Lite`（按模型目录声明自动切换 `additional_tools` 等请求形状）；
  - 多轮会话携带稳定的 `prompt_cache_key`，并在上游下发 `x-codex-turn-state` 时回传续接；基础指令是 `input` 内的 developer 消息，标准和 Lite 请求均按实际基础指令与工具声明协调并发冷前缀；
  - 推理摘要默认 `auto`（未设置过偏好时；显式 `null` 仍表示跟随 provider，选 `none` 关闭）。支持摘要的模型才发送 `reasoning.summary: 'auto'`；网关以 400/422 明确拒绝该字段时，只去掉 `summary` 重试一次，并把拒绝范围按 URL、Key 与模型记住，避免每轮重复失败；
  - 输出详细程度默认按目录声明发 `low`（仅对声明 `supportsOutputVerbosity` 的模型发送）；
  - **原生 remote-v2 上下文压缩**：按[云端压缩阈值](#云端压缩阈值)（默认跟随模型目录，最高为窗口 80%）在正常回合前发送 `compaction_trigger`，将加密检查点随助手消息的 `replayState` 持久化并用于后续请求。收到 HTTP 400、404、405 或 422 等明确拒绝后，本次运行停用 Codex 远程压缩，恢复原文并保留 DSH 回退。设 `DSH_CODEX_REMOTE_COMPACTION=0` 可整体关闭。界面显示[压缩完成提示](#远程压缩提示)。
    - 窗口与告知 DSH 的一致：设置页的模型上下文窗口覆盖同时决定原生压缩点，占用显示与实际压缩用同一个窗口；
    - 用量以服务端计数为准：每次回答随 `replayState` 记下服务端报告的 `input_tokens` 与本地对同一请求的估算，下一次请求按「上次服务端计数 + 估算增量」判断是否到达阈值（与官方客户端口径一致）；刚压缩后的回答不记录（其请求保留了后续请求不再发送的回合尾部）；没有这条记录时（首个请求、压缩后第一个请求、换模型、旧会话）退回整体估算；
  - **WebSocket 增量传输**（默认开启）：主回合请求走官方 Responses WebSocket，同一对话续接只发新增条目并带 `previous_response_id`；连接满 50 分钟在请求间换新连接，连接失败在当前会话回退 HTTP，设置页可关闭，`DSH_CODEX_WEBSOCKET=0/1` 可覆盖。
  - **Codex CLI 客户端版本自动同步**：默认上报 `0.177.4`，后台每日读取 npm latest 只采纳已核验版本，空闲 5 分钟后切换；`DSH_CODEX_CLIENT_VERSION` 可固定。
  - **不发送 `max_output_tokens`**（订阅端点在多款模型上对显式 `max_output_tokens` 返回 400）；模型最大输出只在本地作为 DSH 上下文压缩的输出预留（`defaultMaxTokens`）。GPT 路由统一按最多 32,768 预留，非 GPT 路由沿用声明值；用户显式请求的 `maxTokens` 仍然优先；
  - 单次请求图片内联负载默认上限 **2 MiB**，可在设置页按 MiB 调整；部署环境变量 `DSH_CODEX_MAX_IMAGE_BYTES` 仍优先覆盖。超限时按最旧优先替换为可见文字占位，并记住已省略的图片，在后续请求中保持省略以保护前缀缓存；裁剪到低水位时仍会保留最新一张自身未超过上限的图片；请求前会按 GPT 高细节档把图片缩到长边不超过 2048、图块不超过 2500 个（32 px 一块），单张图片本身就超过上限时再向附件存储要一份按字节缩小的请求版本（约占上限一半），存储无法生成时仍按原规则占位。
- **随包兜底模型表**：
  - GPT-6 家族：`gpt-6.3-astra`、`gpt-6.2-astra`、`gpt-6.2-sol`、`gpt-6.1-sol`、`gpt-6.1-terra` 默认窗口 **500K**；`gpt-6-astra`、`gpt-6-sol`、`gpt-6-luna` 默认 272K，最高可覆盖至 **872K**；档位 `low`/`medium`/`high`/`xhigh`/`max`，历史 `none`/`minimal` 自动折算为 `low`；
  - GPT-5.6 及更早家族：`gpt-5.6-sol`、`gpt-5.6-terra`、`gpt-5.6-luna`、`gpt-5.5`、`gpt-5.4`、`gpt-5.4-mini`、`gpt-5.3-codex-spark`（最高可覆盖至 **1M**）；
  - 实际可选模型以账号实时 `/backend-api/codex/models` 返回清单为准，本地持久化目录快照加速冷启动。

### 宿主路由（`/api/dsh-multi-provider`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/status` | 账号（脱敏）、连接状态、额度、抓取后端状态及本机 Codex CLI 文件存在性 |
| `GET` | `/hub/overview` | 主导航「代理」总览页的线路只读摘要 |
| `GET` | `/proxy` | 读取各线路当前生效的代理与自动检测结果 |
| `POST` | `/i18n/locale` | 客户端向宿主同步当前界面语言（`zh` / `en` / `ru`） |
| `POST` | `/login/start` | 启动浏览器回调 OAuth 登录 |
| `POST` | `/login/device/start` | 启动设备码登录，返回 `userCode` 与校验链接 |
| `GET` | `/login/events?loginId=...` | SSE 订阅登录进度 |
| `POST` | `/login/cancel` | 取消进行中的登录 |
| `POST` | `/adopt` / `/adopt/disable` | 导入或清除本机 Codex CLI 登录快照 |
| `POST` | `/accounts` | 号池操作（设为主账号、别名、冷却清理、轮换策略等） |
| `POST` | `/storage` | 切换全局号池存储后端（`keyring` / `credentials`） |
| `POST` | `/logout` | 注销并清理凭据与额度缓存 |
| `POST` | `/token/refresh` | 手动刷新访问令牌 |
| `POST` | `/quota/refresh` | 强制刷新订阅额度（遵守 15s 节流与 `Retry-After`） |
| `POST` | `/quota/reset-credit/use` | 使用一次可用的额度重置卡（Reset Credit） |
| `POST` | `/connection/test` | 测试当前账号连接 |
| `POST` | `/preferences/update` | 更新代理、搜索来源、模型勾选与窗口覆盖等偏好 |

---

## 4. Claude（订阅）：`claude-subscription`

- **鉴权与客户端身份**：
  - 使用 Claude Pro / Max 订阅 OAuth 令牌访问 `POST https://api.anthropic.com/v1/messages?beta=true`（`Authorization: Bearer <token>`，严格省略 `x-api-key`）；
  - 使用第一方 Messages 形态：共享 Claude Code 版本与 cch 种子、5 个第一方头、含 cch 的计费块、metadata/diagnostics、OAuth 第一方 beta 和有序 system/cache_control；连接探测也走同一签名接缝。OAuth 授权默认入口为 `https://claude.com/cai/oauth/authorize`；
  - OAuth PKCE 的 `state` 与 `code_verifier` 独立随机生成，支持**手动粘贴 `<code#state>`**（默认）与 **loopback 自动探测端口回调**两种模式；单次授权通过 CAS 防重兑换。
- **请求压缩**：最终签名后的 `POST https://api.anthropic.com/v1/messages` 大 JSON 用 gzip 并移除手工 `Content-Length`；未压缩时原文发送，编码被拒后同账号原文重发一次并暂停压缩 30 分钟。`DSH_CLAUDE_REQUEST_COMPRESSION=0` 可关闭。
- **模型能力与思考模式**：
  - 随包内置 20 条 Claude 模型记录，包含 Opus 5.6、Sonnet 5.6 和保留的两条 Sonnet 4.5。两款 5.6 未指定思考档位时沿用服务端默认值，不强制设为 `high`；默认选模不变。账号实际可用的模型以 `GET /v1/models` 为准；
  - 本地预检 `minCliVersion`（如 Opus 5.5 要求 `>= 2.1.280`，插件默认申报版本高于表内全部门槛，亦可用 `DSH_CLAUDE_CLI_VERSION` 覆盖）；
  - 四档思考形态按模型精确匹配：`mid-convo`（adaptive + `block_binding: drop_block` + `output_config.effort`）、`adaptive`（绑定前缀模型自动附带 `block_binding: drop_block`）、`budget`（`budget_tokens`，为正文至少预留 1024 token）、`none`；带签名的 `thinking` / `redacted_thinking` 块原样回放；
  - 支持合法位置的会话中途原生 `role: 'system'` 消息；单图 5 MiB base64 防线与整请求 8 MiB 图片预算独立执行；
  - **提示缓存 TTL** 可选「跟随官方（1h）/ 1 小时 / 5 分钟」；快速模式与 cache-keepalive 是两个独立、默认关闭的开关。开启后者时仅 1h 主请求携带 cache-keepalive beta，并可按上一响应的 request-id 调用 cache_touch；touch 固定产生该响应的账号。
  - 官方 context_management、尾部 assistant 防护、thinking-token-count 摘除重试与按账号+模型的 7 天能力记忆均已接入；压缩请求跟随会话最近主轮次 effort。cache_touch 的真实订阅直连效果尚未验证。
- **额度与换号约束**：
  - 合并 `GET /api/oauth/usage`（0–100 百分比）与 `/v1/messages` 响应头（0–1 分数）双源额度；
  - 仅在凭据失效或账号级限流时换号（最多 3 次），全局过载/5xx 不换号，**一旦已产生流式输出绝不中途换号**。

### 宿主路由（`/claude/api`）

`GET /status` · `POST /login` · `GET /login/status` · `POST /login/cancel` · `POST /login/input` · `POST /adopt` · `POST /adopt/disable` · `GET|POST /quota` · `GET|POST /models` · `GET|POST /settings` · `POST /catalog/refresh` · `POST /connection/test` · `POST /accounts` · `POST /logout`

---

## 5. Kimi Code：`kimi-code`

- **鉴权与区域**：
  - 专用于 **Kimi Code 订阅**（`https://api.kimi.com/coding/v1`，与 Moonshot 按量开放平台互不通用）；
  - 采用 **RFC 8628 设备码登录**（默认中国大陆 `auth.kimi.com` / `api.kimi.com`；国际区可通过 `DSH_KIMI_CODE_OAUTH_HOST=https://auth.kimi.ai` 与 `DSH_KIMI_CODE_BASE_URL=https://api.kimi.ai/coding` 切换）；
  - 访问令牌提前续期、并发单飞；重新登录操作严格校验账号身份一致性，防止浏览器串号覆盖。
  - 也可在账号卡点 **API Key 登录**，粘贴 Kimi Code 控制台创建的会员 API Key（`POST /kimi-code/api/login/api-key`）：先用 `GET /v1/models` 验证（首选区域 401 时再试另一区域），通过后加密入池；Key 不刷新、不过期，按摘要去重，失效后在该行「重新登录」粘贴新 Key 即可原位替换。Moonshot 开放平台的 Key 不可用。
- **模型、思考与协议特性**：
  - 覆盖 `k3`、`k3-256k`、`kimi-for-coding`、`kimi-for-coding-highspeed`、`k3.1-pro`、`k3.1-pro-highspeed`，实时以 `GET /v1/models` 为准；默认走 OpenAI Chat Completions，实时目录声明支持时可走 Anthropic Messages（携带 `clear_thinking_20251015` 与尾部可缓存块 `ephemeral` 断点）；
  - 严格遵循 K3 规范：思考档位仅发模型声明集合（`low` / `high` / `max`；`k3.1-pro` 系列强制开启思考），开启思考时历史 assistant 消息必带 `reasoning_content`，不发 `temperature`，`stop` 裁剪至 ≤5 条且每条 ≤32 字节；
  - 支持 `k3` 消息级动态工具声明（`dynamically_loaded_tools`），并在工具调用批次未闭合前自动缓冲中途插入的系统/用户消息，杜绝工具结果乱序 400；
  - 消息级动态工具声明与本请求顶层声明同名时只保留顶层那一条（上游对重复名字直接回 400），载体消息的文字照旧保留；
  - 历史 assistant 回合的思考只在由当前线路 + 当前模型产出时才回放：别的模型/线路的思考在 OpenAI 面写成空 `reasoning_content`，在 Anthropic 面换成一句 `Reasoning from another model was omitted after the model switch.` 的 `thinking` 块；
  - 支持视频输入（`k3`、`kimi-for-coding`、`k3.1-pro` 系列）；
  - **粘性双水位内联图片预算**：默认 20 MiB 高水位 / 10 MiB 低水位（`DSH_KIMI_CODE_MAX_IMAGE_BYTES` 可覆盖），只计量实际发送的 base64 字节；OpenAI 协议下成功上传的 `ms://` 图片引用不占该预算，上传失败回退为内联时重新计量。已淘汰旧图持久化记录，避免后续轮次反复重算打断前缀缓存；
  - **请求体守卫与自动压缩衔接**：1M 档模型默认上限 **24 MiB**、256K 档默认 **2 MiB**（`DSH_KIMI_CODE_MAX_BODY_BYTES` 可覆盖），超限抛出 `CONTEXT_WINDOW_EXCEEDED` 交由 DSH 自动压缩重试；另支持 `DSH_KIMI_CODE_BYTES_PER_TOKEN` 提前压缩折算；
  - **缓存策略**：线路声明约 25 分钟的前缀缓存存活窗口，冷启动只做 in-flight 协调；账号亲和、warm 跳过与提示都受 `promptCacheOverrides` 门控。默认开启的 `kimiSpeedAffinity` 只对 Kimi Code `k3.1-pro` 的 OpenAI wire 主请求按账号历史采样选择较快的 `prompt_cache_key`，正常回复复验，不额外测速；默认开启的 `cacheWaitWarmup` 在等待子代理或后台任务时按约 20 分钟决策点轻量续热，每次续热会额外发起模型请求，长等待可能多次触发并增加额度消耗；`idleCacheWarmup` 默认关闭，仅 Kimi Code 的 OpenAI 协议主会话可在确认空闲时重放上次成功请求续热，可能额外计费。
  - **共享化边界**：静态前缀排序与 in-flight 冷启动协调已复用到 Codex、Step、Claude、MiniMax；账号亲和、warm 跳过与 hosted media 仍按各线路证据与 `promptCacheOverrides` 启用，Kimi 的 TTL、协议字段和错误词表不向外复制。
  - **慢预填充与断流**：首 chunk 前允许等待 360 秒，专用响应头传输兜底为 420 秒；首 chunk 后按 120 秒传输活动预算检测断流。看门狗 TIMEOUT 不自动重试，避免上游已接收长前缀后重复写入缓存并消耗额度。
- **查看模型能力**：在「模型」中查看协议、工具支持与额度倍率。点击模型名旁的 ⓘ 可查看简介、可用思考档位和默认值，不会切换勾选状态。内置模型按界面语言显示简介；在线目录另行提供的说明保留原文。
- **额度窗口**：展示 5 小时、7 天、月度会员共享池、月度 Kimi Code 池四个窗口与加油包余额。

### 宿主路由（`/kimi-code/api`）

`GET /status` · `POST /login` · `GET /login/status` · `POST /login/cancel` · `POST /login/api-key` · `POST /logout` · `GET|POST /quota` · `GET|POST /models` · `GET|POST /settings` · `POST /catalog/refresh` · `POST /connection/test` · `POST /accounts`

---

## 6. MiniMax Code（编程订阅）：`minimax-code`

- **鉴权与桌面端共生**：
  - 接入 MiniMax Code 编程订阅 Anthropic Messages 接口（国区 `agent.minimax.cn` / 国际区 `agent.minimax.io`，仅使用 `Bearer` 认证）；
  - 优先只读复用本机桌面端 `~/.minimax/auth/<buildEnv>/<region>/mcode-public/auth.json`（或显式导入号池），无桌面端时使用 RFC 8628 设备码登录并存入 `$DSH_HOME/storages/minimax-code-credentials.json`；
  - 单次刷新令牌提前 5 分钟按身份单飞轮换，落盘前先核对磁盘是否已被桌面端刷新，避免跨进程误判失效。
- **模型与思考能力**：
  - 因上游订阅网关未开放 `GET /v1/models`，随包内置硬编码目录（`MiniMax-M2.7`、`MiniMax-M2.7-highspeed`、`MiniMax-M3`、`MiniMax-M3.1-Flash`、`MiniMax-M4`、`DeepSeek-Flash`）；其中 `DeepSeek-Flash` 是 MiniMax M Plan 全档位提供的自托管 DeepSeek V4.1 Flash 1214，按 1M 上下文、393,216 输出上限及文本/图片输入登记，不继承 MiniMax 的视频或文件上传额度；M4 原生 1M 上下文，随包默认 512K（可在模型卡按模型上调窗口），输出天花板 262,144、推荐请求默认 131,072，输入按官方声明为文本 + 图片；
  - 宿主自动压缩对齐官方 `contextManagement.compactionTriggerAt` 的口径：扣除输出预留后按 95% 触发（DSH 策略为 `thresholdRatio: 0.95`、`headroomTokens: 0`）；用户在会话模型配置里显式写的策略仍优先，MiniMax 请求体不增加任何压缩字段；
  - 思考控制统一走 `output_config.effort`（M2.7 恒开无档位，M3 开关二态，M3.1 Flash 与 M4 强制开启并支持 `low`/`medium`/`high`/`xhigh`/`max`，未选档位时不发 `output_config`、由服务端默认）；携带 `interleaved-thinking-2025-05-14` 支持跨轮签名思考回放；
  - 请求体默认上限 **64 MB**，单次请求图片预算 **16 MB**（可通过 `DSH_MINIMAX_CODE_MAX_BODY_BYTES` / `DSH_MINIMAX_CODE_MAX_IMAGE_BYTES` 覆盖）；
  - M3 / M3.1 Flash 支持原生视频块输入，视频块按共享字节预算计量，超限时替换为说明文字；M4 不声明视频输入；
  - 前缀缓存由服务端自动完成：M3 / M3.1 Flash / M4 不接受显式 `cache_control` breakpoint，`promptCachePolicy` 记为 `automatic`；M4 前缀缓存实测存活约 30 分钟，只记录在策略表里供诊断，不启用等待期续热；
  - 支持每日签到与重置卡操作。
- **额度说明**：`coding_plan/remains` 端点要求第一方客户端标识头；插件默认**不伪造**客户端签名头，如需读取 5 小时 / 每周额度条，需显式设置环境变量 `DSH_MINIMAX_CODE_QUOTA_ATTRIBUTION=1`。

### 宿主路由（`/minimax-code/api`）

`GET /status` · `POST /login/start` · `POST /login/poll` · `POST /login/cancel` · `POST /logout` · `POST /test` · `GET|POST /models` · `GET|POST /settings` · `GET|POST /accounts` · `GET|POST /quota` · `POST /checkin/now` · `GET /reset-cards` · `POST /reset-cards/use`

---

## 7. Command Code：`command-code`

- **鉴权与双协议分发**：
  - 支持浏览器 loopback OAuth（`127.0.0.1:5959` 起顺延）或手动粘贴 Studio API Key，保存前均经 `/alpha/whoami` 校验；
  - 按模型 ID 自动分流：`claude-*` 走 Anthropic Messages（`/provider/v1/messages`，`system` 使用带 `ephemeral` 缓存断点的块数组，缺省 `max_tokens: 64000`），其余模型走 OpenAI Chat Completions（`/provider/v1/chat/completions`）。
- **模型目录与隐私控制**：
  - 实时目录取自公开 `/provider/v1/models`，多模态与思考档位查随包完整转录的官方 `command-code@1.88.4` 注册表（109 条模型记录，不做模型名前缀猜测），单次请求图片预算 **12 MiB**；公开目录新增的 `deepseek/deepseek-v4.1-flash-ultrafast` 由覆盖表补入，其图文输入与 `off` / `low` / `high` / `max` 思考档位取自官方 CLI 对同一精确 ID 的声明，并自动扩展未编辑的默认选择；
  - Responses 面支持 GPT 推理摘要：支持的模型请求 `summary: 'auto'`，网关明确拒绝时去掉摘要重试一次；断流与裸失败帧归为可重试的 `SERVER_ERROR`，不会把已经开始的工具调用补成完整调用；
  - 支持零数据保留（Zero Data Retention）：设置 `DSH_COMMAND_CODE_ZDR=1`（或 `CMD_ZDR=1`）时强制附加 `x-cmd-zdr: 1`，若上游无满足 ZDR 的渠道（422 `cmd_zdr_no_providers`）则严格闭锁报错，绝不静默剥离隐私头重试；
  - 若 `command-code` 路由被内置 `llm-pi-ai` 同名配置占用，设置卡会清晰提示冲突并在移除占用后自动接管。

### 宿主路由（`/command-code/api`）

`GET /status` · `POST /login` · `GET /login/status` · `POST /login/apikey` · `POST /logout` · `GET|POST /quota` · `GET|POST /models` · `GET|POST /settings` · `POST /catalog/refresh` · `POST /connection/test` · `POST /accounts`

---

## 8. GLM（ZCode 账号）：`glm-coding-plan`

- **鉴权与两区隔离**：
  - 面向 **GLM Coding Plan**（支持付费套餐与新用户 5 天免费体验额度），支持国区 BigModel（`bigmodel.cn` / `open.bigmodel.cn`）与国际区 Z.ai（`api.z.ai`），两区账号在号池内严格按区域隔离；
  - 通过 ZCode CLI OAuth 控制面（`zcode.z.ai/api/v1/oauth/cli/*`）轮询授权并自动兑换套餐专用 Coding Plan Key，也可只读导入 `~/.zcode/v2/credentials.json`；上游无 `refresh_token` 接口，令牌过期需重新发起登录（国际区业务 JWT 自动提前续期）。
- **协议与目录**：
  - 走套餐专用 Anthropic Messages 端点 `{apiHost}/api/anthropic/v1/messages`（绝不误走扣充值余额的通用开放平台 `/api/paas/v4`）；
  - 随包目录转录自官方 `zai-org/ZCode` 的 `zcode-builtin.json`（`GLM-5.3`、`GLM-5.3-Flash`、`GLM-5.2`、`GLM-5-Turbo`），思考档位走 `output_config.effort`，`system` 与末条非 system 消息自动布置 `ephemeral` 缓存断点；
  - 全部兑换与业务端点均支持 `DSH_GLM_*` 环境变量覆盖。
- **验证边界**：本线路基于官方开源仓库与契约构建并通过完整 mock 回归验收，尚未在生产环境用真实付费/体验账号完成端到端实机联调，首次接入建议先结合设置卡「测试连接」验证。

### 宿主路由（`/glm-coding-plan/api`）

`GET /status` · `POST /settings` · `POST /accounts` · `POST /login/start` · `GET /login/status` · `POST /login/cancel` · `POST /login/manual` · `POST /adopt` · `POST /connection/test` · `POST /quota` · `POST /catalog/refresh`

---

## 9. Step Code（Step Plan 订阅）：`step-code`

- **鉴权方式**：
  - 支持国区 `api.stepfun.com` 与国际区 `api.stepfun.ai`（按凭据 `profile` 严格隔离）；
  - 三种模型凭据入口：① 云端轮询浏览器授权（不开本地回调端口）；② 手工粘贴 Platform API Key；③ 只读导入 `~/.stepcode/auth.json`；
  - 可选独立提交开放平台账号密码或 `Oasis-Token` 仅用于读取开发者中心额度面板（提交后不回读、不与模型请求耦合）。
- **能力与缓存**：
  - OpenAI Chat Completions 协议；模型目录**纯运行时实时发现**（随包目录为空），图片支持、思考档位梯子与上下文窗口均以实时目录字段为准；无真实输出上限声明时省略 `max_tokens`；
  - Step 服务端采用自动前缀缓存，设置卡仅展示读侧缓存命中统计，不伪造写侧计数或未公开单价。
- **额度活动与重置卡**：
  - 自动领取额度活动包默认关闭；开启后每 5 分钟查询一次，只在唯一可领取时提交，提交前先把 `submitting` 落盘（写不进去就不领取），应答未知即进 `uncertain` 且不再重发（只有换新 seriesCode 才继续）；每日最多 3 次，限流遵守上游 `retry_after`；状态文件 `$DSH_HOME/storages/step-code-campaign.json`，不含 token 或账号。
  - 活动只使用开发者中心额度凭据，不遍历 Step Code 号池；`POST /campaign/check` 永远只读，绝不下单；重置卡只展示数量、永不自动使用，数量未知与零张分开（未知回落 `null`，不画 0 张）。
- **验证边界**：云端轮询登录、`Oasis-Token` 换取与额度接口、实时目录解析已完成实机验证；完整多轮模型对话与 `adopt` 异常分支由 mock 覆盖。

### 宿主路由（`/step-code/api`）

`GET /status` · `POST /settings` · `POST /accounts` · `POST /login/start` · `GET /login/status` · `POST /login/cancel` · `POST /login/manual` · `POST /adopt` · `POST /connection/test` · `POST /quota` · `POST /catalog/refresh` · `POST /quota/credential` · `POST /campaign/check`

---

## 10. Cline Pass：`cline-pass`

- **鉴权方式**：
  - 默认通过 **WorkOS 设备码 OAuth** 登录，聊天请求携带 `Authorization: Bearer workos:<accessToken>` 并支持 `refresh_token` 自动轮换续期；
  - 保留静态 API Key（设置页添加或环境变量 `CLINE_PASS_API_KEY`）作为兼容回退。
- **自动路由与防呆**：
  - OpenAI Chat Completions 协议，对零内容、零工具的空正常结束轮次按官方策略有界重试（最多 3 次，内容出现前缓冲防泄漏）；
  - 上游渠道完全由 Cline 网关自动选择，不发送 `provider` / `providerOptions` 钉选字段；只从响应 `provider_metadata` 读回真实服务渠道；
  - 对无 ZDR 保障的匿名贡献者路由（`openai-compatible-private`）在 UI 上显式给出 `⚠` 警示；
  - 可选开启 4 个 `cline_pass_*` 管理工具（`status` / `models` / `test` / `accounts`；默认关闭以保持工具列表精简与缓存稳定，开启后重启 DSH 生效）。

### 宿主路由（`/cline-pass/api`）

`GET /status` · `POST /login/start` · `GET /login/status` · `POST /login/cancel` · `POST /settings` · `GET|POST /accounts` · `GET|POST /models` · `POST /models/test` · `POST /models/visibility` · `POST /models/visibility-all` · `POST /models/context-window` · `GET /catalog/search` · `POST /catalog/add` · `POST /catalog/refresh` · `GET|POST /usage` · `GET /history`

---

## 11. Qoder（订阅）：`qoder`

- **鉴权与双区隔离**：
  - 支持全球区 `qoder.com` 与中国站 `qoder.com.cn`（凭据严格绑定区域）；
  - 登录入口：浏览器设备流（全球区与中国站都支持，插件自行完成，无需安装 qodercli）。设置页不再显示本机 qodercli / qoderclicn 登录态导入或手动 PAT 入口，相关兼容路由仍保留。
- **协议与目录**：
  - 对接 Qoder 自有 `RemoteChatAsk` 信封 + 自定义 body codec + COSY 请求头签名 + 信封 SSE；生成请求纳入共享并发闸门，会话亲和 `session_id` 按账号 `uid + model` 隔离；
  - 模型目录通过 COSY 签名实时发现并结合随包能力兜底表解析 `context_config`、`is_vl`、`thinking_config`；目录下发 `price_factor`，设置卡显示调用倍率、免费标记与错峰窗口（22:00–08:00 UTC+8）；DeepSeek V4.1 Flash 的思考回放共用线路作用域的精确家族识别，实时目录的 `DeepSeek-Flash`、兜底表的 `DeepSeek-V4-Flash`、上行键 `dfmodel` 以及上游直接下发的带日期快照（如 `DeepSeek-V4.1-Flash-1214`）可互通，未知版本与其他模型仍拒绝。
  - 默认上下文预算收紧到 500K（只压 1M 档，`DSH_QODER_CONTEXT_WINDOW_CAP` 可放宽）；随包表、目录解析与快照回读三处统一。
  - 输出预算按账号读取 QCS `model_max_output_tokens`：目录显式声明与随包模型级上限优先于通用 QCS 默认值，QCS 的模型级覆盖优先于随包值，逐模型设置与环境变量再覆盖两者；QCS 不可用时回落模型级上限，只有动态路由与未知模型使用 32,000 兜底。随包表为具体模型声明各自的工作窗口（已应用 500K 上限）与对应输出上限。
  - 请求体在签名之后压成 zstd 信封；小请求、VPC 端点、开关关闭与端点拒绝（按端点冷却 30 分钟）都保持原样发送。
  - 路由档（Auto / Ultimate / Performance / Fast / Efficient）是入口不是模型：随包表不对它们声明思考档位与图片能力，实时目录里的行仍是权威。
- **订阅侧行为**：
  - 账号操作统一走 `POST /accounts`：`set-primary`、`clear-cooldown`、`delete`、`relogin`，以及 `action: 'strategy'` 切换 `sequential` / `round-robin` / `sticky`；
  - 上游排队时不报错也不换号，原地等待并按账号串行；同一会话按 `uid + model` 粘在同一账号上；
  - 额度显示并入账号卡：每张账号卡用与 chat-ux 上下文占用同形的环形读数展示该账号的逐桶剩余比例与剩余/总量，并保留超额提示；不再展示周期截止、读取时间、区域等重复事实，也没有独立页面级额度区。选中 Qoder 模型时，对话输入区还会显示当前账号所有普通可用桶的剩余额度合计（personal 的个人额度 + add-on 的签到/加购 Credits + org 的组织资源包，不含 SOTA 专属积分），数字按位轮动与 WorkBuddy 输入区积分同款；
  - 每日签到默认**关闭**：关着时一个上游请求都不发，开启后设置卡才列出可领取的活动；签到请求按账号区域走 1.2.6 的 `center.qoder.sh` / `gateway.qoder.com.cn`，按区读取对应官方客户端 UMID 缓存（全球区 `~/.qoder/umid-cache.json`，Qoder CN `~/.qoder-cn/umid-cache-v2.json`），缺失时退回本线路 machine id；
  - 自动领取另有一个开关，默认**关闭**；签到与自动领取都开启时才运行，只提交上游明确可领、奖励是 Credits 的活动，窗口键优先取上游 `endAt`、否则按 UTC+8 10:00 翻页；提交后结果不明不重发，只有上游结算或进入新窗口才解除；手动与自动共用一条串行队列；
  - **SOTA 专属积分门**（默认关闭）：Sonus / Cantus 只在账号有未过期且余额大于 0 的 SOTA 专属积分时启用；没有合格账号时这两个模型从选择器隐藏、请求以 `QUOTA` 明确失败，绝不改扣普通 Credits；
  - 日额度用尽、上游要求确认付费续用时，按官方客户端的方式为每个账号自动确认一次并重试，确认后仍被拒才按额度耗尽处理（错误码 `146` / `MODEL_PAID_CONFIRM_REQUIRED`）；
  - 同一次提问下的工具步骤共用一个业务回合 id，最终回答或中止时只收尾一次；辅助请求（标题、压缩）不登记也不收尾主对话；排队注释按 5 秒节流轮询 `queue/status`，结束或中止时释放排队位；
  - 缓存命中按每次请求留诊断记录，设置卡显示读写分离的命中率。
- **验证边界**：协议编解码、COSY 签名与流解析由官方 CLI v1.1.34 frozen fixtures 逐字节锁定测试，尚未做真实付费账号线上联调。

### 宿主路由（`/qoder/api`）

`GET /status` · `POST /settings` · `POST /accounts` · `POST /login/start` · `GET /login/status` · `POST /login/cancel` · `POST /login/manual` · `POST /adopt` · `POST /connection/test` · `POST /quota` · `POST /catalog/refresh` · `GET|POST /checkin`

---

## 12. OpenDesign：`opendesign`

- **鉴权与双钥机制**：
  - 官方明确支持包括 DSH 在内的第三方编码 Agent 接入；
  - **推荐浏览器设备授权**：签发 `vela_ctrl_…` 控制 Key（读取钱包余额与 Go / Plus / Pro / Max 账单周期摘要）与 `sk-amr-…` 运行时 Key（走 `https://amr-link.open-design.ai/v1` 对话）；
  - **回退粘贴 API Key**（或环境变量 `OPENDESIGN_API_KEY`）：仅用于对话，不含控制 Key 故不展示账单摘要。
- **模型目录与预算**：
- 随包内置 47 款模型（2026-12-22 价格表新增 Claude Opus 5.6、Claude Sonnet 5.6 与 Kimi K3.2 Flash）及官方公开单价与同族核对能力，登录后自动同步 AMR 控制面目录（含真实 `contextWindowTokens`）与网关 `/v1/models`；其中 DeepSeek V4.1 Flash Eco 1214 按实际可用的视觉输入保留图片能力，不因网关把该变体标成纯文本而降级；
  - **2026-12-22 上新**：`claude-opus-5.6` 与 `claude-sonnet-5.6` 为 1M 上下文、128K 最大输出、图文输入、`low/medium/high/xhigh/max` 五档，公开单价分别为 $4/$20 与 $2/$10；`kimi-k3.2-flash` 单价 $0.30/$1.20，1M 上下文、图文输入、`low/high/max` 三档，官方未公布最大输出，不写臆测上限。
  - 按官方规则自动区分 `max_tokens` 与 `max_completion_tokens`，并对特定字段拒收 400 做单次精确降级重试。

### 宿主路由（`/opendesign/api`）

`GET /status` · `POST /settings` · `GET|POST /accounts` · `POST /login/start` · `GET /login/status` · `POST /login/cancel` · `GET|POST /models` · `POST /models/visibility` · `POST /models/visibility-all` · `POST /models/context-window` · `POST /catalog/refresh` · `GET|POST /usage`

---

## 13. WorkBuddy（CodeBuddy 订阅）：`workbuddy-subscription`

- **鉴权与区域**：
  - 支持国区 `copilot.tencent.com` 与国际区 `www.workbuddy.ai`（按凭据 `domain` 绑定区域）；
  - 支持浏览器轮询登录或只读采纳本机 CodeBuddy 桌面端登录态。账号卡片显示区域、当日签到状态和每个可见账号的余额，账号协议选择器与余额同行直接显示；账号受限或号池暂停时直接显示告警。
  - **每日签到**：自 2.2.0 起，国区自动签到常开，旧设置不再控制调度。插件启动时检查一次，运行中每 10 分钟补检，按宿主本地日期记录结果。当天已完成的账号不再提交；「立即签到」可重试失败或活动未开放的账号。国际区自动、手动均跳过。
  - **插件托管账号（`managed`）**：包括插件浏览器登录及从 `.wbcred` 成功导入的账号。模型请求、额度查询、签到等操作使用账号时，若凭据有明确的到期时间，且已经过期或将在 60 秒内到期，插件会尝试续期。不会定时遍历闲置账号进行保活。
  - 模型请求首次收到 HTTP 401 时，插件先检查本机有无更新的登录凭据；若没有，尝试为托管账号续期。取得新凭据后重试原请求一次。同一进程内，同一账号的同一代凭据有多个并发续期请求时，只向上游请求一次；若期间已重新登录，旧请求的结果不会覆盖新登录。
  - **桌面端账号（`desktop`）**：只可隐藏、不可删除。插件只跟随官方客户端写入的新凭据，不主动续期，也不改写官方登录文件。若登录被拒（如 `12153`），请打开或重启官方客户端完成续期。
- **协议与风控保护**：
  - 协议按模型系列选择：常规模型走 `/v2/chat/completions`；Claude 系列走 `/v1/messages`（保留签名 thinking 与 `output_config.effort`）；国际区 GPT 系列走 OpenAI Responses（`/v2/responses`）；国际区 Gemini 系列走 Google Generate Content（`/v1beta/models/{model}:streamGenerateContent?alt=sse`）；目录取自 `/v3/config`；DeepSeek V4.1 Flash 走共享精确家族识别，实时配置新增的带日期快照（如 `deepseek-v4.1-flash-1214`）和已声明变体沿用同一回放规则。
  - **可自选的协议**：设置页提供「API 协议」，默认「自动」按模型系列选择，手动锁定后严格按所选协议发送、不自动回退；账号可单独选择跟随线路、自动或具体协议。
  - **额度与选号**：混合号池优先选择可用的国际区账号，全部不可用才回退到国区，手动固定仍优先。账号和模型冷却分别显示剩余时间。详情页不再显示完整积分进度条、到期批次和身份明细；账号卡为所有可见账号显示余额与按剩余比例递减的环形读数，并在后台补齐各自快照。
  - **状态栏积分余额**：选用 WorkBuddy 模型时，对话输入区显示当前使用账号本周期剩余可用积分（`cycleCredits - cycleUsedCredits`），保留两位小数；不再显示 `remainingCredits` 的全部余额。悬停查看账号和读取时间，点击强制刷新。页面可见时每 60 秒读取缓存快照。账号池以 `activeAccountId` 为准，切换时重新读取，不把其他账号的旧余额或全池合计当作当前账号的本周期数值。
  - **已有选路规则**：详情页不再提供账号模型黑白名单、本地额度护栏和「优先消耗今日到期积分」的编辑控件。宿主已有规则仍参与候选过滤与重试，积分偏好不会绕过账号固定、区域优先、风控或冷却限制。
  - **成长任务进度**：从「每日签到」标题行打开弹窗，按需只读查询。结果缓存 60 秒，并发读取会合并；刷新失败时保留并标记该账号上次成功的快照。
  - 针对上游 `11128` 渠道校验实现窄指纹修正与单次头部指令搬移记忆；遇到 `11140` 账号受限立即停用该账号，若 30 分钟内第二个不同账号再遇 `11140`，整个号池自动熔断暂停 **30 分钟**以保护剩余账号。
  - 目录补齐 `minimax-m4`（国区，1M 上下文、128K 输出、`low`/`medium`/`high`/`xhigh`/`max`、默认 `high`）；`default-model`、`hy4-preview-x`、`hunyuan-chat`、`hy4std`、`hy4flash-free`、`hy4flash` 只是网关 id 而非已确认模型名，因此按 128K/32K 兜底，不声明图片输入与思考档位；
  - 上游流里的工具调用缺有效编号时不再把空编号交给宿主：编号缺失的调用等线上给出非空编号后才宣告，始终没有编号的在收尾时用 `call_<序号>` 宣告并避开流内已有编号；Messages 面按 `toolu_<序号>` 兜底；

### 宿主路由（`/workbuddy/api`）


`GET /status` · `GET /accounts` · `POST /accounts/login` · `GET /accounts/login/status` · `POST /accounts/action` · `POST /accounts/strategy` · `POST /accounts/export` · `POST /accounts/import/preview` · `POST /accounts/import` · `POST /at-rest-key` · `POST /rescan` · `GET|POST /quota` · `POST /connection/test` · `GET|POST /models` · `GET|POST /settings` · `POST /catalog/refresh` · `POST /checkin/now` · `GET /automation/tasks` · `POST /automation/tasks/refresh`

- **登录凭证迁移**：只导出插件托管的 `managed` 账号，不导出从 CodeBuddy 桌面端只读采纳的 `desktop` 账号，也不迁移设置、冷却、风控或额度状态。导出文件是以用户口令经 scrypt 派生密钥、AES-256-GCM 认证加密的版本化文本，宿主只把密文交给浏览器；导入先在宿主解密并预览新账号与已存在账号，同账号默认跳过，`replaceExisting` 显式确认才覆盖，不采信文件里的区域或后端。同一份登录态不能双机同时续期，迁移后应停用旧机的该账号。
- **导入结果**：在「导入登录凭证」填写导出口令，点「导入」选择 `.wbcred`。弹窗预览按本机凭据判断账号是否存在，页面的账号列表则读取账号池。确认后逐个保存托管凭据、回读校验，再加入账号池；中途报错不会回滚已写入的记录。`importedCount` 包含 `replacedCount`，`skippedCount` 单独统计。例如 5 个新账号、3 个已有账号，全部成功时默认导入 5 个、跳过 3 个；勾选覆盖则导入 8 个，其中覆盖 3 个。

---

## 14. Ollama：`ollama`

- **定位与鉴权**：
  - 对接 **Ollama Cloud**（`https://ollama.com`），使用在 `https://ollama.com/settings/keys` 创建的静态 API Key（`Bearer` 认证，支持多 Key 号池轮换）；不开放任意本地/内网自定义出站地址，确保 SSRF 边界清晰。
- **双协议面与元数据发现**：
  - 同时对接 Ollama Native 接口（`/api/chat`、`/api/tags`、`/api/show`）与 OpenAI 兼容接口（`https://ollama.com/v1/chat/completions`）；
  - 通过 `/api/show` 逐模型探测真实的思考能力与档位（`none` / `low` / `medium` / `high`），对不可关闭思考的模型自动抬高极小辅助请求（如会话标题生成 `maxTokens: 64`）的输出下限至 `512`，防止思考耗尽预算导致空标题；
  - 流式空闲超时单独设为 **300 秒**（其余云端线路统一为 120 秒），适配长上下文慢首字延迟。

### 宿主路由（`/ollama/api`）

`GET /status` · `POST /settings` · `GET|POST /accounts` · `GET|POST /models` · `POST /catalog/refresh`

---

## 15. Qwen Token Plan（千问）：`qianwen-token-plan`

- **官方公开接入**：Token Plan 专属 API Key + `https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1`，OpenAI Chat Completions。主链路单 Key、无账号池，模型请求不经过 OAuth（余额查询的官方 Qwen 账号登录是独立的宿主内 OAuth）；Key 只存于 Windows DPAPI / macOS Keychain / Linux Secret Service，状态 DTO 不回传。
- **模型**：随包静态能力表，共 24 个文本与视觉理解条目：Qwen4、Qwen3.8/3.7/3.6、DeepSeek V4、GLM 5.x、团队版 Kimi K2 与 MiniMax-M2.5，以及 Auto 动态路由；图像/语音/视频生成专用模型不混入 Chat Completions。目录不调用 `/models` 远程发现，也不落目录快照，离线回退就是这张表。`deepseek-v4.1-flash-1214` 是官方 2026-12-15 新上线的 Token Plan 快照，按独立 ID 保留；官方 2026-10-27 升级公告说明别名 `deepseek-v4.1-flash` 指向 `deepseek-v4.1-flash-1017`，两者不互相覆盖。stable Qwen4 输出上限 262,144，preview 采用官方 DSH 指南的保守 131,072。旧三模型默认选择经版本化迁移扩展到全目录，显式用户选择不变。
- **思考与缓存**：七档 `none/minimal/low/medium/high/xhigh/max` 原样透传，绝不自动降档或同时发送 `thinking_budget`；`max_completion_tokens` 限制思考与回答总量。Qwen4-Max 默认启用 CoT 摘要和 encrypted_content 同模型回放，跨模型不复用密文。
- **显式缓存**：自动断点加最多三个手动 `prompt_cache_breakpoint`，用户选 5m/1h；不混用 `cache_control`。冷启动 singleflight 与静态前缀排序已接入。
- **视觉**：图片支持 `detail=low/auto/high`，可选 `max_pixels` 为 65536 至 16777216 的整数。输入框旁的 ⓘ 显示范围。
- **余额授权**：进入「账号 → 套餐余额 → 登录官方 Qwen 账号」并在浏览器完成设备授权。`POST /login` 发起带 PKCE 的官方设备登录，宿主轮询令牌端点并单独加密保存 OAuth 凭据，页面通过 `GET /login/status` 获取进度。已登录时可点「切换 Qwen 账号」重新授权。无需安装或运行外部 CLI。
- **余额查询**：`GET /quota` 只用官方账号。宿主先换取短期 `cliAccessToken`，再读取个人 Token Plan 的 `subscription`、`quota-config` 与 `usage`。按 `specCode` 和 `per1MonthPercentage` 计算当月额度、已用比例及剩余 Credits，不用历史消耗估算余额。账号页和对话输入区均显示两位小数；失败返回 `{ok:false, source: 'cli', code, checkedAt}`，不伪造零余额。此查询与设备登录使用离线模拟验证。
- **从 2.1.x 升级**：不再支持 `quotaSource` 选择、控制台 Cookie 查询或 `/console-cookie` 路由。`source: 'cli'` 是保留的来源标识，并不表示会启动本机 CLI。旧 Cookie 用户需要登录一次官方 Qwen 账号，不影响原有推理 API Key。
- **边界**：主链路不使用 Responses 服务端历史，不挂载上游内置工具、Batch 或 Prime；个人版真实 Key 已完成 28 次生成调用验收：个人版通用模型、5m/1h 缓存、CoT 密文回放、工具、视觉和实际 Adapter 均通过；团队版模型与自然 TTL 到期仍未实测。decision-model-preview 经 HTTP 400 证实不属于通用 Chat Completions，已排除。

### 宿主路由（`/qianwen-token-plan/api`）

`GET /status` · `GET /quota` · `POST /login` · `GET /login/status` · `PUT|POST /credentials` · `DELETE /credentials` · `GET|POST|PATCH /settings` · `POST /connection`（别名 `/connection/test`）· `POST /cache/reset`。所有写操作校验 Origin + Host 同源。

## 16. MOSSBRIDGE：`relayone`

- **鉴权**：一个或多个 MOSSBRIDGE `sk-` API Key，Bearer 鉴权；Windows DPAPI / macOS Keychain / Linux Secret Service（或设置里选的 DSH 凭据库）。每个 Key 入库前先向 `/v1/models` 验证。
- **号池（手动切换，不轮询）**：一个 MOSSBRIDGE token 按 Key 计费，所以一条请求悄悄落到用户没选的 Key 上是错误行为。设置卡里「切换到此 Key」决定后续所有请求用哪一把，选择持久化；401/403 只把该 Key 标为拒绝，429 只记 60 秒冷却，两者都不换号——请求失败，卡片提示切换。升级前保存的单 Key 文件投影为 `acc_primary` 并继续作为镜像目标，已有安装不需要重新录入。
- **目录**：当前选中 Key 的 `GET /v1/models` 决定可用 id；公开 `/api/pricing` 只补充分组、端点、vendor 与媒体元数据。快照按 Key 指纹隔离，后台 TTL 刷新，内容变化才通知模型选择器。对话模型额外按厂商能力表显示上下文、输出上限、图片输入和思考档位（该线路的 DeepSeek 系列不接受图片输入，统一按纯文本显示）；目录外的未知 id 保持保守默认值。
- **协议**：OpenAI 优先 `/v1/responses`，Claude 优先 `/v1/messages`，其他对话模型使用 `/v1/chat/completions`。仅明确协议不支持且在流输出前回退。
- **连接**：按 Key 隔离连接池。直连每个目标最多 16 条连接，默认空闲保留 5 分钟，服务端建议的保留时间最多取 10 分钟。走代理时沿用原代理设置。三种协议的流式生成都请求未压缩的事件流。
- **额度**：通过官方 `GET /api/usage/token` 读取当前选中 Key 的授予、已用与剩余额度，结合 `/api/status` 的 `quota_per_unit` 显示百分比与美元；无限令牌与有限账户余额并存时取有效较小值。切换 Key 后会重新读取。
- **状态栏余额**：选用 MOSSBRIDGE 模型时，底部状态栏（`conversation.composer.dock`）的居中统计行里，余额紧挨在上下文占用右侧并沿用全栏统一的 12px 间距显示：Lucide Coins 图标、货币符号与数字和该栏其他统计同为普通文字样式，无毛玻璃、渐变或阴影。同内容的隐藏同宽占位抵消插入宽度，缓存命中、上下文占用等原有元素的位置不变。无法折算时显示剩余百分比或额度。悬停通过 DSH 原生 Tooltip 气泡可看授予、已用与过期提示，点击可手动刷新。页面可见时每 5 秒单独刷新余额，上一轮未结束则跳过本轮。
- **数字轮转**：状态栏和设置页首次显示时，数字依次滚入；刷新时仅新增或变化的数位滚动，未变化的读数不重播。数字槽、货币符号、小数点和百分号共用同一行高（`20px + 字号差值`），数字使用 `tabular-nums`；进入动画用 `backwards` 填充、只改 `transform`/`opacity`，结束后无残留位移，跳动过程和落定后都保持同一基线。设置页的百分比和金额分别更新。系统启用「减少动态效果」时直接显示最新读数。
- **会话粘性**：同一 Key、模型和 DSH 会话使用稳定的匿名标识：Responses 及 GPT 的 Chat 回退发送 `prompt_cache_key`，Anthropic Messages 发送 `metadata.user_id`。身份不明或辅助请求不共用主会话键。是否复用渠道取决于网关配置；缓存读取量以实际 `usage` 为准。
- **GPT 本地策略**：MOSSBRIDGE 的 GPT-6.3-Astra 默认上下文 272K，其他已知 GPT-6 / GPT-5 按目录值或 272K 水位；完整推理档位原值透传，覆盖值作为独立元数据显示，不改变模型名。判断推理能力时忽略模型名的价格后缀，请求仍使用目录原始 ID。支持的模型在 Responses 接口请求 `reasoning.summary: 'auto'`，网关明确拒绝时只重试一次不带摘要的请求。
- **GPT 远程压缩**：Responses 主请求按有效窗口和[云端压缩阈值](#云端压缩阈值)（默认 80%）触发。同一会话、凭据、入口、模型和窗口下，仅合并请求体相同的并发压缩，成功结果可在 3 分钟内复用。普通 400 冷却 10 秒后最多重试 2 次，仍失败则交回 DSH 的本地压缩流程；其他临时失败该组仍冷却 30 秒。只有响应正文明确表示不支持 remote compaction 的 400 才把该入口的端点模型在本次运行停用。仅在内存保留最近 16 条结果或冷却记录。普通回答、工具回合和辅助请求不合并。界面显示[压缩完成提示](#远程压缩提示)。
- **路由**：`GET status`、`PUT/DELETE credentials`、`POST accounts`（`add` / `test` / `use` / `set-primary` / `set-alias` / `delete` / `clear-cooldown`）、`GET/PATCH settings`、`POST catalog/refresh`、`POST quota/refresh`、`POST connection/test`；写操作全部同源校验。号池存在时旧的 `PUT credentials` 等价于 `add`（先验证再入库）。
- **验证边界**：公开契约与离线 mock 已验证；没有真实 Key 时不声称付费生成成功。

## 17. Claude API：`claude-api`

- **鉴权**：Anthropic API Key，`x-api-key` 头；加密账号池（主备 / 轮询 / 粘性），每个账号独立 API Key 与端点，Windows DPAPI / macOS Keychain / Linux Secret Service。端点默认官方地址，可自定义（http 与 https 都接受）。
- **请求形态**：使用 Claude Code 第一方形态：5 个第一方头、带 cch 的计费块、metadata/diagnostics，以及按实际内容构造的计费/身份/静态/动态 system 块。User-Agent、计费块、cch 种子共用同一版本组合；仅采用已有种子的 npm 版本，且两条 Claude 线路都超过各自缓存 TTL 后才切换。beta 从最终 body 推导并去重，cch 在最终序列化后计算；尾部 assistant 与 thinking-token-count 拒绝均有有界保护。
- **请求压缩**：签名后的 `POST /v1/messages` 大 JSON 异步压缩并移除手工 `Content-Length`；官方 `api.anthropic.com` 用 gzip，自定义网关用 zstd，失败或编码被拒后同账号原文重发一次并暂停压缩 30 分钟。`DSH_CLAUDE_API_REQUEST_COMPRESSION=0` 可关闭。
- **目录**：当前 Key 的 `GET /v1/models` 决定可用 id；能力行来自随包表（官方文档支持列表转录），快照按 Key+端点指纹隔离；随包兜底表不被用户白名单过滤，显式空选在两个阶段都表示「全不启用」。
- **可选能力**：5m/1h 缓存断点（默认 5m）、思考开启时的 `context_management` 清理、快速模式（默认关；未知 `claude-*` 模型乐观尝试并按上游应答纠正，结论记忆 7 天）、单轮提醒 `clear_at`、对话中 system 消息与工具增删；仅对支持对话中 system 消息的模型声明 `toolUpdate: 'in-history'`（上游拒绝 system 角色时记入能力记忆 7 天：折叠重试、期间不再声明）。
- **服务端压缩**：默认开、设置页可关；仅当模型支持、本进程内该会话由本线路服务过主轮次、且请求带压缩指令时生效。上游 400 明确指向 compaction 或返回空摘要时，同一次调用内退回原样客户端请求，并把该端点+模型标记为不支持 30 分钟。压缩块以摘要哈希为键持久化（属主可读写、条数与天数有上限），后续主轮次在历史最前整块回放并带 compact beta；陈旧块被 400 拒绝时遗忘并以文本形重试一次。
- **不做**：额度显示与输入框徽章、原生 API 形态、阈值压缩、任务预算、回合后自动压缩。
- **路由**：`GET status`、`POST settings`、`POST key`、`DELETE key`、`POST test`、`POST catalog/refresh`；写操作全部同源校验。
- **验证边界**：第一方字段和 cch 有抓包/算法及离线最终 body 验证；旧能力曾兼容网关实测。新形态未直连官方端点实测，真实订阅 cache_touch、交互式多轮计数器、部分模型快速模式和 Mythos 可用性未验证。

## 18. OpenCode Go（订阅）：`opencode-go`

- **鉴权**：OpenCode Console 创建的个人或服务账号 API Key，Bearer 认证。凭据只落在 Windows DPAPI / macOS Keychain / Linux Secret Service（或设置里选的 DSH 凭据库），状态 DTO 不带 Key。已存在的单 Key 安装以 `OPENCODE_API_KEY` 投影为主账号并继续作为镜像目标，无需重新录入。
- **号池**：复用共享号池内核，按「预计额度压力」排序：月度用量限额（`go` / `go-plus` / `go-teams`，来自目录的 `go.monthly_usage`）与三个额度窗口的已用比例，加上本轮 allowance 记录，算出一个压力值；没有事实的账号不参与排序。设置页选中的账号永远优先。401/403 标记该账号凭据失效，429 记 60 秒冷却，两者都只在主轮次尚无输出时换下一个账号。
- **目录**：当前账号的 `GET /v1/models` 决定可用 id，只接受 `type: 'chat'` 条目；上下文窗口、输出上限、思考档位、工具支持、图像输入、训练/ZDR/区域限制标记、月度用量都从条目读。条目自带的 `api.base_url` 只有落在官方四个 Go 端点时才被采用，其余一律回落 Chat，避免把 Key 发到目录声明的任意来源。快照按账号隔离，刷新后内容变化才通知模型选择器。
- **四协议面**：每个模型条目声明一种协议——Chat Completions、Responses、Anthropic Messages、Gemini `generateContent`，请求体由各自的 mapper 构造。默认「自动」下非 Chat 协议被上游明确拒绝时（404 且不是「模型不存在」、405、415，或 400/422 里的 unsupported api/protocol/endpoint 一类语句）在流输出前降级到 Chat 重发一次；上下文溢出、超限与普通 400 不算协议不支持。设置页可把线路默认或单个账号改为四种已实现协议之一，手动锁定严格生效、拒绝时直接报错且不自动回退。Responses 面对支持摘要的 GPT 模型请求 `summary: 'auto'`，网关明确拒绝时去掉摘要重试一次；断流与裸失败帧按 `SERVER_ERROR` 重试，终态帧到达后不再等上游关闭 socket。
- **请求压缩**：发往官方 `/inference/go/` 四种协议入口的大 JSON POST 用 gzip 并移除手工 `Content-Length`；压缩失败或编码被拒后同账号原文重发一次并暂停压缩 30 分钟。`DSH_OPENCODE_GO_REQUEST_COMPRESSION=0` 可关闭。
- **思考档位**：七档 `none/minimal/low/medium/high/xhigh/max` 原样透传，但只有模型条目声明了的档位才会发送；设置页的默认档位也遵守同一条规则。Messages 面按模型条目的自适应思考策略决定 `thinking` 形状与预算，预算不足时抬高 `max_tokens` 而不是缩小思考。
- **会话粘性**：同一 DSH 会话在同一账号下复用稳定的 `x-opencode-session`（`ses_dsh_` + 账号与会话的哈希），换账号即换标识；辅助请求不共用主会话标识。
- **额度**：`GET /v1/usage` 的 rolling（5 小时）、weekly、monthly 三个窗口，账号卡片画月度共享额度加两个短窗口，并按窗口长度区分；流里的 `usage.opencode.billing_source` / `allowance` 反写账号的套餐与平均消耗，下一次排序立即使用。额度读取失败只在卡片上报错，不把账号标坏。
- **缓存**：只声明静态前缀排序（bootstrap 提醒置前），没有本地 TTL 或预热契约，因此不发送 keepalive，也不声称缓存命中率。
- **宿主路由（`/opencode-go/api`）**：`GET /status` · `GET /models` · `POST /accounts`（新增或替换，先用 `/v1/models` 验证 Key）· `POST /accounts/action`（`set-primary` / `set-alias` / `delete` / `clear-cooldown` / `strategy`）· `GET|POST|PATCH /settings` · `POST /models/refresh` · `POST /quota/refresh` · `POST /connection/test`。所有写操作校验 Origin + Host 同源。
- **验证边界**：协议形状、目录解析、号池排序、路由与设置卡由离线 mock 覆盖；没有真实 Key 时不声称付费生成或真实额度已验证。

---

## 19. GitHub Copilot（订阅）：`copilot`

- **鉴权与凭据**：
  - GitHub 设备码流程，OAuth App 与 Copilot 编辑器同款（客户端 id `Iv1.b507a08c87ecfe98`）：先取 `https://github.com/login/device/code`，再轮询 `https://github.com/login/oauth/access_token`。宿主从不自己打开验证页，`POST /login/start` 把验证码与链接交给设置卡，由卡片自己 `window.open`。
  - 推理不用 GitHub 令牌：每次请求前用 `https://api.github.com/copilot_internal/v2/token` 换会话令牌，过期重换而不是刷新；Copilot CLI 形态的令牌换不到会话令牌时原样作 bearer 发送。
  - 账号身份与套餐来自 `https://api.github.com/copilot_internal/user`（`copilot_plan`、`access_type_sku`、`quota_snapshots`）。号池按「GitHub 主机 + login」去重：同一账号二次登录更新原行，不会多出一行。
  - 请求带 `Editor-Version: copilot/1.0.88`、`Copilot-Integration-Id: copilot-developer-cli`、`X-GitHub-Api-Version: 2026-07-01` 与 `X-Initiator`，与官方 CLI 的请求无法区分，这也是本线路服务条款风险的来源。本线路不读取任何本机 Copilot CLI 凭据，客户端身份由宿主自己构造。
  - 凭据只落宿主加密存储：号池 `$DSH_HOME/storages/copilot-pool.json`（`poolStorage: credentials` 时改走 DSH 凭据库），设置 `copilot-settings.json`，模型目录快照 `copilot-catalog.json`。本线路没有单独的 `-credentials.json`：一个账号就是号池里的一行。
- **协议与模型目录**：
  - 本地只实现 OpenAI Chat Completions 一个面（`https://api.githubcopilot.com/chat/completions`）。上游文档把 Responses 也算成本线路的一种形态，本地没有对应的请求构造器，因此不要把 Responses 当成本线路能力。
  - 目录以实时 `https://api.githubcopilot.com/models` 为准，落盘快照 `copilot-catalog.json`（10 分钟 TTL，只有 id 序列变化才通知模型选择器）；随包兜底只在清单缺字段时补保守值（128K 上下文、16384 输出）。
  - 思考档位：精确的 `claude-opus-5-6` / `claude-sonnet-5-6` 支持 `low` / `medium` / `high` / `xhigh` / `max` 五档；其他模型仍为 `low` / `medium` / `high`，清单声明 `capabilities.supports.reasoning_effort` 时按声明，未声明时只对 `gpt-5*`、`gpt-6*`、`o*` 与含 `codex` 的 id 发送，其余模型一律不带该字段。
  - 缓存只声明「自动 + 静态前缀」：Copilot 服务端会缓存提示，但没有公布 TTL、预热或提示契约，因此不发 keepalive，也不声称命中率。
- **额度**：账号卡按账号显示 `copilot_internal/user` 的 `quota_snapshots`（`premium_interactions`、`chat` 等键，含 `unlimited`、`has_quota`、剩余量、`quota_reset_at`），`POST /accounts/refresh` 主动重读。没读到时卡片显示错误原因，不留假百分比。本地没有输入框徽标，额度只在设置卡里。
- **号池**：复用共享号池内核，本线路的账号操作只有 `set-primary`、`delete`、`relogin`、`clear-cooldown` 四个，没有切换轮换策略的路由。`relogin` 只清掉失效标记：GitHub 令牌被拒只能重新登录，号池行（含别名与顺序）保留。

### 宿主路由（`/copilot/api`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/status` | 账号（脱敏）、套餐、模型目录、登录状态与路由占用冲突 |
| `POST` | `/login/start` | 启动 GitHub 设备码流程，返回验证码与验证链接 |
| `POST` | `/login/poll` | 轮询一次设备码结果，成功后把账号写进号池 |
| `POST` | `/login/cancel` | 取消进行中的设备码登录 |
| `POST` | `/settings` | 启停、模型勾选、默认思考档位、上下文窗口覆盖、当前账号选择 |
| `POST` / `DELETE` | `/accounts` | 号池操作：`set-primary` / `delete` / `relogin` / `clear-cooldown` |
| `POST` | `/accounts/refresh` | 重读每个账号的套餐与额度快照 |

所有写操作校验 `Origin` 与 `Host` 同源。

- **验证边界**：真实上游调用未在本工作区验证（这里没有真实 GitHub 账号）。离线侧截至本次文档更新只有客户端注册、总览与三语文案的通用测试触及本线路，`test/` 下没有导入 `src/host/copilot/` 的专属 mock 测试；首次接入请先在设置卡点「测试连接」，额度与套餐数字以实机为准。

---

## 20. 火山方舟（Ark 套餐）：`volcengine-ark`

- **鉴权与凭据**：套餐专属推理 Key（`Bearer`），无 OAuth、无账号池。Key 只存 Windows CurrentUser DPAPI / macOS Keychain / Linux Secret Service，落点 `$DSH_HOME/storages/volcengine-ark-credentials.json`，设置 `volcengine-ark-settings.json`。套餐（`coding` / `agent`）是存储设置而不是从 Key 推断：键买了哪一套只能在同一套的端点用。按量端点 `/api/v3` 是另一个产品，不在此列。
- **协议与模型目录**：
  - 本地只接 OpenAI Chat Completions 一个面，端点由套餐推导：Coding `https://ark.cn-beijing.volces.com/api/coding/v3/chat/completions`，Agent `https://ark.cn-beijing.volces.com/api/plan/v3/chat/completions`。`ARK_PLAN_ANTHROPIC_BASE` 只记录了 Anthropic 端点（`/api/coding`、`/api/plan`），本地没有接线，本线路不发 `/v1/messages`。
  - 目录是随包套餐表（15 条：`ark-code-latest` 动态路由、Doubao Seed 系列、GLM 5.3 / 5.3 Flash、DeepSeek V4.1 Flash 与其 Economy 版本、DeepSeek V4 Flash / Pro、Kimi K2.8 Preview / K3 / K3.1 Pro）。套餐不提供可用 listing（Coding 的 `/models` 返回方舟通用目录、Agent 的返回 404），因此表不会被实时清单过滤。
  - 上下文窗口与输出上限不是上游公布值，是本机保守预算（如 Seed 系列 256K / 32768，DeepSeek V4 系列 1M / 393216），可在设置卡按模型覆盖。
  - 思考是开关而不是梯子：只发 `none`（关闭）与 `high`（开启，强度交上游）。
- **额度**：5 小时 / 周 / 月窗口只对账号 AccessKey 开放。控制面 `open.volcengineapi.com`（service `ark`、version `2024-01-01`、region `cn-beijing`），Action 按套餐取 `GetCodingPlanUsage`（Coding）或 `GetAFPUsage`（Agent），用 AccessKey ID / Secret 按火山 OpenAPI 规范签名。推理 Key 拿不到窗口；没有 AccessKey 时给占位说明而不是 0。AccessKey 经 `access-key` 路由成对保存或删除，只发往控制面，不进任何 web 响应。

### 宿主路由（`/volcengine-ark/api`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/status` | 凭据（脱敏）、套餐、模型目录与 AccessKey 是否已配置 |
| `GET` | `/quota` | 读套餐 5 小时 / 周 / 月窗口 |
| `PUT` / `POST` | `/credentials` | 保存套餐推理 Key |
| `DELETE` | `/credentials` | 删除推理 Key 并清零本机统计 |
| `PUT` / `POST` | `/access-key` | 成对保存账号 AccessKey ID 与 Secret（仅用于签名查额度） |
| `DELETE` | `/access-key` | 清除 AccessKey 对 |
| `GET` / `POST` / `PATCH` | `/settings` | 启停、套餐切换、模型勾选、默认思考档位、上下文窗口覆盖 |
| `POST` | `/connection`（别名 `/connection/test`） | 用 `ark-code-latest` 做一次最小连通性探测 |
| `POST` | `/cache/reset` | 清零本机缓存统计 |

所有写操作校验 `Origin` 与 `Host` 同源。

- **验证边界**：真实上游调用未在本工作区验证（这里没有真实套餐 Key，也没有账号 AccessKey）。离线侧截至本次文档更新只有客户端注册、总览与三语文案的通用测试触及本线路，`test/` 下没有导入 `src/host/volcengine-ark/` 的专属 mock 测试；OpenAPI 签名实现按火山文档写成纯函数但没有对真实账号验证过，套餐额度与模型窗口都以实机为准。

---

## 21. 千帆 Token Plan（百度）：`qianfan-token-plan`

- **鉴权与凭据**：套餐专属 API Key（`Bearer`）。个人版与团队版是两个部署：`https://qianfan.baidubce.com/v2/tokenplan/personal` 与 `https://qianfan.baidubce.com/v2/tokenplan/team`，各自接 `/chat/completions`；一把 Key 在另一部署会被拒。按量 `/v2` 不是套餐，不在此列。凭据落点 `$DSH_HOME/storages/qianfan-token-plan-credentials.json`，设置 `qianfan-token-plan-settings.json`，无账号池。
- **协议与模型目录**：
  - 只接 OpenAI Chat Completions。套餐也答 Anthropic Messages（`.../anthropic/tokenplan/<deployment>`），该基址只作为常量记录，本地没有接线。
  - 套餐不提供 listing，随包 13 条静态表即目录：`qianfan-code-latest`（套餐动态路由）、DeepSeek V4.1 Flash 与 `-1017`、V4 Pro 与 `-0813`、V4 Flash 与 `-0731`、V3.2，以及 GLM 5.3 / 5.3 Flash / 5.2 / 5.1 / 5。表不与实时清单比对。
  - 上下文窗口与输出上限不是套餐公布值，是本机保守预算（如 DeepSeek V4 系列 1M / 65536，GLM 系列 200K / 65536）；图片只声明在 `deepseek-v4.1-flash` 与 `deepseek-v4.1-flash-1017` 两条上，其余按纯文本处理。
  - 思考五档 `none` / `low` / `medium` / `high` / `max` 直选，未选择时不发该字段，超出档位表的模型也不发。这个档位表来自契约文件记录的探针结论（个人版端点接受全部五档，`max` 比 `high` 更深）；本次文档更新没有在本地复现该探针。
- **额度**：`quotaSupported: false`。百度只把用量给控制台会话，套餐 Key 拿不到，卡片直接说明原因，不画空进度条、不显示 0%。

### 宿主路由（`/qianfan-token-plan/api`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/status` | 凭据（脱敏）、部署、模型目录与额度不可读的原因 |
| `PUT` / `POST` | `/credentials` | 保存套餐 API Key |
| `DELETE` | `/credentials` | 删除 Key 并清零本机统计 |
| `GET` / `POST` / `PATCH` | `/settings` | 启停、部署切换（个人版 / 团队版）、模型勾选、默认思考档位、上下文窗口覆盖 |
| `POST` | `/connection`（别名 `/connection/test`） | 用 `qianfan-code-latest` 做一次最小连通性探测 |
| `POST` | `/cache/reset` | 清零本机缓存统计 |

所有写操作校验 `Origin` 与 `Host` 同源。本线路没有 `catalog/refresh`（没有 listing 可拉），也没有 `quota` 路由。

- **验证边界**：真实上游调用未在本工作区验证（这里没有个人版或团队版 Key）。思考档位表来自对个人版端点的直接探针记录，属离线转录；离线侧截至本次文档更新只有客户端注册、总览与三语文案的通用测试触及本线路，`test/` 下没有导入 `src/host/qianfan-token-plan/` 的专属 mock 测试。

---

## 22. LongCat：`longcat`

- **鉴权与凭据**：单一 API Key（`Bearer`），Key 在 `https://longcat.chat/platform/api_keys` 创建。凭据落点 `$DSH_HOME/storages/longcat-credentials.json`，设置 `longcat-settings.json`，目录快照 `longcat-catalog.json`，无账号池。
- **协议与模型目录**：
  - 模型面 `https://api.longcat.chat/openai/v1/chat/completions`。`LONGCAT_ANTHROPIC_BASE`（`https://api.longcat.chat/anthropic`）只作记录，本地没有接线。
  - 目录三级：实时 `GET https://api.longcat.chat/openai/v1/models`（`{ object: list, data: [{ id }] }`）→ 落盘快照 → 随包兜底。listing 只给 id，能力值来自随包表与本机预算。
  - 随包两条：`LongCat-2.5`（1,048,576 上下文、262144 输出、图片输入）与 `LongCat-2.0`（同窗口、131072 输出、纯文本）。随包表不被实时清单过滤，冷启动先读快照。
  - 思考是 `thinking.type` 开关（`none` / `high`）：该字段名对这个厂商没有公开文档，因此只在用户显式选择时发送，默认不发、让上游自己决定。
- **额度**：`quotaSupported: false`。上游没有可读接口，卡片明说。本地没有输入框徽标，所以也不存在胶囊上的缓存命中显示；缓存读 / 写只作为设置卡里的本机统计（`POST /cache/reset` 清零）。

### 宿主路由（`/longcat/api`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/status` | 凭据（脱敏）、目录来源与统计 |
| `PUT` / `POST` | `/credentials` | 保存 API Key，并在后台预热一次目录 |
| `DELETE` | `/credentials` | 删除 Key 并清零本机统计 |
| `GET` / `POST` / `PATCH` | `/settings` | 启停、模型勾选、默认思考档位、上下文窗口覆盖 |
| `POST` | `/catalog/refresh` | 立即拉一次实时目录，并报告 id 序列是否变化 |
| `POST` | `/connection`（别名 `/connection/test`） | 用目录里第一个模型做一次最小连通性探测 |
| `POST` | `/cache/reset` | 清零本机缓存统计 |

所有写操作校验 `Origin` 与 `Host` 同源。

- **验证边界**：真实上游调用未在本工作区验证（这里没有 LongCat Key）。离线侧截至本次文档更新只有客户端注册、总览与三语文案的通用测试触及本线路，`test/` 下没有导入 `src/host/longcat/` 的专属 mock 测试；`thinking.type` 字段名与图片支持都以实机为准。

---

## 23. 小米 MiMo Token Plan：`xiaomi-mimo`

- **鉴权与凭据**：Token Plan API Key（`Bearer`），三个区域站点：中国站 `https://token-plan-cn.xiaomimimo.com`、新加坡站 `https://token-plan-sgp.xiaomimimo.com`、欧洲站 `https://token-plan-ams.xiaomimimo.com`，都在 `/v1` 下接 `/chat/completions`。区域是存储设置而不是从 Key 推断：一把 Key 只在它自己区域的站点有效。按量站点 `api.xiaomimimo.com` 是另一个产品，不在此列。凭据落点 `$DSH_HOME/storages/xiaomi-mimo-credentials.json`，设置 `xiaomi-mimo-settings.json`，无账号池。
- **协议与模型目录**：
  - 只走 Chat Completions（`/v1/chat/completions`）。`/v1/responses` 与 `/anthropic` 只出现在端点结构体里，本地没有调用点。
  - 随包区域表两条：`mimo-v2.6-pro` 与 `mimo-v2.6-flash`，三个区域列出的两款相同；1,048,576 上下文、131072 输出、支持图片。表是实时清单的占位，不与实时清单互相过滤。
  - 上游没有公布思考档位表，因此表里档位为空：**不发任何思考字段**，也不猜一个梯子出来。
  - 图片按本机保守像素预算处理（最小 65536、最大 16777216、默认 2621440 像素），这是本地策略而不是小米公布的限额。
- **额度**：`quotaSupported: false`。Token Plan 没有可读接口，卡片明说，不显示伪造的 0%。

### 宿主路由（`/xiaomi-mimo/api`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/status` | 凭据（脱敏）、区域、模型目录与额度不可读的原因 |
| `PUT` / `POST` | `/credentials` | 保存 Token Plan API Key |
| `DELETE` | `/credentials` | 删除 Key 并清零本机统计 |
| `GET` / `POST` / `PATCH` | `/settings` | 启停、区域切换（中国 / 新加坡 / 欧洲）、模型勾选、默认思考档位、上下文窗口覆盖 |
| `POST` | `/connection`（别名 `/connection/test`） | 用 `mimo-v2.6-flash` 做一次最小连通性探测（最省额度的一款） |
| `POST` | `/cache/reset` | 清零本机缓存统计 |

所有写操作校验 `Origin` 与 `Host` 同源。

- **验证边界**：真实上游调用未在本工作区验证（三个区域都没有真实 Key）。离线侧截至本次文档更新只有客户端注册、总览与三语文案的通用测试触及本线路，`test/` 下没有导入 `src/host/xiaomi-mimo/` 的专属 mock 测试；区域可用性与像素预算都以实机为准。

---

## 24. 腾讯 TokenHub（Token Plan）：`tencent-tokenhub`

- **鉴权与凭据**：套餐推理 Key（设置卡提示形如 `sk-tp-` 开头，`Bearer`）。两个部署：中国站 `https://tokenhub.tencentmaas.com`、全球站 `https://tokenhub-intl.tencentmaas.com`；模型面 `/plan/v3/chat/completions`，Anthropic 面 `/plan/anthropic`（只作常量记录，本地没有接线）。按量 `/v1` 没有套餐窗口，不在此列。凭据落点 `$DSH_HOME/storages/tencent-tokenhub-credentials.json`（可另存账号 SecretId / SecretKey），设置 `tencent-tokenhub-settings.json`，无账号池。
- **协议与模型目录**：
  - 只接 OpenAI Chat Completions。套餐不提供 listing（`/plan/v3/models` 未在上游文档公布），随包双站静态表 25 条即目录，按部署筛选：`tc-code-latest`、`hy3`、`glm-5.4`、`kimi-k2.6` 只在中国站列出，`auto`、混元 4 与 4 Flash、GLM 5.3 系、Kimi K3 系、DeepSeek V4 系、MiniMax M3 系、MiMo V2.6 两站都有。
  - 窗口与输出是本机保守预算（如 GLM / DeepSeek 1M / 131072，混元 4 系列 256K / 16384）；上游没有声明哪个套餐模型接受图片，因此一律按纯文本处理，宁可标未验证也不猜能力。
  - 思考是开关而不是梯子：`none`（关闭）与 `high`（开启，强度交上游）；不发时用上游默认。
- **额度**：只有企业版有控制面接口。云 API 用 `DescribeTokenPlanList` / `DescribeTokenPlan` 回答套餐用量，`TC3-HMAC-SHA256` 签名，service `tokenhub`、version `2026-03-22`、region 中国站 `ap-guangzhou` / 全球站 `ap-singapore`，用账号 SecretId / SecretKey 签，绝不用套餐自己的 `sk-tp-` Key。个人版没有任何接口，卡片说明原因而不是画一个 0%。SecretId / SecretKey 经 `secret-key` 路由成对保存或清除，只发往控制面，不进任何 web 响应。

### 宿主路由（`/tencent-tokenhub/api`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/status` | 凭据（脱敏）、部署、模型目录与 SecretId 是否已配置 |
| `GET` | `/quota` | 读企业版套餐窗口（个人版返回不可读原因） |
| `PUT` / `POST` | `/credentials` | 保存套餐推理 Key（可同时成对带上 SecretId / SecretKey） |
| `DELETE` | `/credentials` | 删除 Key 并清零本机统计 |
| `PUT` / `POST` | `/secret-key` | 在已保存的推理 Key 上单独补 SecretId / SecretKey |
| `DELETE` | `/secret-key` | 清除 SecretId / SecretKey |
| `GET` / `POST` / `PATCH` | `/settings` | 启停、部署切换、模型勾选、默认思考档位、上下文窗口覆盖 |
| `POST` | `/connection`（别名 `/connection/test`） | 用 `tokenhub-code-latest` 做一次最小连通性探测 |
| `POST` | `/cache/reset` | 清零本机缓存统计 |

所有写操作校验 `Origin` 与 `Host` 同源。SecretId 与 SecretKey 必须成对提供，或都不提供。

- **验证边界**：真实上游调用未在本工作区验证（两个部署都没有真实套餐 Key，也没有企业版 SecretId / SecretKey）。离线侧截至本次文档更新只有客户端注册、总览与三语文案的通用测试触及本线路，`test/` 下没有导入 `src/host/tencent-tokenhub/` 的专属 mock 测试；TC3 签名按腾讯云文档写成纯函数但没有对真实账号验证过，企业版窗口数字以实机为准。

---

## 25. 阿里云百炼（Token Plan）：`alibaba-token-plan`

- **鉴权与凭据**：套餐推理 Key（设置卡提示形如 `sk-sp-` 开头，`Bearer`）。一条线路三个部署，表驱动，不写三条分支：百炼中国站 `https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1`、阿里云国际站 `https://token-plan.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1`、Qwen Cloud `https://token-plan.maas.qwencloudapi.com/compatible-mode/v1`，各自接 `/chat/completions`；Anthropic 面 `.../apps/anthropic/v1/messages` 只作常量记录，本地没有接线。三种部署的 Key 互不通用。凭据落点 `$DSH_HOME/storages/alibaba-token-plan-credentials.json`（可另存账号 AccessKey 对），设置 `alibaba-token-plan-settings.json`，无账号池。
- **协议与模型目录**：
  - 只接 OpenAI Chat Completions。套餐不提供可用 listing：`/compatible-mode/v1` 是套餐自己的推理面，连 listing 也要套餐 Key；控制台按产品页而不是 API 列模型。随包 16 条静态表即目录：`auto` 动态路由、Qwen4 Max 与 Max Preview、Qwen3.8 Max / Flash、Qwen3.7 Max / Plus、Qwen3.6 Flash、DeepSeek V4.1 Flash（含 1214、1017 快照）、V4 Pro（含 0813 快照）、V4 Flash 0731、GLM 5.3 / 5.2，三部署共用。
  - 窗口与输出是本机保守预算（如 GLM / DeepSeek 1M / 131072、Qwen3.8 Max 256K / 65536），每个模型都可在设置卡覆盖；图片只为有官方视觉说明的 Qwen 家族与 DeepSeek V4.1 Flash 等条目声明。
  - 思考是开关而不是梯子：`enable_thinking` 的 `none`（关闭）与 `high`（开启，强度交上游）。
- **额度**：百炼与阿里云国际站两个部署可读。用账号 AccessKey 对按 `ACS3-HMAC-SHA256` 调 `GenerateCLIAccessToken`（version `2026-02-10`、路径 `/modelstudio/cli/generateAccessToken`）换 console token，再用它请求控制台网关 `zeldaHttp.apikeyMgr./tokenplan/personal/api/v2/usage`（product `sfm_bailian`）读 5 小时 / 周 / 月窗口。Qwen Cloud 在该来源里没有控制面路由，`quotaReadable: false`，卡片直接说明。推理 Key 本身被控制台拒绝，所以没有 AccessKey 时只给占位说明，不给 0。

### 宿主路由（`/alibaba-token-plan/api`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/status` | 凭据（脱敏）、部署、模型目录、AccessKey 与额度可读性 |
| `GET` | `/quota` | 读当前部署的套餐窗口 |
| `PUT` / `POST` | `/credentials` | 保存套餐推理 Key |
| `DELETE` | `/credentials` | 删除 Key 并清零本机统计 |
| `PUT` / `POST` | `/access-key` | 成对保存账号 AccessKey ID 与 Secret（仅用于签名查额度） |
| `DELETE` | `/access-key` | 清除 AccessKey 对 |
| `GET` / `POST` / `PATCH` | `/settings` | 启停、部署切换（百炼 / 阿里云 / Qwen Cloud）、模型勾选、默认思考档位、上下文窗口覆盖 |
| `POST` | `/connection`（别名 `/connection/test`） | 用 `qwen3.8-flash` 做一次最小连通性探测 |
| `POST` | `/cache/reset` | 清零本机缓存统计 |

所有写操作校验 `Origin` 与 `Host` 同源。

- **验证边界**：真实上游调用未在本工作区验证（三个部署都没有真实套餐 Key 与 AccessKey）。离线侧截至本次文档更新只有客户端注册、总览与三语文案的通用测试触及本线路，`test/` 下没有导入 `src/host/alibaba-token-plan/` 的专属 mock 测试；ACS3 签名没有公开向量可比对，「与厂商完全一致」这一点明确未验证。

---

## 26. OpenCode Zen：`opencode-zen`

- **鉴权与凭据**：全仓库唯一「未配置也能用」的线路：免费模型不要 Key，付费模型才用 Key。没有 Key 时**不发** `Authorization` 头（空 bearer 与匿名是两个不同请求），有 Key 时发 `Bearer`。凭据落点 `$DSH_HOME/storages/opencode-zen-credentials.json`，设置 `opencode-zen-settings.json`，目录快照 `opencode-zen-catalog.json`；单 Key、无账号池。
- **协议与模型目录**：
  - 三种形状 `chat-completions` / `responses` / `messages`，按目录条目声明的形状选择，不按模型名猜。基础地址只有 `https://opencode.ai/zen/v1`（Chat 与 Responses）与 `https://opencode.ai/zen`（Messages）；目录里自带的 base URL 一律不采信，只有这两个文档来源会收到用户的 Key。设置页可把默认协议改为三种形状之一，手动锁定后严格按所选协议发送、上游拒绝直接报错且不自动回退。
  - **请求压缩**：发往官方 `/zen/` 的 Chat、Responses、Messages 大 JSON POST 用 gzip 并移除手工 `Content-Length`；失败或编码被拒后同账号原文重发一次并暂停压缩 30 分钟。`DSH_OPENCODE_ZEN_REQUEST_COMPRESSION=0` 可关闭。
  - 非 Chat 形状被上游明确拒绝时，在产生流输出前静默回退 Chat 一次，并把这次回退记住，避免每轮都撞一次。上下文溢出与普通 400 不算形状不支持，一律上抛。Responses 面支持摘要的 GPT 模型请求 `summary: 'auto'`，网关明确拒绝时只重试一次不带摘要；断流与裸失败帧按 `SERVER_ERROR` 重试，终态帧后主动取消剩余读取。
  - 目录是实时公开的 `GET https://opencode.ai/zen/v1/models`（不需要凭据）+ 落盘快照；只保留本线路能承载的协议形状，条目没有声明的思考档位不会发送（一般模型只认 `minimal` / `low` / `medium` / `high`）。免费条目在卡片上直接标出来，而不是先要一把 Key。
  - **Claude 5.6（2026-12-22）**：公开目录的 `claude-opus-5-6` 与 `claude-sonnet-5-6` 只声明 Anthropic Messages，均为 1M 上下文、128K 最大输出、图文输入、`low/medium/high/xhigh/max` 五档，冷启动目录也同步加入这两款付费模型。未选档位时发送自适应思考并省略 `output_config.effort` 以保留服务端默认 `medium`；显式选择 `xhigh` / `max` 时原值透传，且不发送 temperature。
  - 会话亲和用稳定的 `x-opencode-session`（`ses_dsh_` + 会话哈希）：同一 DSH 会话保持不变，辅助请求用独立标识。
- **额度**：没有套餐窗口，状态 DTO 里也没有额度字段，所以任何地方都不显示剩余额度。本地也没有输入框徽标；缓存读 / 写与本机统计留在设置卡（`POST /cache/reset` 清零）。

### 宿主路由（`/opencode-zen/api`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/status` | 目录、协议形状分布、凭据是否为免费模式、本机统计 |
| `POST` / `PATCH` | `/settings` | 启停、模型勾选、默认思考档位、上下文窗口覆盖 |
| `PUT` / `POST` | `/credentials` | 保存付费模型用的 API Key |
| `DELETE` | `/credentials` | 删除 Key（免费模型仍可用） |
| `POST` | `/connection`（别名 `/connection/test`） | 对指定模型（默认 `big-pickle`）做一次最小探测，可无 Key |
| `POST` | `/models/refresh` | 立即重拉公开目录 |
| `POST` | `/cache/reset` | 清零本机缓存统计 |

所有写操作校验 `Origin` 与 `Host` 同源。

- **验证边界**：真实上游调用未在本工作区验证（免费模型也没有实机跑过）。离线侧截至本次文档更新只有客户端注册、总览与三语文案的通用测试触及本线路，`test/` 下没有导入 `src/host/opencode-zen/` 的专属 mock 测试；免费与付费的计费边界、目录里声明的形状是否都被上游兑现，都要实机确认。

---

## 27. ChatGPT API：`chatgpt-api`

- **鉴权与凭据**：账号池内每个账号独立保存 OpenAI API Key 与 Base URL（默认 `https://api.openai.com`，可换成任意 http/https 端点）。只发 `Bearer`，不带 ChatGPT 订阅的账号头、beta 头或 turn-state。落点：号池 `chatgpt-api-pool.json`、设置 `chatgpt-api-settings.json`、会话亲和 `chatgpt-api-affinity.json`（只存会话哈希与账号 id）、目录快照 `chatgpt-api-catalog.json`。`401` / `403` 把账号标为失效，`429` / `5xx` / `408` 冷却后换号（`429` 遵守 `Retry-After`，上限 15 分钟），`400` 不跨账号重试。
- **协议与模型目录**：
  - 只走 `/v1/responses`，没有 Chat Completions 回退：这条线路就是原生 Responses API，不是订阅端点。
  - 请求体带 `include: [reasoning.encrypted_content]`、推理强度与摘要、`text.verbosity`、`max_output_tokens`；支持摘要的模型默认请求 `summary: 'auto'`，网关以 400/422 明确拒绝该字段时去掉摘要重试一次；图片以 data URL 内联，单次请求图片预算 **1,500,000 字节**（按实际发送的 base64 计），单图自身超限时先派生缩小版本再计算预算。
  - 目录：当前账号 `GET /v1/models` + 按 Key 与端点指纹隔离的快照 + 随包兜底（复用 Codex 目录）；GPT-6.2 / 6.3 按 500K、其他已知 GPT-6 / GPT-5 按 Codex 水位或各自窗口，非 GPT 模型沿用自身窗口；未知 GPT-5/6 id 使用共享 272K 窗口，其他未知 id 用 128K 上下文 / 16384 输出保守值，可在设置卡覆盖。GPT 路由的压缩输出预留最多 32,768，`compact_threshold` 随实际窗口计算。
  - 缓存与优先级：GPT-5.6+ 用 `prompt_cache_options.ttl`（`30m` / `12h`），文档列出可用的旧模型才发 `prompt_cache_retention: 24h`，更旧的模型才发 `prompt_cache_key`；快速模式发 `service_tier: priority`。同一 DSH 会话优先复用上次账号，只有该账号冷却或失效才换号。
  - 服务端压缩默认开：请求带 `context_management: [{ type: compaction, compact_threshold: 阈值 token 数 }]`（[默认 80%](#云端压缩阈值)），窗口与告知 DSH 的值一致（用户覆盖优先，其次 GPT 共享默认和目录值）；响应里的加密 compaction 项随输出项保存并在下一轮历史最前回放，只回放本线路 provider 标记的项。端点以 400 明确拒绝该字段时，同一次调用内去掉字段重试，并把拒绝记到进程结束。界面显示[压缩完成提示](#远程压缩提示)。
- **额度**：本线路不显示额度或余额（也不显示输入框徽标，本地没有该 UI）；设置卡只有缓存读 / 写与命中率这类本机统计，没有明细的请求显示为未计量，不伪造 0%。

### 宿主路由（`/chatgpt-api/api`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/status` | 账号（脱敏）、主账号端点、模型目录与统计 |
| `POST` | `/settings` | 启停、模型勾选、默认思考档位与摘要、verbosity、快速模式、服务端压缩、缓存 TTL、端点（写回主账号） |
| `POST` | `/accounts` | 号池操作：`save`（新增或替换，先向 `/v1/models` 验证）/ `strategy` / `set-primary` / `delete` / `clear-cooldown` / `clear-auth` |
| `POST` | `/test` | 对指定账号或当前账号做一次连通性探测 |
| `POST` | `/catalog/refresh` | 立即重拉 `/v1/models` |

所有写操作校验 `Origin` 与 `Host` 同源。本线路没有 `quota`、`cache/reset` 与 `connection/test` 路由。

- **验证边界**：真实上游调用未在本工作区验证（这里没有真实 OpenAI API Key）。离线侧截至本次文档更新只有客户端注册、总览与三语文案的通用测试触及本线路，`test/` 下没有导入 `src/host/chatgpt-api/` 的专属 mock 测试；真实服务端压缩、优先服务层额度与各模型实际上限都要实机确认。

---

## 28. Grok：`grok`

- **鉴权与凭据（两条上游、一个入口）**：
  - 订阅侧：官方 Grok Build 设备码 OAuth（`https://auth.x.ai`，client id `b1a00492-073a-47ea-816f-4c329264a828`，referrer `grok-build`），推理打订阅代理 `https://cli-chat-proxy.grok.com/v1`，并额外带 `x-xai-token-auth: xai-grok-cli`、`x-grok-client-version: 1.0.45`、`x-grok-client-identifier`、`x-grok-agent-id`。
  - API Key 侧：xAI 公开 API `https://api.x.ai/v1`，只发 `Bearer`，不带任何订阅头。两条上游计费独立。
  - 只读导入本机 `~/.grok/auth.json`（`GROK_AUTH_PATH` 可覆盖路径），绝不写回官方文件；刷新后的令牌只进本插件存储。
  - 落点：单账号 `$DSH_HOME/storages/grok-credentials.json`（Windows DPAPI / macOS Keychain / Linux Secret Service）、号池 `grok-pool.json`、设置 `grok-settings.json`、目录快照 `grok-catalog.json`。号池按订阅身份或 API Key 摘要去重，支持主备 / 轮流 / 固定三种策略、设主账号、单账号删除与冷却清理。
- **协议与模型目录**：每个模型条目声明 `apiBackend`：`responses` 走 `/responses`，`chat-completions` 走 `/chat/completions`。随包 `grok-4.6` 与 `grok-4.5`（500K 上下文、64K 输出、图片、思考三档 `low` / `medium` / `high`）默认走 Responses。实时 `GET /v1/models` → 落盘快照 → 随包兜底三级，冷启动先读快照。Responses 面沿用模型自己的推理档位，不额外请求摘要；断流与裸失败帧归为可重试的 `SERVER_ERROR`，并已加入 Grok 的重试码集合。
- **会话亲和与缓存**：`x-grok-conv-id` 与 `x-grok-session-id` 固定同一会话的服务端亲和；xAI 自动做前缀缓存但未公布 TTL，本地 5 分钟只用于预热启发，不发 keepalive，命中量只读 `cached_tokens`。
- **额度**：尽力读订阅代理的 `/v1/billing?format=credits`，只有 `creditUsagePercent` 存在才显示；失败时回落 grok.com 的 gRPC-web 计费接口（`GrokBuildBilling/GetGrokCreditsConfig`，可用设置页粘贴的 grok.com Cookie 头，Cookie 只进宿主加密存储、不参与推理）；团队账号返回 `No personal team` 时明确显示团队额度不可用，不伪造个人数值。该计费契约非公开，可能随上游变化。
- **媒体工具：本地没有**。契约文件里还留着 `grok_imagine_image` 与 `grok_imagine_video` 两个常量、端点 helper（`/images/generations`、`/images/edits`、`/videos/generations`、`/videos/{id}`）也还在，但没有任何工具注册代码引用它们：本插件不注册生图 / 生视频工具，也没有媒体预算设置。上游文档的 Imagine 一节不适用于本地。

### 宿主路由（`/grok/api`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/status` | 账号（脱敏）、认证模式、模型目录、额度与团队信息 |
| `PUT` / `POST` | `/credentials` | 用 xAI API Key 入池（`api-key` 模式） |
| `DELETE` | `/credentials` | 清空号池与单账号凭据，重置统计与额度缓存 |
| `POST` | `/accounts` | 号池操作：`set-primary` / `delete` / `clear-cooldown` / `strategy` |
| `POST` | `/login/start` | 启动设备码 OAuth，返回验证码与链接 |
| `POST` | `/login/poll` | 轮询一次设备码结果，成功后预热目录与额度 |
| `POST` | `/login/import` | 只读导入 `~/.grok/auth.json` 并作为账号入池 |
| `GET` / `POST` / `PATCH` | `/settings` | 启停、模型勾选、默认思考档位、上下文窗口覆盖 |
| `POST` | `/catalog/refresh` | 立即重拉 `/v1/models` |
| `POST` | `/connection`（别名 `/connection/test`） | 一次最小连通性探测 |
| `POST` / `PUT` | `/cookie` | 保存 grok.com Cookie 头（只用于额度回退） |
| `DELETE` | `/cookie` | 清除已保存的 Cookie |
| `GET` | `/quota` | 读订阅额度 |
| `POST` | `/cache/reset` | 清零本机缓存统计 |

所有写操作校验 `Origin` 与 `Host` 同源。

- **验证边界**：真实上游调用未在本工作区验证（这里既没有真实订阅账号，也没有 xAI API Key）。离线侧截至本次文档更新只有客户端注册、总览与三语文案的通用测试触及本线路，`test/` 下没有导入 `src/host/grok/` 的专属 mock 测试；设备码、刷新、订阅推理、Cookie 计费与团队额度都要实机确认。

---

## 29. Sub2API：`sub2api`

- **鉴权与凭据**：每个账号绑定一个自托管 Sub2API 部署 URL（默认 `http://127.0.0.1:8080`）与一把 API Key。URL 规范化会丢掉尾部 `/v1`（网关的 `/v1` 由本线路自己拼），拒绝带用户名 / 密码、查询串或 fragment 的地址，允许纯 http（局域网自建是正当场景）。落点：号池 `$DSH_HOME/storages/sub2api-pool.json`、设置 `sub2api-settings.json`、目录快照 `sub2api-catalog.json`；主备 / 轮流 / 固定三种策略复用共享号池内核。
- **协议与模型目录**：
  - 默认 `auto` 按**模型**选协议：Claude 系列走 `messages`，GPT / Codex / o 系列走 `responses`，DeepSeek 及其他模型走 `chat`；设置页还可为整条线路设默认协议，并在单个账号上覆盖为跟随线路、自动或具体协议。默认「自动」下原生入口被上游明确拒绝（协议不支持一类的 4xx）时，在产生流输出前回退 Chat 并记住结果；只要最终协议来自线路或账号的具体选择就严格生效、拒绝直接报错且不自动回退。
  - 四个端点是 `/v1/responses`、`/v1/chat/completions`、`/v1/messages` 与 `/v1beta/models/<model>:streamGenerateContent?alt=sse`。上下文溢出、超限与普通 400 不算协议不支持。
  - **请求压缩**：最终序列化后的 Responses、Messages、Chat Completions 与 Gemini 模型 POST 大 JSON 用 zstd 并发送 `Content-Encoding: zstd`；失败或编码被拒后同账号原文重发一次并暂停压缩 30 分钟。`DSH_SUB2API_REQUEST_COMPRESSION=0` 可关闭。
  - 目录：当前 Key 的 `GET /v1/models`，OpenAI、Anthropic、Gemini 三种 listing 形状都能读；上游显式给出的上下文、输出与图片能力优先，缺失时对常见模型用内置事实补全（GPT-6.3 / 6.2 / 5.x、Claude、Gemini、DeepSeek、Kimi、GLM 等），未知模型仍用 128K 上下文 / 8192 输出保守值；快照按账号隔离。设置页可用「默认思考档位」覆盖全局默认，模型不支持时回退自身默认值。Responses 面对支持摘要的 GPT 模型请求 `summary: 'auto'`，网关明确拒绝时只重试一次不带摘要；带厂商前缀的 id 仍按同一模型做前缀缓存判断。
  - 号池允许不同模型组的 Key 共存：保存新 Key 不再要求覆盖当前目录；请求时先解析该 Key 的目录，不支持当前模型的账号会被跳过，继续尝试下一个账号。
  - 缓存与压缩：Responses 与 OpenAI 模型的 Chat 面发稳定的 `prompt_cache_key`，Messages 面发 `metadata.user_id`；本地没有可确认的 TTL 或预热契约，因此不发 keepalive、不声称命中率。Responses 面在 GPT / Codex 模型上启用 remote compaction v2（`x-codex-beta-features: remote_compaction_v2`），检查点按 Key 与部署作用域随 assistant 回放；压缩窗口遵循用户覆盖，[云端压缩阈值](#云端压缩阈值)默认 80%，触发用量以上一次服务端计数加本地估算增量计算，刚压缩的回答不写计数锚点。上游拒绝检查点时删掉该轮检查点、按完整历史重试。Anthropic Messages 在 `message_stop` 前断流按 `STREAM_CLOSED` 重试；Responses 面的裸失败帧、`upstream_stream_read_error`、`upstream_error` 与 `stream_error` 归为可重试的 `SERVER_ERROR`，断流发生在工具调用开始之后也不会补成完整调用。界面显示[压缩完成提示](#远程压缩提示)。
- **额度**：推理网关没有套餐用量接口，状态 DTO 里也没有额度字段，卡片明确说明，不画额度条也不显示 0%。

### 宿主路由（`/sub2api/api`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/status` | 账号（脱敏）、账号选择模式、按模型协议、模型目录与本机统计 |
| `GET` | `/settings` | 与 `/status` 同一份只读视图 |
| `POST` / `PATCH` | `/settings` | 启停、模型勾选、上下文窗口覆盖、默认思考档位 |
| `POST` | `/accounts` | 号池操作：`save`（先验证部署；不要求覆盖其他 Key 的模型）/ `strategy` / `set-primary` / `delete` / `clear-cooldown` / `clear-auth` |
| `POST` | `/connection/test`（别名 `/test`） | 对指定账号或当前账号做一次连通性探测 |
| `POST` | `/catalog/refresh` | 立即重拉 `/v1/models` |
| `POST` | `/cache/reset` | 清零本机缓存统计 |

所有写操作校验 `Origin` 与 `Host` 同源。

- **验证边界**：真实上游调用未在本工作区验证（这里没有可连的 Sub2API 部署）。离线侧已有目录、四协议 mapper、按模型协议、默认思考档、跨模型组 Key、会话种子、账号池与设置卡的 mock 测试；某个部署的转换层是否完整支持原生入口，以那个部署的实际行为为准。

## 30. 华为云 CodeArts（码道）：`codearts`

- **登录**：设置页发起 OAuth2 授权，PKCE verifier 与 DPoP P-256 私钥只留在宿主；回调由宿主的本地回环服务接收（GET 与 POST 表单两种形状都接），卡片只轮询流程状态。refresh token 与 DPoP 私钥绑定，两者一起加密存储；刷新时保留旧 refresh token，避免一次竞态把账号登出。响应 200 但没有临时 AK/SK 一律判失败——那是上游的半成品响应，不是成功。
- **请求**：聊天走 CodeArts 的 OpenAI 兼容端点，但必须用 STS 临时 AK/SK 做华为云 `SDK-HMAC-SHA256` 签名并附 `x-auth-token`。`Chat-Id` / `Session-Id` 在签名之后追加——`Session-Id` 被签进去上游会拒收。每个账号使用固定的 `x-ot-session-id` / `user-session-id`，同一账号复用一条上游会话，绕开每账号 3 个并发会话的上限。
- **目录**：登录后读账号的 `/v1/model/builtin`，并用 `allSettled` 合并 agent-center 与福利网关两路发现，`/v1/model/thinking-variants` 补思考档位；随包保守表兜底（裸 `deepseek-v4.1-flash` 按 131K 文本窗口 / 65K 输出 / 不支持图片处理，那是实测值，不要抬成 1M）。目录落盘快照，离线冷启动仍有模型可选；模型勾选白名单只对实时目录生效，兜底表不会被白名单挡掉。设置页支持模型勾选与上下文窗口覆盖。状态路由先返回答案、再把目录与额度的刷新排到后台，一次状态轮询不会变成一次网络加载测试；只有目录指纹真的变了才发 `llm/adapters-updated`。
- **额度**：读 `/snap-manager/v1/statistics/plugin` 的积分指标；总量缺失或为 0 时显示未知，不画 0% 进度条。额度读取失败不阻断聊天，卡片按 `diagnostics` 报出读取失败。
- **错误分类**：`TM.00001041` 归为 `RATE_LIMIT` 并冷却 15 秒；401/403 与 429 各自换一次号后仍失败才向上报。
- **账号池**：复用共享 `AccountPoolCore`。身份取 `userId` / `userName`（`domainId` 是租户级，不能当身份）；STS 到期前 5 分钟刷新；支持主账号、顺序/轮询/粘性、冷却清除、失效重登与删除，摘要带 userName / domainId / planName 与单账号额度。
- **落点**：号池 `$DSH_HOME/storages/codearts-credentials.json`（Windows DPAPI / macOS Keychain / Linux Secret Service，`0600`），设置 `$DSH_HOME/storages/codearts-settings.json`。

### 宿主路由（`/codearts/api`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/status` | 账号（脱敏）、模型目录、额度与登录流程状态；刷新排在答案之后 |
| `POST` | `/login/start` / `/login/cancel` / `/login/callback` | 发起、取消与手工提交回调地址 |
| `GET` | `/login/status` | 轮询登录流程 |
| `GET` / `POST` | `/settings` | 启停、模型勾选、上下文窗口覆盖、默认思考档位 |
| `POST` | `/accounts` | 号池操作：`strategy` / `set-primary` / `clear-cooldown` / `delete` / `relogin` |
| `POST` | `/catalog/refresh` / `/quota/refresh` | 立即重拉目录 / 额度 |
| `POST` | `/connection/test` | 手动连通性检查 |

所有写操作校验 `Origin` 与 `Host` 同源。

- **验证边界**：登录、签名与聊天端点来自上游 dsh-codearts 1.4.18 与 CodeArts2API 的公开实现；本工作区没有华为云账号，真实登录与聊天未做外网验收。OAuth 与模型网关来自客户端协议而非公开 API，上游变更时可能需要重新登录或等待线路适配。离线侧覆盖 mapper、签名/协议形状、adapter 与设置卡共 30 个用例，外加俄语字典与包完整性检查。

---

## 31. Vercel Token Pass：`vercel-token-pass`

- **鉴权与凭据**：单个 Vercel AI Gateway API Key，以 `Authorization: Bearer` 发送；只存宿主加密凭据（`$DSH_HOME/storages/vercel-token-pass-credentials.json`），无 OAuth、无账号池。设置页提醒普通 AI Gateway Key 可能按 Gateway 余额计费，需要创建限定 Token Pass 的 Key；连接测试只确认 Key 与路由可用，不证明计费归属。
- **协议与请求**：固定发 `https://ai-gateway.vercel.sh/v1/chat/completions`（OpenAI Chat Completions）。带稳定的 `x-session-affinity`；`cacheEnabled` 开启时发送 `caching: 'auto'` 并参与前缀协调。推理档位支持 `none/low/medium/high/xhigh/max`，按模型声明发 `reasoning.effort`；图片 detail 支持 `low/auto/high`。
- **模型目录**：公开 AI Gateway `/v1/models` 只补充 Vercel 文档列出的 Token Pass featured 模型（内置 8 条：Kimi K3、Kimi K3.1 Pro、GLM 5.3、GLM 5.3 Flash、DeepSeek V4.1 Flash 三款（含 1017、1214 快照）、Amazon Ergo 1.0），不把按量付费模型加入。5 分钟本地快照 + 随包兜底，未保存 Key 也能刷新。设置卡支持模型勾选、默认思考档位、逐模型上下文窗口覆盖、图片 detail、自动缓存标记与缓存统计。
- **额度**：没有 API Key 可读的 Token Pass 额度接口，`quotaSupported: false`；设置卡明确说明，不画额度条也不显示余额。输入框右侧只显示缓存命中率徽标（60 秒刷新）。
- **宿主路由（`/vercel-token-pass/api`）**：`GET /status`、`GET/POST/PATCH /settings`、`PUT/POST/DELETE /credentials`、`POST /connection/test`、`POST /catalog/refresh`、`POST /cache/reset`；所有写操作校验 `Origin` 与 `Host` 同源。
- **验证边界**：离线覆盖目录、mapper、路由、设置存储与设置卡；没有真实 Vercel Key，真实网关调用未做外网验收。

## Composio Arena（`composio`，实验）

- **认证与调用**：使用 Composio Dashboard 的已登录会话（加密保存 `orgSlug` 与 `wos-session`），支持多账号池与 JSON 批量导入；可粘贴导出的 `/api/arena` 请求头、`wos-session`、旧会话 JSON，或账号数组 / `{accounts:[...]}`，仅提取保存 `wos-session` 与组织标识。组织 slug 兼容 `.`、`+` 等正常符号。号池对 401/403 标记账号失效、对 429 冷却并切换；5xx 不切换。换号后丢弃旧云端会话映射，以完整本地上下文和完整工具协议重建会话。以包含文本与可选图片文件部件的消息 POST `/api/arena`，解析 AI SDK UI SSE；同一账号的 DSH 会话自动续用已建立的云端会话，只发送新增消息及新增图片。客户端自定义的 `tools` 定义会被忽略，因此 DSH 工具通过受控文本协议桥接，而不是伪装成原生工具。项目 `ak_` Key 属于 Tool Router，不能访问这组 Dashboard Arena 模型。
- **模型**：13 个当前页面可用模型：GPT-6.1 Sol、GPT-6.2 Sol、GPT-6.2 Astra、GPT-6.3 Astra、Claude Opus 5.5、Gemini 4 Argon/Carbon/Hydrogen/Neon、Muse Wonder、Kimi K3.1 Pro、DeepSeek V4 Pro、Gemma 4 31B；不暴露页面中已排除的 Claude Fable 5.2。各模型按自身支持列表提供 `none/minimal/low/medium/high/xhigh/max` 的适用子集。除 DeepSeek V4 Pro 仅接受文本外，其余 12 个模型按 Vercel AI Gateway 公开能力元数据声明图片输入；线路只转发对话中的 PNG、JPEG、GIF 或 WebP 图片，不扩展 PDF、视频或图片输出。
- **窗口与能力**：从 Vercel AI Gateway 公开模型目录核对 2026-12-21 的真实上下文与最大输出：GPT-6.1/6.2 Sol、6.2/6.3 Astra 为 1,050,000 / 128,000；Claude Opus 5.5 为 1,000,000 / 128,000；Gemini 4 Argon/Carbon/Hydrogen/Neon 为 1,000,000 / 1,000,000；Muse Wonder 为 1,048,576 / 1,048,576；Kimi K3.1 Pro 为 1,000,000 / 262,144；DeepSeek V4 Pro 为 1,048,600 / 1,048,600；Gemma 4 31B 为 256,000 / 131,072。输出上限极大时，DSH 默认请求预算采用不挤占输入的保守值（当前为 131,072），仍允许在预算内显式请求更高输出。上下文覆盖最小 4,416。图片由主机附件服务读取为请求版本并作为 AI SDK `file` 部件随文本发送，明文提示词只保留图片位置标记，不含 base64；每张图在本地位图估算中按 1,600 tokens 保守预留，不是上游视觉 token 的精确计量。usage 按 DSH 不重叠计数映射。
- **续聊与恢复**：主对话按 DSH `sessionId` 建立主机私有映射，保存远端会话 ID、模型、思考档位、已发送消息数与摘要、工具目录 Fingerprint 与首次完整协议是否已注入；助手/工具循环和后续用户轮次只发送尚未出现在云端的本地消息与新图片。重启后映射仍可复用；模型或思考档位改变、编辑/回滚导致前缀变化、云端会话失效（404）时自动新建远端会话并重发完整本地上下文与历史图片。非 404 失败保留映射供重试，避免把一次请求拆成多个云端会话。辅助请求不占用对话映射。
- **本地工具桥接**：模型可请求调用 DSH 提供的本地工具。插件发送完整工具名、说明与 JSON Schema，并只解析符合 `<dsh_local_tool_call>` 协议的文本为 DSH `tool-call` 块。回复中的未声明工具、畸形或不完整调用不会转发任何可执行块；适配器在同一远端会话内追加纠正提示，只列出本次允许的顶层工具名并要求重答，最多两次，仍无效才报错。原生服务端工具事件仍直接拒绝，被拒绝轮次的上游用量并入报告。完整协议只在一个云端会话首次提供本地工具时注入一次；后续目录变化只在该会话内发送新的工具目录，不重复整段协议。调用由 DSH 在本机按原有权限与审批流程执行，工具结果和失败状态进入下一轮文本。下游只能取得实际执行后回传的结果，不能直接访问文件系统或自行执行命令。
- **路由与存储**：`/composio/api` 提供 status、credentials、settings、connection、accounts；账号池使用主机加密存储，旧单 Key 槽位自动迁移并镜像当前主账号。会话与 Cookie 仅保存在主机，不能进入聊天或客户端配置；状态只返回 `orgSlug`、别名与冷却/失效信息。
- **路由与界面**：`/composio/api` 下的 status、credentials PUT/POST/DELETE、settings POST、connection POST、cache/reset no-op、accounts POST（设为主账号、删除、清冷却、恢复失效状态、切换调度策略）、accounts/import POST（单条或 JSON 批量导入），全部写操作同源校验。复用单 Key 设置存储、共享账号池与 API-key 卡片，Hub 使用官方 SVG 图标。完整证据、响应形状、错误分类、图标哈希与未验证边界见 [线路设计与证据](composio-line-plan.md)。
