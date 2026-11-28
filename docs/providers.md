# 供应线路完整指南与接口参考

本文档详细记录 `@alm-allen/dsh-multi-provider` 接入的全部 **15 条供应线路**（Provider）的鉴权方式、协议细节、模型目录策略、多模态输入与思考档位映射、验证边界以及宿主 HTTP 路由表。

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
16. [RelayOne：`relayone`](#16-relayonerelayone)
17. [Claude API：`claude-api`](#17-claude-apiclaude-api)
18. [OpenCode Go（订阅）：`opencode-go`](#18-opencode-go订阅opencode-go)

---

## 1. 线路总览与合规提示

每条线路独立注册 DSH `LlmAdapter`、独立维护凭据/账号池（按线路能力）与模型偏好、独立挂载宿主路由与输入框胶囊；单条线路的登录异常、额度耗尽或上游故障**不会**波及其余线路。

| Provider ID | 界面名称（中文） | 上游协议 | 登录 / 凭据方式 | 模型目录来源 | 路由前缀 |
| --- | --- | --- | --- | --- | --- |
| `codex-chatgpt` | Codex（ChatGPT 订阅） | OpenAI Responses / Responses Lite | 浏览器 OAuth（`localhost:1455`）/ 设备码 / 只读导入 Codex CLI | 实时 `/backend-api/codex/models` + 随包兜底 | `/api/dsh-multi-provider` |
| `claude-subscription` | Claude（订阅） | Anthropic Messages | PKCE 手动粘贴 `<code#state>` / loopback 回调 / 只读收编 Claude Code | 实时 `/v1/models` + 随包能力表 | `/claude/api` |
| `kimi-code` | Kimi Code | OpenAI Chat Completions（可选 Anthropic Messages） | RFC 8628 设备码（`auth.kimi.com` / `.ai`）/ 套餐 API Key | 实时 `/v1/models` + 随包兜底 | `/kimi-code/api` |
| `minimax-code` | MiniMax Code（编程订阅） | Anthropic Messages | 复用/导入桌面端 `auth.json` 或 RFC 8628 设备码 | 随包硬编码目录（4 款模型） | `/minimax-code/api` |
| `command-code` | Command Code | Anthropic Messages（`claude-*`）/ OpenAI Chat Completions（其余） | 浏览器 loopback OAuth（`127.0.0.1:5959+`）或粘贴 API Key | 实时 `/provider/v1/models` + 官方 109 条能力表 | `/command-code/api` |
| `glm-coding-plan` | GLM（ZCode 账号） | Anthropic Messages（Coding Plan 端点） | ZCode 浏览器轮询 OAuth / 手工粘贴 / 只读导入 ZCode | 随包目录（转录自官方 `zcode-builtin.json`） | `/glm-coding-plan/api` |
| `step-code` | Step Code（Step Plan 订阅） | OpenAI Chat Completions | 云端轮询浏览器授权 / Platform API Key / 只读导入 `stepcode` | 纯实时运行时发现 | `/step-code/api` |
| `cline-pass` | Cline Pass | OpenAI Chat Completions | WorkOS 设备码 OAuth（自动续期）/ API Key 兼容回退 | 随包兜底 + `recommended-models` / models.dev / 网关目录 | `/cline-pass/api` |
| `qoder` | Qoder（订阅） | Qoder 自有（COSY 签名 + 信封 SSE） | 浏览器设备流（全球区）/ 粘贴 PAT / 只读导入 `qodercli` | 实时 COSY 签名发现 + 随包能力兜底表 | `/qoder/api` |
| `opendesign` | OpenDesign | OpenAI Chat Completions | AMR 浏览器设备授权（签发控制 Key + 运行时 Key）/ 粘贴 API Key | 随包 41 模型表 + AMR 控制面与实时 `/v1/models` | `/opendesign/api` |
| `workbuddy-subscription` | WorkBuddy（CodeBuddy 订阅） | OpenAI `/v2/chat/completions`；国区 Claude 走 `/v1/messages` | 浏览器轮询授权 / 只读采纳 CodeBuddy 桌面端登录态 | 实时 `/v3/config` + 本地快照与随包兜底 | `/workbuddy/api` |
| `ollama` | Ollama | Ollama Native `/api/chat` + OpenAI `/v1/chat/completions` | 粘贴 Ollama Cloud API Key | 实时 `/api/tags` + `/api/show` 按模型元数据探测 | `/ollama/api` |
| `qianwen-token-plan` | Qwen Token Plan（千问） | OpenAI Chat Completions | 单个 Token Plan 专属 API Key，系统加密存储；无账号池 | 官方个人版/团队版 23 个文本与视觉理解模型静态能力表 | `/qianwen-token-plan/api` |
| `relayone` | RelayOne | Responses / Chat / Anthropic Messages | 多 API Key 存储 + 手动切换，系统加密存储 | 当前 Key live listing + 分组/端点元数据 + 凭据隔离快照 | `/relayone/api` |
| `claude-api` | Claude API | Anthropic Messages（官方 Claude Code 形态） | 单个 API Key，系统加密存储；无账号池 | 当前 Key live listing + 随包能力表 + 凭据隔离快照 | `/claude-api/api` |
| `opencode-go` | OpenCode Go（订阅） | 按目录逐模型：Chat Completions / Responses / Messages / Gemini generateContent | OpenCode Console API Key（可多个），独立账号池；`OPENCODE_API_KEY` 作为既有安装的单账号投影 | 当前账号 live `/v1/models` + 按账号隔离快照 | `/opencode-go/api` |

> **合规与风险声明**：
> - `claude-subscription` 使用订阅 OAuth 凭据模拟客户端身份转发请求，与 Anthropic 现行服务条款冲突，未获官方授权，存在账号受限或封禁风险。
> - `workbuddy-subscription`、`qoder` 等线路依赖非公开或逆向协议契约，上游可能随时收紧渠道校验或风控策略。
> - `step-code` 的额度查询使用非公开开发者中心接口（与模型请求完全隔离，失败不影响对话）。
> 请在使用前自行评估账号与合规风险。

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
| `qoder` | `~/.qoder/.auth/user`（AES-128-CBC 信封） | **只读导入**，自动探测全球区/中国站 userinfo 归属 |
| `workbuddy-subscription` | CodeBuddy 桌面端认证目录（`CODEBUDDY_AUTH_DIR` / `WORKBUDDY_CONFIG_DIR` 可覆盖） | **只读采纳**，桌面账号只能隐藏、绝不删除 |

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
  - 只读导入本机 Codex CLI 登录态；
  - 批量导入 CPA ZIP / sub2api JSON，有效账号进入现有账号池，可正常刷新、轮换与删除。
- **上游固定端点**（无自定义 baseURL 覆盖，保障凭据边界）：
  - OAuth 令牌：`https://auth.openai.com/oauth/token`
  - 模型响应：`https://chatgpt.com/backend-api/codex/responses`（携带 `openai-beta: responses=experimental`）
  - 搜索：`https://chatgpt.com/backend-api/codex/alpha/search`（可在设置页切换为 DSH 搜索后端）
  - 额度：`https://chatgpt.com/backend-api/wham/usage`（含 Codex、Code Review 窗口、Credits 与 Reset Credits）
- **协议与参数对齐官方 Codex CLI**：
  - 支持标准 Responses 与 `Responses Lite`（按模型目录声明自动切换 `additional_tools` 等请求形状）；
  - 多轮会话携带稳定的 `prompt_cache_key`，并在上游下发 `x-codex-turn-state` 时回传续接；基础指令是 `input` 内的 developer 消息，标准和 Lite 请求均按实际基础指令与工具声明协调并发冷前缀；
  - 推理摘要默认省略（避免无感消耗计费生成 token），显式选择 `auto` / `concise` / `detailed` 时才发送；
  - 输出详细程度默认按目录声明发 `low`（仅对声明 `supportsOutputVerbosity` 的模型发送）；
  - **原生 remote-v2 上下文压缩**：按模型目录的 `auto_compact_token_limit`（缺省为窗口 90%）在正常回合前发送 `compaction_trigger`，将不透明 checkpoint 随助手消息 `replayState` 持久化并用于后续线上投影；原生路径可用时跳过 DSH 的压力压缩与工具结果剪裁，明确 400/404 拒绝后恢复完整历史和宿主回退。设 `DSH_CODEX_REMOTE_COMPACTION=0` 可整体关闭；
  - **不发送 `max_output_tokens`**（订阅端点在多款模型上对显式 `max_output_tokens` 返回 400）；模型最大输出（GPT-6 系列 128K，其余 32,768）仅在本地作为 DSH 上下文压缩的输出预留（`defaultMaxTokens`）；
  - 单次请求图片内联负载默认上限 **2 MiB**（可通过 `DSH_CODEX_MAX_IMAGE_BYTES` 覆盖），超限按最旧优先替换为可见文字占位。
- **随包兜底模型表**：
  - GPT-6 家族：`gpt-6.2-astra`（默认窗口 272K）、`gpt-6.2-sol`（默认窗口 500K）、`gpt-6.1-sol`、`gpt-6.1-terra`（默认窗口 500K）、`gpt-6-astra`、`gpt-6-sol`、`gpt-6-luna`（默认窗口 272K，最高可覆盖至 **872K**；档位 `low`/`medium`/`high`/`xhigh`/`max`，历史 `none`/`minimal` 自动折算为 `low`）；
  - GPT-5.6 及更早家族：`gpt-5.6-sol`、`gpt-5.6-terra`、`gpt-5.6-luna`、`gpt-5.5`、`gpt-5.4`、`gpt-5.4-mini`、`gpt-5.3-codex-spark`（最高可覆盖至 **1M**）；
  - 实际可选模型以账号实时 `/backend-api/codex/models` 返回清单为准，本地持久化目录快照加速冷启动。

### 宿主路由（`/api/dsh-multi-provider`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/status` | 账号（脱敏）、连接状态、额度、抓取后端状态及本机 Codex CLI 文件存在性 |
| `GET` | `/hub/overview` | 订阅中心首页 15 条线路的聚合只读摘要 |
| `GET` | `/proxy` | 读取各线路当前生效的代理与自动检测结果 |
| `POST` | `/i18n/locale` | 客户端向宿主同步当前界面语言（`zh` / `en` / `ru`） |
| `POST` | `/login/start` | 启动浏览器回调 OAuth 登录 |
| `POST` | `/login/device/start` | 启动设备码登录，返回 `userCode` 与校验链接 |
| `GET` | `/login/events?loginId=...` | SSE 订阅登录进度 |
| `POST` | `/login/cancel` | 取消进行中的登录 |
| `POST` | `/adopt` / `/adopt/disable` | 导入或清除本机 Codex CLI 登录快照 |
| `POST` | `/accounts` | 号池操作（设为主账号、别名、冷却清理、轮换策略等） |
| `POST` | `/accounts/import` | 导入 CPA ZIP / sub2api JSON（原始文件上传，自动识别格式） |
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
- **模型能力与思考模式**：
  - 随包内置 17 款 Claude 模型能力表（含 Opus 5.5、Sonnet 5.5、Haiku 5.5 等），实时可调用清单以 `GET /v1/models` 为准；未识别的新模型按官方规则继承当前代模板（adaptive thinking、effort、图片输入）；
  - 本地预检 `minCliVersion`（如 Opus 5.5 要求 `>= 2.1.280`，插件默认申报版本高于表内全部门槛，亦可用 `DSH_CLAUDE_CLI_VERSION` 覆盖）；
  - 四档思考形态按模型精确匹配：`mid-convo`（adaptive + `block_binding: drop_block` + `output_config.effort`）、`adaptive`（绑定前缀模型自动附带 `block_binding: drop_block`）、`budget`（`budget_tokens`，为正文至少预留 1024 token）、`none`；带签名的 `thinking` / `redacted_thinking` 块原样回放；
  - 支持合法位置的会话中途原生 `role: 'system'` 消息；单图 5 MiB base64 防线与整请求 8 MiB 图片预算独立执行；
  - **单次输出上限**：默认发送模型本身的上限；设置卡可按模型改成更小的值（含思考），作用同官方 `CLAUDE_CODE_MAX_OUTPUT_TOKENS`，可给对话多留上下文，但回复写到上限会被截断、本轮随之结束。
  - **提示缓存 TTL** 分两档设置：主对话可选「跟随官方（1h）/ 1 小时 / 5 分钟」；主对话以外的请求（子代理会话按会话血缘判定，压缩、生成标题等辅助请求按 `purpose` 判定）单独设置，默认「跟随官方（5 分钟）」，与官方 Claude Code 一致；快速模式与 cache-keepalive 是两个独立、默认关闭的开关。开启后者时仅 1h 主请求携带 cache-keepalive beta，并可按上一响应的 request-id 调用 cache_touch；touch 固定产生该响应的账号。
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
  - 支持视频输入（`k3`、`kimi-for-coding`、`k3.1-pro` 系列）；
  - **粘性双水位内联图片预算**：默认 20 MiB 高水位 / 10 MiB 低水位（`DSH_KIMI_CODE_MAX_IMAGE_BYTES` 可覆盖），只计量实际发送的 base64 字节；OpenAI 协议下成功上传的 `ms://` 图片引用不占该预算，上传失败回退为内联时重新计量。已淘汰旧图持久化记录，避免后续轮次反复重算打断前缀缓存；
  - **请求体守卫与自动压缩衔接**：1M 档模型默认上限 **24 MiB**、256K 档默认 **2 MiB**（`DSH_KIMI_CODE_MAX_BODY_BYTES` 可覆盖），超限抛出 `CONTEXT_WINDOW_EXCEEDED` 交由 DSH 自动压缩重试；另支持 `DSH_KIMI_CODE_BYTES_PER_TOKEN` 提前压缩折算；
  - **缓存策略**：线路声明约 25 分钟的前缀缓存存活窗口，冷启动只做 in-flight 协调；账号亲和、warm 跳过与提示都受 `promptCacheOverrides` 门控。
  - **共享化边界**：静态前缀排序与 in-flight 冷启动协调已复用到 Codex、Step、Claude、MiniMax；账号亲和、warm 跳过与 hosted media 仍按各线路证据与 `promptCacheOverrides` 启用，Kimi 的 TTL、协议字段和错误词表不向外复制。
  - **慢预填充与断流**：首 chunk 前允许等待 360 秒，专用响应头传输兜底为 420 秒；首 chunk 后按 120 秒传输活动预算检测断流。看门狗 TIMEOUT 不自动重试，避免上游已接收长前缀后重复写入缓存并消耗额度。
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
  - 因上游订阅网关未开放 `GET /v1/models`，随包内置硬编码目录（`MiniMax-M2.7`、`MiniMax-M2.7-highspeed`、`MiniMax-M3`、`MiniMax-M3.1-Flash`）；
  - 宿主自动压缩对齐官方 `contextManagement.compactionTriggerAt` 的口径：扣除输出预留后按 95% 触发（DSH 策略为 `thresholdRatio: 0.95`、`headroomTokens: 0`）；用户在会话模型配置里显式写的策略仍优先，MiniMax 请求体不增加任何压缩字段；
  - 思考控制统一走 `output_config.effort`（M2.7 恒开无档位，M3 开关二态，M3.1 Flash 支持 `low`/`medium`/`high`/`xhigh`/`max`，未选档位时不默认顶到 `max`）；携带 `interleaved-thinking-2025-05-14` 支持跨轮签名思考回放；
  - 请求体默认上限 **64 MB**，单次请求图片预算 **16 MB**（可通过 `DSH_MINIMAX_CODE_MAX_BODY_BYTES` / `DSH_MINIMAX_CODE_MAX_IMAGE_BYTES` 覆盖）；
  - M3 / M3.1 Flash 支持原生视频块输入，视频块按共享字节预算计量，超限时替换为说明文字；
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
  - 实时目录取自公开 `/provider/v1/models`，多模态与思考档位查随包完整转录的官方 `command-code@1.88.4` 注册表（109 条模型记录，不做模型名前缀猜测），单次请求图片预算 **12 MiB**；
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
- **验证边界**：云端轮询登录、`Oasis-Token` 换取与额度接口、实时目录解析已完成实机验证；完整多轮模型对话与 `adopt` 异常分支由 mock 覆盖。

### 宿主路由（`/step-code/api`）

`GET /status` · `POST /settings` · `POST /accounts` · `POST /login/start` · `GET /login/status` · `POST /login/cancel` · `POST /login/manual` · `POST /adopt` · `POST /connection/test` · `POST /quota` · `POST /catalog/refresh` · `POST /quota/credential`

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
  - 登录入口：① 浏览器设备流（仅全球区支持）；② 粘贴 Personal Access Token（`pt-...`，两区均支持，自动兑换短期 `jt-...` job token 并在到期前 1 小时续期）；③ 只读导入本机 `~/.qoder/.auth/user`（自动双区探测归属）。
- **协议与目录**：
  - 对接 Qoder 自有 `RemoteChatAsk` 信封 + 自定义 body codec + COSY 请求头签名 + 信封 SSE；生成请求纳入共享并发闸门，会话亲和 `session_id` 按账号 `uid + model` 隔离；
  - 模型目录通过 COSY 签名实时发现并结合随包能力兜底表解析 `context_config`、`is_vl`、`thinking_config`。
- **验证边界**：协议编解码、COSY 签名与流解析由官方 CLI v1.1.34 frozen fixtures 逐字节锁定测试，尚未做真实付费账号线上联调。

### 宿主路由（`/qoder/api`）

`GET /status` · `POST /settings` · `POST /accounts` · `POST /login/start` · `GET /login/status` · `POST /login/cancel` · `POST /login/manual` · `POST /adopt` · `POST /connection/test` · `POST /quota` · `POST /catalog/refresh`

---

## 12. OpenDesign：`opendesign`

- **鉴权与双钥机制**：
  - 官方明确支持包括 DSH 在内的第三方编码 Agent 接入；
  - **推荐浏览器设备授权**：签发 `vela_ctrl_…` 控制 Key（读取钱包余额与 Go / Plus / Pro / Max 账单周期摘要）与 `sk-amr-…` 运行时 Key（走 `https://amr-link.open-design.ai/v1` 对话）；
  - **回退粘贴 API Key**（或环境变量 `OPENDESIGN_API_KEY`）：仅用于对话，不含控制 Key 故不展示账单摘要。
- **模型目录与预算**：
  - 随包内置 41 款模型及官方公开单价与同族核对能力，登录后自动同步 AMR 控制面目录（含真实 `contextWindowTokens`）与网关 `/v1/models`；
  - 按官方规则自动区分 `max_tokens` 与 `max_completion_tokens`，并对特定字段拒收 400 做单次精确降级重试。

### 宿主路由（`/opendesign/api`）

`GET /status` · `POST /settings` · `GET|POST /accounts` · `POST /login/start` · `GET /login/status` · `POST /login/cancel` · `GET|POST /models` · `POST /models/visibility` · `POST /models/visibility-all` · `POST /models/context-window` · `POST /catalog/refresh` · `GET|POST /usage`

---

## 13. WorkBuddy（CodeBuddy 订阅）：`workbuddy-subscription`

- **鉴权与区域**：
  - 支持国区 `copilot.tencent.com` 与国际区 `www.workbuddy.ai`（按凭据 `domain` 绑定区域）；
  - 支持浏览器轮询登录或只读采纳本机 CodeBuddy 桌面端登录态（桌面端账号只可隐藏、不可删除）；支持国区每日自动签到与本地用量护栏。
- **协议与风控保护**：
  - 常规模型走 `/v2/chat/completions`，国区 Claude 模型走 `/v1/messages`（保留签名 thinking 与 `output_config.effort`），目录取自 `/v3/config`；
  - 针对上游 `11128` 渠道校验实现窄指纹修正与单次头部指令搬移记忆；遇到 `11140` 账号受限立即停用该账号，若 30 分钟内第二个不同账号再遇 `11140`，整个号池自动熔断暂停 **30 分钟**以保护剩余账号。

### 宿主路由（`/workbuddy/api`）

`GET /status` · `GET /accounts` · `POST /accounts/login` · `GET /accounts/login/status` · `POST /accounts/action` · `POST /accounts/strategy` · `POST /at-rest-key` · `POST /rescan` · `GET /quota` · `POST /connection/test` · `GET|POST /models` · `GET|POST /settings` · `POST /catalog/refresh` · `POST /checkin/now`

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

- **官方公开接入**：Token Plan 专属 API Key + `https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1`，OpenAI Chat Completions。单 Key、无 OAuth、无账号池；Key 只存于 Windows DPAPI / macOS Keychain / Linux Secret Service，状态 DTO 不回传。
- **模型**：个人版/团队版共 23 个文本与视觉理解条目：Qwen4、Qwen3.8/3.7/3.6、DeepSeek V4、GLM 5.x、团队版 Kimi K2 与 MiniMax-M2.5，以及 Auto 动态路由；图像/语音/视频生成专用模型不混入 Chat Completions。stable Qwen4 输出上限 262,144，preview 采用官方 DSH 指南的保守 131,072。旧三模型默认选择经版本化迁移扩展到全目录，显式用户选择不变。
- **思考与缓存**：七档 `none/minimal/low/medium/high/xhigh/max` 原样透传，绝不自动降档或同时发送 `thinking_budget`；`max_completion_tokens` 限制思考与回答总量。Qwen4-Max 默认启用 CoT 摘要和 encrypted_content 同模型回放，跨模型不复用密文。
- **显式缓存**：自动断点加最多三个手动 `prompt_cache_breakpoint`，用户选 5m/1h；不混用 `cache_control`。冷启动 singleflight 与静态前缀排序已接入。
- **视觉与统计**：图片 `detail=low/auto/high` 和可选 `max_pixels`；展示本机缓存读、未命中、5m/1h 写、思考 Token 和密文回放诊断。没有公开可验证的剩余 Credits API，所以不显示余额、金额或伪造的 0%。
- **边界**：主链路不使用 Responses 服务端历史，不挂载上游内置工具、Batch 或 Prime；个人版真实 Key 已完成 28 次生成调用验收：个人版通用模型、5m/1h 缓存、CoT 密文回放、工具、视觉和实际 Adapter 均通过；团队版模型与自然 TTL 到期仍未实测。decision-model-preview 经 HTTP 400 证实不属于通用 Chat Completions，已排除。

### 宿主路由（`/qianwen-token-plan/api`）

`GET /status` · `PUT|POST /credentials` · `DELETE /credentials` · `GET|POST|PATCH /settings` · `POST /connection`（别名 `/connection/test`）· `POST /cache/reset`。所有写操作校验 Origin + Host 同源。

## 16. RelayOne：`relayone`

- **鉴权**：一个或多个 RelayOne `sk-` API Key，Bearer 鉴权；Windows DPAPI / macOS Keychain / Linux Secret Service（或设置里选的 DSH 凭据库）。每个 Key 入库前先向 `/v1/models` 验证。
- **号池（手动切换，不轮询）**：一个 RelayOne token 按 Key 计费，所以一条请求悄悄落到用户没选的 Key 上是错误行为。设置卡里「切换到此 Key」决定后续所有请求用哪一把，选择持久化；401/403 只把该 Key 标为拒绝，429 只记 60 秒冷却，两者都不换号——请求失败，卡片提示切换。升级前保存的单 Key 文件投影为 `acc_primary` 并继续作为镜像目标，已有安装不需要重新录入。
- **目录**：当前选中 Key 的 `GET /v1/models` 决定可用 id；公开 `/api/pricing` 只补充分组、端点、vendor 与媒体元数据。快照按 Key 指纹隔离，后台 TTL 刷新，内容变化才通知模型选择器。
- **协议**：OpenAI 优先 `/v1/responses`，Claude 优先 `/v1/messages`，其他对话模型使用 `/v1/chat/completions`。仅明确协议不支持且在流输出前回退。
- **额度**：通过官方 `GET /api/usage/token` 读取当前选中 Key 的授予/已用/剩余额度，结合 `/api/status` 的 `quota_per_unit` 显示百分比与美元；无限令牌与有限账户余额并存时取有效较小值。切换 Key 后会重新读取。
- **会话粘性**：同一 Key、模型和 DSH 会话使用稳定的匿名标识：Responses 及 GPT 的 Chat 回退发送 `prompt_cache_key`，Anthropic Messages 发送 `metadata.user_id`。身份不明或辅助请求不共用主会话键。是否复用渠道取决于网关配置；缓存读取量以实际 `usage` 为准。
- **GPT 本地策略**：默认上下文 272K，可覆盖 500K；完整推理档位原值透传，覆盖值作为独立元数据显示，不改变模型名。
- **路由**：`GET status`、`PUT/DELETE credentials`、`POST accounts`（`add` / `test` / `use` / `set-primary` / `set-alias` / `delete` / `clear-cooldown`）、`GET/PATCH settings`、`POST catalog/refresh`、`POST connection/test`；写操作全部同源校验。号池存在时旧的 `PUT credentials` 等价于 `add`（先验证再入库）。
- **验证边界**：公开契约与离线 mock 已验证；没有真实 Key 时不声称付费生成成功。

## 17. Claude API：`claude-api`

- **鉴权**：单个 Anthropic API Key，`x-api-key` 头；Windows DPAPI / macOS Keychain / Linux Secret Service，无账号池。端点默认官方地址，可自定义（http 与 https 都接受）。
- **请求形态**：使用 Claude Code 第一方形态：5 个第一方头、带 cch 的计费块、metadata/diagnostics，以及按实际内容构造的计费/身份/静态/动态 system 块。User-Agent、计费块、cch 种子共用同一版本组合；仅采用已有种子的 npm 版本，且两条 Claude 线路都超过各自缓存 TTL 后才切换。beta 从最终 body 推导并去重，cch 在最终序列化后计算；尾部 assistant 与 thinking-token-count 拒绝均有有界保护。
- **目录**：当前 Key 的 `GET /v1/models` 决定可用 id；能力行来自随包表（官方文档支持列表转录），快照按 Key+端点指纹隔离；随包兜底表不被用户白名单过滤，显式空选在两个阶段都表示「全不启用」。
- **可选能力**：5m/1h 缓存断点（默认 5m）、思考开启时的 `context_management` 清理、快速模式（默认关；未知 `claude-*` 模型乐观尝试并按上游应答纠正，结论记忆 7 天）、单轮提醒 `clear_at`、对话中 system 消息与工具增删；仅对支持对话中 system 消息的模型声明 `toolUpdate: 'in-history'`（上游拒绝 system 角色时记入能力记忆 7 天：折叠重试、期间不再声明）。
- **服务端压缩**：默认开、设置页可关；仅当模型支持、本进程内该会话由本线路服务过主轮次、且请求带压缩指令时生效。上游 400 明确指向 compaction 或返回空摘要时，同一次调用内退回原样客户端请求，并把该端点+模型标记为不支持 30 分钟。压缩块以摘要哈希为键持久化（属主可读写、条数与天数有上限），后续主轮次在历史最前整块回放并带 compact beta；陈旧块被 400 拒绝时遗忘并以文本形重试一次。
- **不做**：额度显示与输入框徽章、账号池、原生 API 形态、阈值压缩、任务预算。
- **路由**：`GET status`、`POST settings`、`POST key`、`DELETE key`、`POST test`、`POST catalog/refresh`；写操作全部同源校验。
- **验证边界**：第一方字段和 cch 有抓包/算法及离线最终 body 验证；旧能力曾兼容网关实测。新形态未直连官方端点实测，真实订阅 cache_touch、交互式多轮计数器、部分模型快速模式和 Mythos 可用性未验证。

## 18. OpenCode Go（订阅）：`opencode-go`

- **鉴权**：OpenCode Console 创建的个人或服务账号 API Key，Bearer 认证。凭据只落在 Windows DPAPI / macOS Keychain / Linux Secret Service（或设置里选的 DSH 凭据库），状态 DTO 不带 Key。已存在的单 Key 安装以 `OPENCODE_API_KEY` 投影为主账号并继续作为镜像目标，无需重新录入。
- **号池**：复用共享号池内核，按「预计额度压力」排序：月度用量限额（`go` / `go-plus` / `go-teams`，来自目录的 `go.monthly_usage`）与三个额度窗口的已用比例，加上本轮 allowance 记录，算出一个压力值；没有事实的账号不参与排序。设置页选中的账号永远优先。401/403 标记该账号凭据失效，429 记 60 秒冷却，两者都只在主轮次尚无输出时换下一个账号。
- **目录**：当前账号的 `GET /v1/models` 决定可用 id，只接受 `type: 'chat'` 条目；上下文窗口、输出上限、思考档位、工具支持、图像输入、训练/ZDR/区域限制标记、月度用量都从条目读。条目自带的 `api.base_url` 只有落在官方四个 Go 端点时才被采用，其余一律回落 Chat，避免把 Key 发到目录声明的任意来源。快照按账号隔离，刷新后内容变化才通知模型选择器。
- **四协议面**：每个模型条目声明一种协议——Chat Completions、Responses、Anthropic Messages、Gemini `generateContent`，请求体由各自的 mapper 构造。非 Chat 协议被上游明确拒绝时（404 且不是「模型不存在」、405、415，或 400/422 里的 unsupported api/protocol/endpoint 一类语句）在流输出前降级到 Chat 重发一次；上下文溢出、超限与普通 400 不算协议不支持。
- **思考档位**：七档 `none/minimal/low/medium/high/xhigh/max` 原样透传，但只有模型条目声明了的档位才会发送；设置页的默认档位也遵守同一条规则。Messages 面按模型条目的自适应思考策略决定 `thinking` 形状与预算，预算不足时抬高 `max_tokens` 而不是缩小思考。
- **会话粘性**：同一 DSH 会话在同一账号下复用稳定的 `x-opencode-session`（`ses_dsh_` + 账号与会话的哈希），换账号即换标识；辅助请求不共用主会话标识。
- **额度**：`GET /v1/usage` 的 rolling（5 小时）、weekly、monthly 三个窗口，账号卡片画月度共享额度加两个短窗口，并按窗口长度区分；流里的 `usage.opencode.billing_source` / `allowance` 反写账号的套餐与平均消耗，下一次排序立即使用。额度读取失败只在卡片上报错，不把账号标坏。
- **缓存**：只声明静态前缀排序（bootstrap 提醒置前），没有本地 TTL 或预热契约，因此不发送 keepalive，也不声称缓存命中率。
- **宿主路由（`/opencode-go/api`）**：`GET /status` · `GET /models` · `POST /accounts`（新增或替换，先用 `/v1/models` 验证 Key）· `POST /accounts/action`（`set-primary` / `set-alias` / `delete` / `clear-cooldown` / `strategy`）· `GET|POST|PATCH /settings` · `POST /models/refresh` · `POST /quota/refresh` · `POST /connection/test`。所有写操作校验 Origin + Host 同源。
- **验证边界**：协议形状、目录解析、号池排序、路由与设置卡由离线 mock 覆盖；没有真实 Key 时不声称付费生成或真实额度已验证。

