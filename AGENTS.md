# dsh-multi-provider

DeepSeek Harness 的多订阅接入插件。**一条插件行挂 28 条相互隔离的供应线路**：每条线路自带模型适配器、凭据存储与号池（按线路能力）、模型目录、宿主 HTTP 路由与 Web 设置卡。单条线路的登录异常、额度耗尽或上游故障不波及其余线路。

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
| `relayone` | MOSBRIDGE | Responses / Chat / Anthropic Messages | `/relayone/api` | 有 |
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

线路细节（鉴权、模型目录策略、多模态与思考档位映射、验证边界）在 `docs/providers.md`，不要凭记忆改协议形状。

**跨线路共用的东西**在 `src/host/common/`：多账号池、`poolStorage` 三条存储后端、代理管理器、双阶段流空闲看门狗、上下文溢出、输出预留、图片预算、目录快照、同源校验、三语运行时。新增线路必须复用它，不要复制另一条线路的实现。

**协议适配补丁**（不是行为干预，别当噪音删掉）：

- `src/host/minimax-code/tool-argument-repair.ts` 把模型写错形状的工具参数（数字写成字符串、`edits` 写成 JSON 字符串、数组包成 `{"item": [...]}`）按 schema 修回。
- `src/host/kimi-code/warmup-streak.ts` 双轨判据（0.97 比例轨 + 前缀完整延续轨）算缓存命中连击，写进会话记录给设置卡显示。
- `src/host/glm-coding-plan/mapper-anthropic.ts` 的签名思考块回放：只有上游原发、带有效 `signature` 且 provider/route/model/内容指纹全部匹配时原样回放，否则静默跳过，绝不发无签名 thinking 块。
- `src/host/session-title-guard/` 在本插件自有线路上短路 DSH 的自动会话标题请求（`llm/stream` 瀑布层直接返回空 `stop`），不触达适配器、零消耗。
- `src/host/common/reasoning-seed.ts` 的**精简思考**（默认开启，按 Session 覆盖）：在带工具对话请求最前面插入 10 组固定示范，让模型沿用笔记式思考。**对所有线路与所有模型生效**——插入不按线路或模型筛选，没有阻断名单。`Config.reasoningSeed` 只是没选过值的 Session 的默认值；每个 Session 的覆盖存在 `$DSH_HOME/storages/dsh-multi-provider-reasoning-seed.json`，由模型菜单的 Session 级开关经 `POST /api/dsh-multi-provider/reasoning-seed` 写入。改动只在本次请求的 `messages` 副本里，不写会话、不进系统提示、不 append 事件；插入位置只由原始消息序号决定，所以历史增长不会移动旧示范，前缀缓存每步命中；压缩检查点算"已有对话"的证据，因此压缩或重连之后的续写仍会带示范。示范的思考装在一个 `reasoning` 块里，**最终能不能到达模型取决于该线路的 mapper 回不回放历史思考**：能回放的就送达，不能回放的会静默丢掉这个块、示范等于不插入。Sub2API 只在协议确定为 Chat 后由适配器自行注入，全局监听器跳过它。剩下四条门控（有 `purpose`、不带工具、思考被显式关闭、Command Code 非 ZDR）都是"发出去有没有意义"，不是"这个模型配不配"。

## 先读哪里

| 要动什么 | 先读 |
|---|---|
| 某条线路的协议形状、鉴权、模型目录 | `docs/providers.md` 对应那一节 |
| 新增第 28 条线路 | `.dsh/skills/add-subscription-line/SKILL.md` 的接缝清单 |
| 号池调度、存储后端、冷却与轮换 | `docs/design-multi-account-pool.md`、`src/host/common/account-pool.ts`、`src/host/common/pool-storage.ts` |
| 部署参数、凭据落在哪、安全边界 | `docs/configuration.md` |
| 设置中心导航与线路卡片 | `docs/settings-hub-redesign.md`、`src/client/hub/` |
| 共享内核的既有约束 | `docs/architecture.md` |
| 账号卡片的额度与用量查询 | `docs/per-account-quota.md` |
| 统一代理与网页抓取策略 | `docs/provider-runtime-controls.md` |
| 协议测试覆盖到了哪一步 | `docs/provider-protocol-test-matrix.md` |
| 发版、改版本号、清产物 | `.dsh/skills/release-plugin/SKILL.md` |

## 每次都要守的

