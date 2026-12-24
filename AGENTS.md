# dsh-multi-provider

DeepSeek Harness 的多订阅接入插件，插件管理页显示名为 **第三方代理**，包名仍是 `@alm-allen/dsh-multi-provider`。**一条插件行挂 29 条相互隔离的供应线路**：每条线路自带模型适配器、凭据存储与号池（按线路能力）、模型目录、宿主 HTTP 路由与 Web 设置卡。单条线路的登录异常、额度耗尽或上游故障不波及其余线路。

由 `@eddyskywalker/dsh-chatgpt-subscription` 裁剪而来：只保留第三方订阅反向代理本身，删掉了进展更新、Agent 预设、媒体生成工具与全部运行时行为干预层。**拉上游新代码时只拿协议适配、模型目录与额度相关的改动**，判据见末节。

## 现在有什么

| Provider ID | 界面名 | 上游协议 | 路由前缀 | 号池 |
|---|---|---|---|---|
| `codex-chatgpt` | Codex（ChatGPT 订阅） | OpenAI Responses / Responses Lite | `/api/dsh-multi-provider` | 有 |
| `claude-subscription` | Claude（订阅） | Anthropic Messages | `/claude/api` | 有 |
| `claude-api` | Claude API | Anthropic Messages | `/claude-api/api` | 无 |
| `kimi-code` | Kimi Code | OpenAI Chat（可选 Anthropic） | `/kimi-code/api` | 有 |
| `minimax-code` | MiniMax Code | Anthropic Messages | `/minimax-code/api` | 有 |
| `command-code` | Command Code | Anthropic + OpenAI 双面 | `/command-code/api` | 有 |
| `glm-coding-plan` | GLM（ZCode 账号） | Anthropic Messages | `/glm-coding-plan/api` | 有 |
| `step-code` | Step Code | OpenAI Chat | `/step-code/api` | 有 |
| `cline-pass` | Cline Pass | OpenAI Chat | `/cline-pass/api` | 无 |
| `qoder` | Qoder（订阅） | 自有 COSY 签名 + 信封 SSE | `/qoder/api` | 有 |
| `opendesign` | OpenDesign | OpenAI Chat | `/opendesign/api` | 无 |
| `workbuddy-subscription` | WorkBuddy（CodeBuddy 订阅） | OpenAI `/v2/chat`，国区 Claude 走 `/v1/messages` | `/workbuddy/api` | 有 |
| `ollama` | Ollama | Native `/api/chat` + OpenAI `/v1/chat` | `/ollama/api` | 有 |
| `qianwen-token-plan` | Qwen Token Plan（千问） | OpenAI Chat | `/qianwen-token-plan/api` | 无 |
| `relayone` | MOSSBRIDGE | Responses / Chat / Anthropic Messages | `/relayone/api` | 有 |
| `opencode-go` | OpenCode Go（订阅） | Chat / Responses / Messages / Gemini（按模型） | `/opencode-go/api` | 有 |
| `copilot` | GitHub Copilot（订阅） | OpenAI Chat / Responses | `/copilot/api` | 有 |
| `grok` | Grok | Chat / Responses（按目录），Imagine 媒体工具不导入 | `/grok/api` | 有 |
| `sub2api` | Sub2API | Responses / Anthropic / Gemini / Chat（默认按模型自动选择） | `/sub2api/api` | 有 |
| `chatgpt-api` | ChatGPT API | OpenAI Responses | `/chatgpt-api/api` | 有 |
| `opencode-zen` | OpenCode Zen | Chat / Responses / Messages（按目录声明，可无 Key） | `/opencode-zen/api` | 有 |
| `longcat` | LongCat | OpenAI Chat | `/longcat/api` | 无 |
| `qianfan-token-plan` | 千帆 Token Plan（百度） | OpenAI Chat | `/qianfan-token-plan/api` | 无 |
| `xiaomi-mimo` | Xiaomi MiMo Token Plan（小米） | OpenAI Chat | `/xiaomi-mimo/api` | 无 |
| `tencent-tokenhub` | 腾讯 TokenHub（Token Plan） | OpenAI Chat | `/tencent-tokenhub/api` | 无 |
| `alibaba-token-plan` | 阿里云百炼（Token Plan） | OpenAI Chat | `/alibaba-token-plan/api` | 无 |
| `volcengine-ark` | 火山方舟（Ark 套餐） | OpenAI Chat / Responses + Anthropic Messages | `/volcengine-ark/api` | 无 |
| `codearts` | 华为云 CodeArts（码道） | OpenAI Chat（华为云 SDK-HMAC-SHA256 签名） | `/codearts/api` | 有 |
| `vercel-token-pass` | Vercel Token Pass | OpenAI Chat | `/vercel-token-pass/api` | 无 |

