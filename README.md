# 第三方代理（`@alm-allen/dsh-multi-provider`）

面向 **DeepSeek Harness（DSH）** 的多订阅接入插件包。

插件最初为接入 ChatGPT Plus / Pro / Business 订阅的 Codex 模型而建，现在是一个统一的多订阅服务中枢：在单一插件包内提供 **30 条相互隔离的模型供应线路**、跨平台加密多账号池、逐线路网络代理与额度展示。

- **跨平台**：Windows、macOS、Linux（含无桌面密钥环的远程服务器部署模式）
- **宿主面向**：适配 DeepSeek Harness（DSH）`0.4.1-alpha.1`；不声明 DSH 版本兼容范围，也不做版本白名单校验
- **全栈多语言**：Web 设置中心与宿主侧提示、报错完整支持 **简体中文（`zh`）/ English（`en`）/ Русский（`ru`）**

本包只做供应商接入：注册模型供应线路、凭据存储、模型目录、设置卡与额度展示。它不向 Agent 注册工具（Cline Pass 可选开启的 `cline_pass_*` 管理工具除外）、不改写提示词、不接管上下文压缩与缓存策略。

---

## 目录

- [供应线路总览](#供应线路总览)
- [核心特性](#核心特性)
- [环境要求](#环境要求)
- [安装与升级](#安装与升级)
- [快速上手](#快速上手)
- [常用配置速查](#常用配置速查)
- [安全与隐私边界](#安全与隐私边界)
- [开发与测试验证](#开发与测试验证)
- [进阶文档索引](#进阶文档索引)

---

## 供应线路总览

插件同时注册 **30 条相互隔离的供应线路**。每条线路拥有独立的 Provider ID、凭据存储、模型目录与上下文窗口覆盖；支持账号池的线路另有独立轮换策略。任意一条线路限流或故障均不影响其它线路。

| Provider ID | 订阅 / 服务 | 传输协议 | 登录与凭据方式 | 模型目录来源 |
| --- | --- | --- | --- | --- |
| `codex-chatgpt` | ChatGPT（Plus / Pro / Business 等） | OpenAI Responses / Responses Lite | 浏览器 OAuth（`localhost:1455`）/ 设备码 / 只读导入 Codex CLI | 实时 `/backend-api/codex/models` + 随包兜底 |
| `command-code` | Command Code | Anthropic Messages（`claude-*`）/ OpenAI Chat Completions（其余） | 浏览器 loopback OAuth（`127.0.0.1:5959` 起顺延）/ 粘贴 Studio API Key | 实时 `/provider/v1/models` + 随包能力表 |
| `kimi-code` | Kimi Code 编程订阅 | OpenAI Chat Completions（可选 Anthropic Messages） | RFC 8628 设备码授权（国区 / 国际区）/ 套餐 API Key | 实时 `/v1/models` + 随包兜底 |
| `minimax-code` | MiniMax Code 编程订阅 | Anthropic Messages | 复用 / 导入本机桌面端 `auth.json`，或 RFC 8628 设备码 | 随包硬编码目录（上游未开放订阅侧 `/v1/models`） |
| `glm-coding-plan` | GLM Coding Plan（国区 BigModel / 国际区 Z.ai） | Anthropic Messages（套餐专用端点） | ZCode 浏览器轮询 OAuth / 手工粘贴 / 只读导入 ZCode | 随包目录（转录自官方 `zcode-builtin.json`） |
| `claude-subscription` | Claude Pro / Max | Anthropic Messages | PKCE 手动粘贴 `<code#state>` / loopback 回调 / 只读收编 Claude Code | 实时 `/v1/models` + 随包模型能力表 |
| `claude-api` | Claude API（Anthropic Messages） | Anthropic Messages（官方 Claude Code 客户端请求形态） | 加密账号池：每账号独立 API Key 与端点，主备 / 轮询 / 粘性调度 | 主账号的 `/v1/models` + 随包能力表 + 凭据与端点隔离快照 |
| `ollama` | Ollama Cloud | Ollama Native `/api/chat` + OpenAI `/v1/chat/completions` | 粘贴 Ollama Cloud API Key | 实时 `/api/tags` + `/api/show` 按模型元数据探测 |
| `step-code` | StepFun Step Plan 订阅 / 开放平台 | OpenAI Chat Completions | 云端轮询浏览器授权 / Platform API Key / 只读导入 `stepcode` | 纯实时运行时发现（随包目录为空） |
| `cline-pass` | Cline Pass | OpenAI Chat Completions | WorkOS 设备码 OAuth（自动续期）/ API Key 兼容回退 | 随包兜底 + 官方推荐与上游网关目录补全 |
| `qoder` | Qoder 订阅（全球区 / 中国站） | Qoder 自有（COSY 签名 + 信封 SSE） | 浏览器设备流（全球区 / 中国站） | 实时 COSY 签名发现 + 随包能力兜底表 |
| `opendesign` | OpenDesign（Go / Plus / Pro / Max） | OpenAI Chat Completions | AMR 浏览器设备授权（控制 Key + 运行时 Key）/ 粘贴 API Key | 随包模型表 + AMR 控制面与实时 `/v1/models` |
| `workbuddy-subscription` | WorkBuddy（CodeBuddy 国区 / 国际区） | OpenAI Chat Completions / Responses / Anthropic Messages / Gemini Generate Content | 浏览器轮询授权 / 只读采纳 CodeBuddy 桌面登录态 | 实时 `/v3/config` + 本地快照与随包兜底 |
| `qianwen-token-plan` | Qwen Token Plan（千问） | OpenAI Chat Completions | 单个套餐专属 API Key（主机加密存储，无账号池） | 官方个人版 / 团队版静态能力表 |
| `relayone` | MOSSBRIDGE | Responses / Chat Completions / Anthropic Messages 自动选择 | 多个 API Key（主机加密存储，手动切换） | 当前 Key 的 `/v1/models` + 公开分组与协议元数据 + 凭据隔离快照 |
| `opencode-go` | OpenCode Go 订阅 | 按模型：Chat Completions / Responses / Anthropic Messages / Gemini generateContent | OpenCode Console API Key（可多个，独立账号池） | 当前账号的 `/v1/models` + 按账号隔离快照 |
| `copilot` | GitHub Copilot（订阅） | OpenAI Chat Completions | GitHub 设备码 OAuth（Copilot 编辑器同款 OAuth App）；加密账号池 | 实时 `api.githubcopilot.com/models` + 落盘快照 + 随包兜底 |
| `volcengine-ark` | 火山方舟 Ark 套餐（Coding / Agent） | OpenAI Chat Completions | 套餐专属推理 Key（主机加密存储，无账号池）；额度可选账号 AccessKey | 随包套餐表（15 条，两套端点） |
| `qianfan-token-plan` | 千帆 Token Plan（百度，个人版 / 团队版） | OpenAI Chat Completions | 套餐专属 API Key（主机加密存储，无账号池） | 随包 13 条静态表（套餐无 listing） |
| `longcat` | LongCat（美团开放平台） | OpenAI Chat Completions | 单一 API Key（主机加密存储，无账号池） | 实时 `/openai/v1/models` + 落盘快照 + 随包兜底 |
| `xiaomi-mimo` | Xiaomi MiMo Token Plan（中国 / 新加坡 / 欧洲） | OpenAI Chat Completions | 套餐 API Key（主机加密存储，无账号池） | 随包区域模型表（两款） |
| `tencent-tokenhub` | 腾讯 TokenHub（Token Plan，中国站 / 全球站） | OpenAI Chat Completions | 套餐 Key（`sk-tp-` 形态，主机加密存储，无账号池）；额度可选账号 SecretId / SecretKey | 随包双站静态表（25 条） |
| `alibaba-token-plan` | 阿里云百炼 Token Plan（百炼 / 阿里云 / Qwen Cloud） | OpenAI Chat Completions | 套餐 Key（`sk-sp-` 形态，主机加密存储，无账号池）；额度可选账号 AccessKey | 随包三部署静态表（15 条） |
| `opencode-zen` | OpenCode Zen（免费模型 + 付费模型） | Chat Completions / Responses / Anthropic Messages（按目录声明） | 可无凭据：免费模型免 Key，付费模型粘 API Key（主机加密存储，无账号池） | 实时公开 `/models` + 落盘快照 |
| `chatgpt-api` | OpenAI API（原生 Responses） | OpenAI Responses | 加密账号池：每账号独立 API Key 与 Base URL，主备 / 轮询 / 粘性调度 | 实时 `/v1/models` + 凭据与端点隔离快照 + 随包兜底 |
| `grok` | Grok（Grok Build 订阅与 xAI API） | Responses / Chat Completions（按目录 `apiBackend`，不含 Imagine 媒体） | Grok Build 设备码 OAuth / 只读导入 `~/.grok/auth.json` / xAI API Key；加密账号池 | 实时 `/v1/models` + 落盘快照 + 随包 Grok 4.6 / 4.5 |
| `sub2api` | Sub2API（自托管中转网关） | Responses / Chat Completions / Anthropic Messages / Gemini（默认按模型自动选择） | 自托管部署 URL + API Key；加密账号池 | 当前 Key 的 `/v1/models`（三种 listing 形状）+ 账号隔离快照 |
| `vercel-token-pass` | Vercel Token Pass | OpenAI Chat Completions | 单个 Vercel AI Gateway API Key（主机加密存储，无账号池） | 公开 AI Gateway `/v1/models` 的 Token Pass featured 模型 + 本地快照 + 随包 8 条兜底 |
| `composio` | Composio Arena（实验） | OpenAI Chat Completions（`/api/arena` AI SDK SSE） | Composio Dashboard 登录会话（`orgSlug` + `wos-session`，主机加密，无账号池） | Dashboard Arena 13 个模型 + 逐模型推理档位与图片能力声明 + 本地预算；[设计与边界](docs/composio-line-plan.md) |

> **合规与风险提示**：
> - `claude-subscription` 通过订阅 OAuth 凭据模拟官方 CLI 身份转发请求，与 Anthropic 现行服务条款存在冲突，未获官方授权，存在账号被限制或封禁的风险。
> - `workbuddy-subscription`、`qoder` 等线路部分依赖非公开或逆向协议契约，上游可能随时收紧渠道校验或风控策略。
> - `step-code` 的额度面板使用非公开开发者中心接口，与对话请求完全隔离，失败不影响对话。
> - 各线路的鉴权细节、验证置信度分档与宿主 HTTP 路由表见 **[供应线路完整指南（docs/providers.md）](docs/providers.md)**。

---

## 核心特性

### 1. 统一订阅中心与多账号池调度

- **主导航 → 代理**：搜索供应商，或从置顶的已启用线路中选择一张卡片。详情页按实际功能显示「账号 / 模型 / 设置」。说明收在标题或字段旁的 ⓘ，可悬停、聚焦或点击查看，按 Esc 收起。
- **账号卡片**：「主账号」表示首选账号，「当前使用」表示当前选中的账号，两者可能不同。用「设为主账号」修改首选账号。遇到限流时，账号和模型分别显示剩余冷却时间。
- **模型与上下文**：搜索模型名或厂商，逐个勾选或按厂商批量选择。上下文窗口可以逐个恢复默认值，改完后点「保存更改」统一提交。Kimi 模型旁的 ⓘ 可查看简介、可选思考档位和默认值，不会改变勾选。
- **统一号池内核**：支持账号池的线路共享同一套实现，提供 **顺序耗尽（`sequential`）/ 轮流使用（`round-robin`）/ 固定当前（`sticky`）** 三种策略；会话内优先回到原账号以保缓存，新会话分给未占用且余额充足的账号，账号不够时按会话数均摊并发；账号级 429 按重置窗口冷却换号，全局瞬时过载原地指数退避，避免把号池抽干；401 把账号标记为失效。
- **可配置 API 协议**：Sub2API、OpenCode Go、OpenCode Zen、MOSSBRIDGE 与 WorkBuddy 支持线路级协议选择。除 OpenCode Zen 外，其余四条还可在账号卡片上单独指定协议，或选择「继承线路设置」。
- **本机登录态零侵入收编**：支持只读导入本机已登录的 Codex CLI、Claude Code、ZCode、StepCode、CodeBuddy 桌面端凭据，以及复用 MiniMax Code 桌面端登录态。导入前只做 `stat` 存在性检查，绝不修改或删除第三方客户端文件，也不跨进程抢刷单次轮换令牌。
- **桌面与无头服务器双存储模式**：默认使用系统加密密钥环（`keyring`：Windows DPAPI / macOS Keychain / Linux Secret Service）；没有桌面环境的 Linux 服务器可切换到 DSH 标准凭据库（`credentials`：`$DSH_HOME/.credentials.yaml`，POSIX 下强制 `0600`）。

### 2. 每条线路各自的网络代理与网页抓取

- **每条线路各配各的代理**：线路设置卡里的「网络代理」支持系统代理自动检测、自定义代理与直连，只影响该线路的对话、OAuth 登录与续期、额度查询和目录拉取。回环地址永远直连；「不使用代理的主机」是全局共用的一份列表，与 `NO_PROXY`（进程环境 / `$DSH_HOME/.env`）合并生效。
- **Codex 搜索与 `fake-ip` 友好的 `web_fetch`**：可以把 DSH 搜索切换为 ChatGPT 订阅侧的 Codex 搜索；在 Clash / Mihomo 等开启 `fake-ip`（`198.18.0.0/15`）的代理环境下，`fetchProvider: auto` 会自动用插件抓取器接管 `web_fetch`，交由远端代理解析域名，解决内置抓取器因本地 DNS 固定而报 `WEB_BLOCKED_URL` 的问题。

### 3. 上下文预算与流可靠性

- **逐模型窗口覆盖**：按上游实时目录与官方注册表声明图片模态、思考档位梯子与上下文窗口，支持 `1M`、`512K`、`272000` 等覆盖写法。
- **上下文溢出恢复**：统一识别各网关的 token 超限报错并转为 `CONTEXT_WINDOW_EXCEEDED`，交给 DSH 的自动压缩流程恢复。
- **输出预留**：对「输入放得下、输入加输出预留放不下」的 HTTP 400 / 422 自动下调单次输出上限并重试一次；GPT 路由按 Codex 水位规划，6.2 / 6.3 使用 500K，其他已知 GPT 使用目录值或 272K，输出预留最多 32,768。
- **GPT 推理摘要与断流恢复**：支持摘要的线路默认请求 `summary: 'auto'`，网关明确拒绝时只重试一次不带摘要；裸失败帧、`upstream_stream_read_error` 与中继 `stream_error` 归为可重试的 `SERVER_ERROR`，终态帧后不再等待上游关闭连接。
- **Codex 图片 token 预算**：内联图片不再按 base64 文本计 token，`detail: 'low'` 计 256，其他计 2,048；只影响压缩调度，不改变 wire payload。
- **Codex Responses WebSocket 与 CLI 版本同步**：Codex 订阅主回合默认使用官方 Responses WebSocket 增量传输，支持连接超龄轮换与断线回退；CLI 版本默认上报 0.177.4 并后台同步已核验的 npm 版本。
- **大请求压缩**：Codex、Claude（含 API）、ChatGPT API、OpenCode Go / Zen 与 Sub2API 的官方端点大请求会使用 gzip 或 zstd 上传，上游明确拒绝编码时按原文重试并暂时停用压缩。
- **双阶段流空闲看门狗**：默认 120 秒静默判死，并在收到响应头时脉冲重置一次，把「慢首包预填充」与「流中途卡死」分开处理。Kimi Code 与 Claude 的首帧预算为 360 秒、Ollama 为 300 秒，首 chunk 之后回到 120 秒。
- **图片预算**：按实际发送的 base64 体积计量，用文字占位替换最旧的图片，每条线路保留自己实测的字节上限。
- **请求诊断**：`DSH_PROVIDER_DIAGNOSTICS` 打开后记录脱敏的请求往返诊断信息（不含令牌明文）。

### 4. Qwen Token Plan：显式缓存与密文回放

- **模型调用**：使用单个套餐专属 API Key，没有账号池。Key 只保存在宿主的加密存储中，不会回传到页面。
- **显式缓存**：自动断点加最多三个手动 `prompt_cache_breakpoint`，用户可选 5 分钟或 1 小时档，不与 `cache_control` 混用。
- **密文回放**：Qwen4-Max 默认启用 CoT 摘要与 `encrypted_content` 同模型回放，跨模型不复用密文。
- **推理与预算**：七档 `none/minimal/low/medium/high/xhigh/max` 原样透传，绝不自动降档，也不与 `thinking_budget` 同时发送；`max_completion_tokens` 限制思考与回答的总量。
- **视觉**：图片支持 `detail=low/auto/high` 与可选 `max_pixels`，输入框旁的 ⓘ 可查看允许范围。
- **套餐余额**：进入「代理 → 千问 → 账号 → 套餐余额」，点击「登录官方 Qwen 账号」，在浏览器完成设备授权。无需安装 CLI，也不需要粘贴 Cookie。此登录仅用于查询余额，不替代模型调用的 API Key。余额显示在账号页和对话输入区，查询失败时不会以零代替。

### 5. MOSSBRIDGE：动态分组与三协议中转

- 支持保存多个 API Key，手动切换后，模型目录和余额都跟随当前选中的 Key。
- **协议自动选择**：OpenAI 优先 `/v1/responses`，Claude 优先 `/v1/messages`，其余对话模型走 `/v1/chat/completions`；只在协议明确不支持且尚未产生流式输出时回退。设置页可选择线路默认协议并做账号级覆盖，手动锁定后严格按所选协议发送、不自动回退。
- **动态目录**：可用模型由当前 Key 的 `/v1/models` 决定，公开 `/api/pricing` 只补充分组、端点与 vendor 元数据；快照按 Key 指纹隔离，内容变化才通知模型选择器。
- **查看余额**：选用 MOSSBRIDGE 模型后，底部状态栏中**紧挨在上下文占用右侧**显示当前 Key 的余额数字：左侧是 Lucide Coins 图标，后面是钱币符号和余额，像这一栏其他元素一样使用普通文字样式，没有毛玻璃、渐变或阴影。它和缓存命中、上下文占用在同一条居中统计行里，间隔沿用全栏统一间距；同内容的隐藏同宽占位会抵消插入宽度，其他元素的位置不变。悬停通过 DSH 原生 Tooltip 气泡查看授予、已用与过期提示。页面可见时每 5 秒刷新一次，也可点击余额手动刷新。
- **余额数字轮**：状态栏和设置页首次显示余额时，数字依次滚入；刷新时只有新增或变化的数位滚动。数字槽、货币符号与小数点共用同一个 20px 行高（随字号差值伸缩），动画只改 `transform` 和 `opacity`，结束后不留位移，跳动过程中与落定后都和缓存命中、上下文占用的数字保持同一水平线。开启系统的「减少动态效果」后，余额直接更新。
- **会话粘性**：同一 Key、模型与 DSH 会话使用稳定的匿名标识，Responses 及 Chat 回退发送 `prompt_cache_key`，Anthropic Messages 发送 `metadata.user_id`。
- **GPT 本地策略**：GPT-6.2 / 6.3 默认上下文 500K，其他已知 GPT 按目录值或 272K 水位；推理档位原值透传，覆盖值作为独立元数据显示，不改变模型名。支持的模型默认请求推理摘要，网关拒绝时自动降级为不带摘要的请求。

### 6. Claude API：第一方客户端形态与服务端压缩

- 单个 Anthropic API Key，端点默认官方地址且可自定义（http 与 https 都接受）。
- **第一方请求形态**：发送 5 个第一方头、含 cch 的计费块、metadata 与 diagnostics，以及按实际内容构造的 system 块；版本与 cch 种子和 `claude-subscription` 共用，只有已知种子的新版本才会在两条线路的会话都超过各自缓存 TTL 后被采纳。
- **缓存与开关**：5 分钟 / 1 小时显式缓存断点、思考开启时的 `context_management` 清理、快速模式、单轮提醒 `clear_at`、对话中 system 消息与工具增删。
- **服务端按需压缩**：默认开启，压缩块按摘要哈希持久化并在后续主轮次整块回放；上游明确拒绝或返回空摘要时，在同一次调用内退回客户端压缩，并把该端点与模型标记为不支持 30 分钟。
- **不做**：额度展示与输入框胶囊、账号池、原生 API 形态、任务预算。

### 7. WorkBuddy：登录迁移、每日签到与积分余额

- **登录按需续期**：插件内登录或通过 `.wbcred` 导入的账号由插件托管。使用时，如果凭据已经过期或将在 1 分钟内到期，插件会尝试续期，不会定时为所有闲置账号保活。从 CodeBuddy 桌面端只读采纳的账号由官方客户端续期。
- **登录凭证加密迁移**：「登录凭证迁移」只导出插件托管的账号，不含桌面端账号、设置、冷却、风控或额度状态。导出文件用口令经 scrypt 派生密钥并以 AES-256-GCM 加密，仅在宿主解密。迁移后应停用旧机上的同一账号，避免两台设备同时续期。
- **确认导入**：在「导入登录凭证」中填写导出口令，点「导入」并选择 `.wbcred` 文件。在弹窗里核对新账号和本机已有账号，点「确认导入」才会写入。默认跳过已有账号；若提示导入未完成，请先[核对账号池和预览结果](docs/troubleshooting.md#1-登录回调端口与本机凭据收编)。
- **每日签到**：插件启动时自动检查国区账号，运行期间每 10 分钟补检。已签到的账号当天不重复提交。账号卡片显示当日状态；国际区暂不支持签到。可在「每日签到」旁点「立即签到」重试，或打开「成长任务进度」查看任务。
- **积分余额**：选用 WorkBuddy 模型后，对话输入区显示当前使用账号本周期剩余可用积分（`cycleCredits - cycleUsedCredits`），保留两位小数，不再显示全部余额。悬停可看账号和读取时间，点击可刷新。这不是所有账号的积分总和。每张账号卡都显示余额与按剩余比例递减的环形读数（宿主在后台为所有可见账号补齐快照）；完整用量和到期明细不再在详情页重复展示。

---

## 环境要求

- **操作系统**：Windows（需内置 PowerShell 以支持 CurrentUser DPAPI）、macOS 或 Linux
- **运行时**：Node.js **≥ 22.19**（内置 `undici` 8 的下限，已写入 `package.json` 的 `engines`；建议 24 LTS）与 npm
- **宿主版本**：适配最新 DeepSeek Harness（DSH）**`0.4.1-alpha.1`**。本项目不声明 DSH 版本兼容范围，不设置 `engines.dsh`，`@deepseek-ai/dsh-*` 的 peer 声明保持 `*`，也不做宿主版本白名单校验；不承诺旧版本兼容。

---

## 安装与升级

### 方式 1：通过 DSH CLI 安装（推荐）

```sh
# 若已全局安装 dsh
dsh plugin --profile web add @alm-allen/dsh-multi-provider

# 或通过 npx 执行
npx @deepseek-ai/dsh plugin --profile web add @alm-allen/dsh-multi-provider
```

如需尝鲜预发布通道，可显式指定 `@alpha` 标签：

```sh
dsh plugin --profile web add @alm-allen/dsh-multi-provider@alpha
```

### 方式 2：通过 DSH Web 界面安装

1. 打开 DSH Web 侧边栏的 **Plugins（插件）** 页面；
2. 输入包名 `@alm-allen/dsh-multi-provider` 并安装；
3. 按界面提示重载或重启 `dsh web`（Live Profile 支持热应用更新）。

### 方式 3：源码软链接（本地开发调试）

```sh
git clone https://github.com/alm-allen/dsh-multi-provider.git
cd dsh-multi-provider
npm install
npm run build

# Linux / macOS
npx @deepseek-ai/dsh plugin --profile web add "link:/absolute/path/to/dsh-multi-provider"

# Windows PowerShell
npx @deepseek-ai/dsh plugin --profile web add "link:C:\absolute\path\to\dsh-multi-provider"
```

> 从 2.1.x 升级后，请按提示重载或重启 DSH，从主导航「代理」配置线路。原账号池和 API Key 无需重新录入。原先使用控制台 Cookie 查询千问余额的用户需另行登录官方 Qwen 账号。WorkBuddy 国区自动签到常开，旧版关闭设置不再生效。

---

## 快速上手

1. 启动或重启 `dsh web` 并打开 Web 界面；
2. 点击主导航的 **代理**（链路图标），选择要配置的线路并打开该线路的开关；
3. **无头 Linux 服务器首次使用提示**：若主机未运行桌面钥匙环守护进程，先在 **ChatGPT → 账号存储位置** 把存储切换为 **DSH 凭据库（`credentials`）**；
4. 在 **账号** 中按线路提示登录、导入本机登录或填写 API Key；
5. 在 **模型** 中勾选要使用的模型，按需修改上下文窗口并保存。可在 **设置** 中调整思考档位、网络代理等选项；
6. 回到对话页，即可在模型选择器中选用已启用线路的模型。

---

## 常用配置速查

插件级部署参数位于 `$DSH_HOME/profiles/<profile>/cordis.patch.yml` 的 `id: dsh-multi-provider` 条目下（标记 **热生效** 的字段亦可在 Web 设置页直接开关，保存即生效）：

| 配置键 | 默认值 | 生效时机 | 作用简述 |
| --- | --- | --- | --- |
| `poolStorage` | `'keyring'` | 重载插件（设置卡切换即时生效） | 号池存储：`keyring`（系统密钥环）或 `credentials`（DSH 凭据库，服务器推荐） |
| `fetchProvider` | `'auto'` | 重载插件 | `web_fetch` 策略：`auto`（有代理或 Codex 搜索时插件接管）/ `plugin` / `dsh` |
| `fetchMaxBodyChars` | 见 `fetch-configuration.ts` | 重载插件 | 插件抓取器解码后的字符上限 |
| `fetchMaxResponseBytes` | 见 `fetch-configuration.ts` | 重载插件 | 插件抓取器响应的字节上限 |
| `cacheAffinity` | `true` | 热生效 | 号池轮换时优先选前缀缓存仍热、且剩余额度不低于 20% 的账号 |
| `cacheWaitWarmup` | `true` | 热生效 | Kimi Code 等待子代理或后台任务时在 25 分钟缓存到期前续热；每次续热会额外发起模型请求，长时间等待可能多次触发并增加额度消耗 |
| `idleCacheWarmup` | `false` | 热生效 | 可选：Kimi Code 空闲时重放上次成功请求续热，可能额外计费 |
| `idleCacheWarmupMaxCount` | `1` | 热生效 | 每次空闲最多续热次数（1–6） |
| `idleCacheWarmupMaxMinutes` | `60` | 热生效 | 允许续热的最长空闲分钟数（1–240） |
| `idleCacheWarmupMinTokens` | `16384` | 热生效 | 上次主请求实际读取缓存的最低 token 数（1–1048576） |
| `kimiSpeedAffinity` | `true` | 热生效 | Kimi K3.1 Pro 新会话优先复用历史较快的 prompt cache key，正常回复复验，不额外测速 |
| `promptCacheOverrides` | `{}` | 重载插件 | 按线路覆盖缓存语义（`ttlMs`、`scope`、`coldStart`、`affinity`、`waitWarmup` 等），仅用于已有证据的部署 |
| `codexStreamIdleTimeoutMs` | `120000` | 重载插件 | 单次 Codex Responses 流的空闲预算；按传输活动计时，`0` 不是关闭开关，下限 1ms |

全量配置参数、并发控制（`DSH_PROVIDER_CONCURRENCY`）、诊断开关与完整环境变量表见 **[部署配置与安全参考（docs/configuration.md）](docs/configuration.md)**。

---

## 安全与隐私边界

- **凭据不出宿主**：所有 OAuth 令牌、刷新令牌、API Key、PKCE `code_verifier` 只存于宿主内存与加密存储（Windows CurrentUser DPAPI / macOS Keychain / Linux Secret Service，或 `0600` 独占文件），永不进入浏览器响应、`settings.yaml` 或日志；诊断信息只输出 SHA-256 指纹前缀。
- **同源防伪校验**：所有会改变状态的宿主 HTTP 路由都要求同源 JSON `POST`，并校验 `Origin` 与 `Host`。
- **外部凭据零写入**：本机 CLI 与桌面端的凭据收编逻辑严守只读边界，从不篡改、移动或删除原客户端文件。
- **地址安全策略**：本地图片只通过回环通道读取；插件抓取器拦截私网、回环、链路本地等非公网字面量地址，只放行本地代理的 `198.18.0.0/15` fake-ip 解析结果。

---

## 开发与测试验证

```sh
# 运行宿主与客户端工程的 TypeScript 类型检查
npm run typecheck

# 运行全量离线 Vitest 测试套件（全 mock，无需真实账号或外网连接）
npm test

# 构建类型声明与打包产物（ESM 宿主入口 + CJS 浏览器 bundle）
npm run build

# 检查 npm 打包文件清单与体积
npm pack --dry-run
```

> 升级 `@deepseek-ai/dsh*` 依赖或重构公共类型后，请执行 `npx tsc -b --force` 绕过增量 `.tsbuildinfo` 缓存做完整编译校验。架构细节与贡献规范见 **[架构设计与开发指南（docs/architecture.md）](docs/architecture.md)**。

---

## 进阶文档索引

- **[文档总导航（docs/README.md）](docs/README.md)** — 现存参考手册目录
- **[供应线路完整指南（docs/providers.md）](docs/providers.md)** — 各线路的鉴权、模型能力、协议细节、验证边界与宿主 HTTP 路由表
- **[部署配置与安全参考（docs/configuration.md）](docs/configuration.md)** — `cordis.patch.yml` 全字段、`poolStorage`、代理策略与全量环境变量表
- **[架构设计与开发指南（docs/architecture.md）](docs/architecture.md)** — 共享内核、三语国际化与测试发版规范
- **[故障排查手册（docs/troubleshooting.md）](docs/troubleshooting.md)** — 登录回调、钥匙环、路由冲突、429 冷却、上下文溢出与代理抓网页排障
- **[多账号号池设计（docs/design-multi-account-pool.md）](docs/design-multi-account-pool.md)** — 号池轮换、冷却与失效标记的设计取舍
- **[单账号精细额度（docs/per-account-quota.md)](docs/per-account-quota.md)** — 额度窗口、百分比与重置倒计时的呈现规则
- **[协议测试矩阵（docs/provider-protocol-test-matrix.md)](docs/provider-protocol-test-matrix.md)** — 跨线路协议映射、流式解析与错误分类的离线覆盖矩阵
- **[运行时控制与设计取舍（docs/provider-runtime-controls.md)](docs/provider-runtime-controls.md)** — 并发闸门、诊断日志与明确不采纳的特性边界
- **[订阅服务设置中心重构（docs/settings-hub-redesign.md)](docs/settings-hub-redesign.md)** — 总览页与详情页的交互设计
- **[供应商详情页（docs/provider-detail-ui.md）](docs/provider-detail-ui.md)** — 账号、模型和设置分区与控件规范