- **存储地址与包名解耦，这是有意的**：`POOL_RECORD_SCOPE`、`DEFAULT_SERVICE`（macOS 钥匙串）、`keychainService`、`$DSH_HOME/storages/dsh-chatgpt-subscription/`、`dsh-chatgpt-subscription-preferences.json`、`PREFERENCES_NAMESPACE` 至今仍是旧名。改成新包名等于换了数据地址，**已登录的 28 条线路与号池会全部读不到**。改名只动包标识（`package.json`、`tsdown` 的 `packageId`、`cordis.patch.yml`、`ROUTE_PREFIX`、日志前缀、User-Agent），不动这些。
- **线路 id 有两套词汇**：`CONTROLLED_PROVIDERS`（`src/host/common/model-request-control.ts`）用线路 id，`HUB_PROVIDERS`（`src/client/hub/providers.tsx`）用卡片 id，两者不一致是既成事实（`codex-chatgpt` 对 `chatgpt`、`claude-subscription` 对 `claude`、`workbuddy-subscription` 对 `workbuddy`）。新增线路两处都要加，`proxyLine` 必须指回线路 id。
- **配置页挂在插件管理页，不在设置栏**：`ProviderHubSection` 注册到 `plugins.bundle.config`，key 就是包名 `@alm-allen/dsh-multi-provider`。bundle 级页面在包卡片里比组件行少一次点击。`src/client/index.tsx` 里那条 `SlotMap` 声明是本地复述的平台契约：浏览器侧单文件自包含，不依赖插件管理页自己的包。
- **Session 级开关在模型菜单里，不在插件管理页**：精简思考注册到 `conversation.input.model.options`（`src/client/hub/SeedMenuSwitch.tsx`，id `dsh-multi-provider:seed`，`order: 100`），也就是 composer 模型菜单里模型与推理等级两行下方的那个 list slot，平台自己的「启用智能体团队协作」用的正是这个位子。它读写**当前 Session** 的覆盖，默认值来自 `Config.reasoningSeed`（默认开启）；slot 自带 `sessionId`，浏览器通过 `GET/POST /api/dsh-multi-provider/reasoning-seed` 读写，宿主把覆盖存在 `$DSH_HOME/storages/dsh-multi-provider-reasoning-seed.json`。这一行保持菜单的单行形状：没有常驻说明，只有真出问题（写入被拒、路由读不到）时才长第二行。**不再使用 `configForms` 或 `SETTINGS_ENTRY_ID` 读这个开关。**
- **同源校验不许放宽**：会改变状态的宿主路由必须过 `isSameOriginMutation`（校验 `Origin` 与 `Host`）。
- **凭据只留在宿主**：不打印原始令牌或 Key，不把密钥放进浏览器 DTO。账号列表只带 alias/email/plan/expiry/cooldown 这类元数据。
- **不写外部客户端的文件**：`codex`、`claude`、`zcode`、`stepcode`、`qodercli`、`minimax`、`codebuddy` 只读导入，绝不写入或删除。
- **三条存储路径的语义不变**：Windows CurrentUser DPAPI、macOS Keychain、Linux Secret Service 与 `0600` 独占权限。`poolStorage: 'credentials'` 走 DSH 凭据库，`keyring` 走平台存储，没有 `auto`。
- **构建产物不进仓库**：`lib/` 由 `npm run build` 生成，已 gitignore。CI 先 build 再 test，所以 bundle 测试跑在新产物上。克隆后要先 `npm install && npm run build`。
- **三语同步**：宿主文案在 `src/host/common/i18n/{zh,en,ru}.ts`，`en` 与 `ru` 以 `keyof typeof zh` 做编译期校验；客户端命名空间在 `src/client/index.tsx` 的 `LocaleNamespaceMap` 里强类型声明。
- **所有源文件、配置与文档不得带 UTF-8 BOM**：`test/package-integrity.test.ts` 会强制检查。
- **改完跑三样**：`npm run typecheck`、`npm test`、`npm run build`。改过公共类型或依赖后先 `npx tsc -b --force`，避免陈旧的 `.tsbuildinfo` 掩盖错误。

## 从上游拉改动时的判据

上游是 `@eddyskywalker/dsh-chatgpt-subscription`（本机检出在 `../dsh-chatgpt-subscription`）。本包版本号对齐到 `1.38.1`，Provider 层吸收了上游 `v1.30.0..v1.38.1` 中与协议形状、模型目录和额度相关的改动；persistent/Ultra 行为提示、媒体生成工具与媒体输入运行时钩子没有纳入。

**拿**：模型适配器与 mapper 的协议形状、新增模型目录条目、凭据/号池/额度的修正、省掉一次上游请求的短路（如会话标题）、上游新增的 provider 线路（若属于订阅反向代理）。

**不拿**：系统提示纪律段（`discipline`）、尾部状态锚（`state-anchor`）、工具结果观测头（`observation-*`）、只读空转与 A-B-A-B 提醒（`tool-runaway`）、重复刹车、缓存预热与结果投影（`cache-warmup`、`cache-wait`）、回合后自动压缩、PTC 直调提醒、模型画像表（`open-models/profiles.ts` 的 `*OpenModel` 系列）。

判据一句话：**改的是"发出去和收回来的数据形状"就拿，改的是"agent 怎么工作"就不拿**。

## 资料

- `../deepseek-harness` —— 官方 DSH 源码，查宿主接缝直接翻这里，不要去拆 asar。
- `../dsh-chatgpt-subscription` —— 裁剪来源，拉上游改动从这里 diff。
- 当前面向 `@deepseek-ai/dsh` `0.2.2-rc.3` 与 `0.2.3+`：中段 `role: 'system'` 消息按 0.2.3 的语义留在原位（转成 `<system-reminder>` user 回合），只有前导连续 system 才折进顶部系统提示；图片请求目标同时给出 `maxBytes` 与 `maxImageBytes` / `imageTargetBytes` 两代字段。`peerDependencies` 里从 `0.1.2-alpha.5` 起的区间是给既有安装做依赖解析用的，不为旧代际新增分支。