线路细节（鉴权、模型目录策略、多模态与思考档位映射、验证边界）在 `docs/providers.md`，不要凭记忆改协议形状。

**跨线路共用的东西**在 `src/host/common/`：多账号池、`poolStorage` 三条存储后端、代理管理器、双阶段流空闲看门狗、上下文溢出、输出预留、图片预算、目录快照、同源校验、三语运行时。新增线路必须复用它，不要复制另一条线路的实现。

**协议适配补丁**（不是行为干预，别当噪音删掉）：

- `src/host/minimax-code/tool-argument-repair.ts` 把模型写错形状的工具参数（数字写成字符串、`edits` 写成 JSON 字符串、数组包成 `{"item": [...]}`）按 schema 修回。
- `src/host/kimi-code/warmup-streak.ts` 双轨判据（0.97 比例轨 + 前缀完整延续轨）算缓存命中连击，写进会话记录给设置卡显示。
- `src/host/glm-coding-plan/mapper-anthropic.ts` 的签名思考块回放：只有上游原发、带有效 `signature` 且 provider/route/model/内容指纹全部匹配时原样回放，否则静默跳过，绝不发无签名 thinking 块。
- `src/host/session-title-guard/` 在本插件自有线路上短路 DSH 的自动会话标题请求（`llm/stream` 瀑布层直接返回空 `stop`），不触达适配器、零消耗。

## 先读哪里

| 要动什么 | 先读 |
|---|---|
| 某条线路的协议形状、鉴权、模型目录 | `docs/providers.md` 对应那一节 |
| 新增供应线路 | `.dsh/skills/add-subscription-line/SKILL.md` 的接缝清单 |
| 号池调度、存储后端、冷却与轮换 | `docs/design-multi-account-pool.md`、`src/host/common/account-pool.ts`、`src/host/common/pool-storage.ts` |
| 部署参数、凭据落在哪、安全边界 | `docs/configuration.md` |
| 设置中心导航与线路卡片 | `docs/settings-hub-redesign.md`、`src/client/hub/` |
| 共享内核的既有约束 | `docs/architecture.md` |
| 账号卡片的额度与用量查询 | `docs/per-account-quota.md` |
| 统一代理与网页抓取策略 | `docs/provider-runtime-controls.md` |
| 协议测试覆盖到了哪一步 | `docs/provider-protocol-test-matrix.md` |
| 发版、改版本号、清产物 | `.dsh/skills/release-plugin/SKILL.md` |

## 每次都要守的

- **存储地址与包名解耦，这是有意的**：`POOL_RECORD_SCOPE`、`DEFAULT_SERVICE`（macOS 钥匙串）、`keychainService`、`$DSH_HOME/storages/dsh-chatgpt-subscription/`、`dsh-chatgpt-subscription-preferences.json`、`PREFERENCES_NAMESPACE` 至今仍是旧名。改成新包名等于换了数据地址，**已登录的线路与号池会全部读不到**。改名只动包标识（`package.json`、`tsdown` 的 `packageId`、`cordis.patch.yml`、`ROUTE_PREFIX`、日志前缀、User-Agent），不动这些。
- **线路 id 有两套词汇**：`CONTROLLED_PROVIDERS`（`src/host/common/model-request-control.ts`）用线路 id，`HUB_PROVIDERS`（`src/client/hub/providers.tsx`）用卡片 id，两者不一致是既成事实（`codex-chatgpt` 对 `chatgpt`、`claude-subscription` 对 `claude`、`workbuddy-subscription` 对 `workbuddy`）。新增线路两处都要加，`proxyLine` 必须指回线路 id。
- **代理配置页挂在主导航的「代理」栏目，不在插件管理页或设置栏**：`main` keyed 槽和 `sidebar.panellist` 共用 id `dsh-multi-provider`，导航顺序 5（紧跟 order 0 的插件），页面外壳是 `ProviderHubPage`，图标是 `ProviderPanelIcon`。`ProviderHubSection` 只负责总览与详情，旧的 `plugins.bundle.config` 注册已移除。`src/client/index.tsx` 里的 `SlotMap` 声明是本地复述的平台契约：浏览器侧单文件自包含，不依赖宿主包的客户端类型。
- **同源校验不许放宽**：会改变状态的宿主路由必须过 `isSameOriginMutation`（校验 `Origin` 与 `Host`）。
- **凭据只留在宿主**：不打印原始令牌或 Key，不把密钥放进浏览器 DTO。账号列表只带 alias/email/plan/expiry/cooldown 这类元数据。
- **不写外部客户端的文件**：`codex`、`claude`、`zcode`、`stepcode`、`qodercli`、`minimax`、`codebuddy` 只读导入，绝不写入或删除。
- **三条存储路径的语义不变**：Windows CurrentUser DPAPI、macOS Keychain、Linux Secret Service 与 `0600` 独占权限。`poolStorage: 'credentials'` 走 DSH 凭据库，`keyring` 走平台存储，没有 `auto`。
- **构建产物不进仓库**：`lib/` 由 `npm run build` 生成，已 gitignore。CI 先 build 再 test，所以 bundle 测试跑在新产物上。克隆后要先 `npm install && npm run build`。
- **三语同步**：宿主文案在 `src/host/common/i18n/{zh,en,ru}.ts`，`en` 与 `ru` 以 `keyof typeof zh` 做编译期校验；客户端命名空间在 `src/client/index.tsx` 的 `LocaleNamespaceMap` 里强类型声明。
- **所有源文件、配置与文档不得带 UTF-8 BOM**：`test/package-integrity.test.ts` 会强制检查。
- **改完跑三样**：`npm run typecheck`、`npm test`、`npm run build`。改过公共类型或依赖后先 `npx tsc -b --force`，避免陈旧的 `.tsbuildinfo` 掩盖错误。

## 从上游拉改动时的判据

上游是 `@eddyskywalker/dsh-chatgpt-subscription`（本机检出在 `../dsh-chatgpt-subscription`）。本轮已核对到上游 `v2.4.1` 之后的提交 `473d5b98`（本地版本号 `2.4.1`）：已移植 `dd1a2d52` 的 Copilot / OpenCode Zen / OpenDesign 模型目录与档位更新及共享 Claude 5.6 协议前置修复、`f2da1f6e` 的 Qoder PAT 清洗；另按用户「Kimi 缓存省额度设计」的要求移植 Kimi speed-affinity，并进一步按上游原设计对齐 cache-wait 默认开启、idle-warmup/sharedSpeedKey 与缺失 requestHeader 的 Kimi 活动回退。其余不是 provider 的 swarm、dispatch、advisor 等未拿。

**拿**：模型适配器与 mapper 的协议形状、新增模型目录条目、凭据/号池/额度的修正、省掉一次上游请求的短路（如会话标题）、上游新增的 provider 线路（若属于订阅反向代理）。

**不拿**：系统提示纪律段（`discipline`）、尾部状态锚（`state-anchor`）、工具结果观测头（`observation-*`）、只读空转与 A-B-A-B 提醒（`tool-runaway`）、重复刹车、缓存预热与结果投影（`cache-warmup`）、回合后自动压缩、PTC 直调提醒、模型画像表（`open-models/profiles.ts` 的 `*OpenModel` 系列）。 按用户要求对齐的 Kimi speed-affinity、cache-wait 与 idle-warmup 相关缓存改动不属于上述判据。

判据一句话：**改的是"发出去和收回来的数据形状"就拿，改的是"agent 怎么工作"就不拿**。

## 资料

- `../deepseek-harness` —— 官方 DSH 源码，查宿主接缝直接翻这里，不要去拆 asar。
- `../dsh-chatgpt-subscription` —— 裁剪来源，拉上游改动从这里 diff。
- 不声明 `engines.dsh`，DSH 各包的 `peerDependencies` 统一用 `*`（表示由宿主提供），不设版本白名单，DSH 更新不会因兼容声明被拒绝；当前兼容目标为桌面版 DSH `@deepseek-ai/dsh` `0.3.0-rc.5` 与 Web UI 版 `0.4.0-alpha.1`，客户端运行在 React 19。中段 `role: 'system'` 消息留在原位（转成 `<system-reminder>` user 回合），只有前导连续 system 才折进顶部系统提示；图片请求目标同时给出 `maxBytes` 与 `maxImageBytes` / `imageTargetBytes` 两代字段。
