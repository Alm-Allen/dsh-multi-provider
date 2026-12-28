# 部署配置、凭据存储与安全参考

本文档涵盖 `@alm-allen/dsh-multi-provider` 在 DSH Profile 中的配置项、账号池存储后端、网络代理与网页抓取策略、全量环境变量速查以及宿主安全边界。

---

## 目录

1. [Profile 插件配置（`cordis.patch.yml`）](#1-profile-插件配置cordispatchyml)
2. [号池与凭据存储（`poolStorage`）](#2-号池与凭据存储poolstorage)
3. [统一网络代理与网页抓取](#3-统一网络代理与网页抓取)
4. [运行时并发控制与安全诊断](#4-运行时并发控制与安全诊断)
5. [环境变量全量参考](#5-环境变量全量参考)
6. [安全与隐私不变量](#6-安全与隐私不变量)

---

## 1. Profile 插件配置（`cordis.patch.yml`）

安装插件后，DSH Web Profile（默认位于 `$DSH_HOME/profiles/web/cordis.patch.yml`）只包含一条加载行：

- `id: dsh-multi-provider`：核心宿主与全部供应线路入口。宿主半边挂 OAuth、状态、额度与设置路由，浏览器半边由 `package.json` 的 `dsh.client` 声明加载 `exports["./client"]`。

> **重要**：Cordis 的 patch 层按 `id` **整体替换**对应条目的 `config` 对象。所有配置字段都声明在这一行上；修改时请把需要的字段合并在同一个 `config:` 块内。
>
> Kimi 缓存相关开关也可在 Kimi Code 设置卡的「缓存与 K3 调优」区直接修改；设置页经宿主 `configEditor` 写回本文件的 `config`，volatile 字段保存后即时生效。

### 配置示例

```yaml
# $DSH_HOME/profiles/web/cordis.patch.yml
- id: dsh-multi-provider
  config:
    poolStorage: keyring                  # keyring（桌面默认）| credentials（无桌面环境的服务器推荐）
    fetchProvider: auto                   # auto | plugin | dsh
    fetchMaxBodyChars: 100000             # 插件抓取解码后的最大字符数
    fetchMaxResponseBytes: 2097152        # 插件抓取进入解码前的最大字节数（2 MiB）
    codexStreamIdleTimeoutMs: 120000      # Codex 流式传输活动空闲超时毫秒数
    cacheAffinity: true                   # 轮换优先选前缀缓存仍热的账号（剩余额度 ≥20%，热生效）
    cacheWaitWarmup: true                 # 等待子代理或后台任务期间的续热（默认开启；每次续热会额外发起模型请求）
    idleCacheWarmup: false                # 普通空闲续热，仅 Kimi Code；可能额外计费
    idleCacheWarmupMaxCount: 1
    idleCacheWarmupMaxMinutes: 60
    idleCacheWarmupMinTokens: 16384
    kimiSpeedAffinity: true               # Kimi K3.1 Pro 新会话优先复用高速缓存键（热生效）
    promptCacheOverrides: {}              # 部署级缓存语义覆盖；修改后重载插件
```

### 字段速查表

| 字段 | 类型 | 默认值 | 生效方式 | 说明 |
| --- | --- | --- | --- | --- |
| `poolStorage` | `'keyring' \| 'credentials'` | `'keyring'` | 重载插件（Web 设置卡切换则即时生效并优先） | 各线路多账号池的存储后端 |
| `fetchProvider` | `'auto' \| 'plugin' \| 'dsh'` | `'auto'` | 重载插件 | `web_fetch` 抓取后端选择策略 |
| `fetchMaxBodyChars` | 正安全整数 | `100000` | 重载插件 | 插件抓取解码后交给工具的最大字符数 |
| `fetchMaxResponseBytes` | 正安全整数 | `2097152` | 重载插件 | 插件抓取解码前截断的响应字节上限 |
| `codexStreamIdleTimeoutMs` | 正整数（ms） | `120000` | 重载插件 | Codex Responses 流式传输的活动空闲超时；它不是开关，下限为 1ms |
| `cacheAffinity` | `boolean` | `true` | **热生效（volatile）** | 轮换时优先选择该前缀缓存仍热且剩余额度 ≥20% 的账号 |
| `cacheWaitWarmup` | `boolean` | `true` | **热生效（volatile）** | 等待子代理或后台任务期间在缓存到期前轻量续热；每次续热会额外发起模型请求，长时间等待可能多次触发并增加额度消耗 |
| `idleCacheWarmup` | `boolean` | `false` | **热生效（volatile）** | 可选：仅 Kimi Code 的空闲续热，可能额外计费 |
| `idleCacheWarmupMaxCount` | `number` | `1` | **热生效（volatile）** | 每次空闲最多续热次数（1–6） |
| `idleCacheWarmupMaxMinutes` | `number` | `60` | **热生效（volatile）** | 允许续热的最长空闲分钟数（1–240） |
| `idleCacheWarmupMinTokens` | `number` | `16384` | **热生效（volatile）** | 上次主请求实际读取缓存的最低 token 数（1–1048576） |
| `kimiSpeedAffinity` | `boolean` | `true` | **热生效（volatile）** | 仅 Kimi Code `k3.1-pro`：新会话优先复用历史表现较快的 prompt cache key，正常回复复验；关闭后回到默认会话键 |
| `promptCacheOverrides` | `Record<string, object>` | `{}` | **重载插件** | 覆盖线路缓存 TTL、账号作用域、冷启动、亲和与提示；未知证据默认关闭 |
| `skipSessionTitle` | `boolean` | `true` | **热生效（volatile）** | 在本插件自有线路上短路 DSH 的自动会话标题请求（不触达适配器、零消耗） |

#### 推理摘要偏好

Codex 订阅与 ChatGPT API 的推理摘要偏好不是这里的插件 `Config` 字段，而是各线路设置卡里的选择。未设置过偏好时默认 `auto`；显式选择 `null` 表示跟随 provider，选择 `none` 关闭。摘要可能额外消耗计费输出 token，长思考模型上尤其明显。网关以 400/422 明确拒绝 `reasoning.summary` 时，适配器只去掉该字段重试一次，并把拒绝范围按 URL、Key 与模型记住，后续请求直接发不带摘要的形状。

#### `promptCacheOverrides` 示例

```yaml
promptCacheOverrides:
  step-code:
    scope: account       # 只有确认上游按账号隔离缓存时才这样声明
    affinity: true
    coldStart: warm      # warm 必须同时给出实测 ttlMs；in-flight 不需要 TTL
    ttlMs: 300000
```

`mode: none` 会强制关闭该线路的全部缓存优化；`affinity` 需要 `scope: account`；`coldStart: warm` 与 `hint` 都要求正整数 `ttlMs`。未知字段、非法数值和矛盾组合会在启动时报错，而不是静默开启。

**策略 id 与路由 id**：Claude 订阅线路自身代码按 `claude` 读策略，宿主路由 id 则是 `claude-subscription`。策略表因此带一份别名，把路由 id `claude-subscription` 指向 `claude`，两个 id 解析到同一份事实。

---

## 2. 号池与凭据存储（`poolStorage`）

### 两种号池后端对比

| 模式 | 存储介质 | 静态加密 | 适用环境 |
| --- | --- | --- | --- |
| `keyring`（默认） | Windows：CurrentUser DPAPI（`*.dpapi`）<br>macOS：登录钥匙串（Keychain）<br>Linux：Secret Service（`libsecret` / `secret-tool`） | **是** | 个人桌面工作站（Windows / macOS / 带解锁桌面钥匙环的 Linux） |
| `credentials` | `$DSH_HOME/.credentials.yaml`（经 DSH `dsh-credentials-local` 管理，键格式 `dsh-chatgpt-subscription/pool-<sha256>`） | **否**（POSIX 强制 `0600`，Windows 依赖用户目录 ACL） | **无头 Linux 服务器**、容器、SSH 远程部署（无需安装 `gnome-keyring`） |

**设计约束**：
- **不设 `auto` 自动切换**：避免钥匙环锁定时静默切换到另一处存储，造成用户误以为“已登录账号全部丢失”；
- **Linux 密钥环的选号记录**：仅更新 `activeAccountId` 与 `lastUsedAt` 时，在已提交的主条目上记录小范围书签并复用不可变凭据分片，不重写或清理分片；凭据刷新、成员或策略变化及不安全变更仍整份保存并回读校验；
- **不做跨存储自动搬迁**：在主导航「代理」中打开 ChatGPT 卡片的「账号存储位置」并切换后端后，立刻写入 `<dshHome>/storages/dsh-chatgpt-subscription-pool-storage.json` 并即时重解析全部号池，原后端中的账号原封不动保留在原处，切回即可恢复；
- **单凭据文件清理位置**（若卸载前未点击注销需手工清理）：
  - Windows：`%DSH_HOME%\storages\`（默认 `%USERPROFILE%\.dsh\storages\`）下的 `dsh-chatgpt-subscription\oauth.dpapi` 及各线路 `*.dpapi`；
  - macOS：登录钥匙串条目（如 `security delete-generic-password -s dsh-chatgpt-subscription -a oauth`）；
  - Linux：`$DSH_HOME/storages/`（默认 `~/.dsh/storages/`）下的 `0600` 凭据文件或 Secret Service 对应条目。

### 本次新增 12 条线路的凭据与设置落点

下表只列本次移植进来的 12 条线路。文件名以 `src/host/<line>/token-store.ts` 与 `src/host/<line>/account-pool.ts`（或 `pool.ts`）里的路径为准，全部位于 `$DSH_HOME/storages/`。号池文档仍按上表两种后端存放：`keyring` 时以上面的路径为标识写进系统密钥环，`credentials` 时落到 `$DSH_HOME/.credentials.yaml` 的 `dsh-chatgpt-subscription/pool-<sha256>` 键，**不会**在 `storages/` 下多留一份明文池文件。

| 线路 | 凭据 / 号池文件 | 设置文件 | 目录快照与其他 |
| --- | --- | --- | --- |
| `copilot` | 号池 `copilot-pool.json`（一个账号一行，没有独立的 `-credentials.json`） | `copilot-settings.json` | 目录快照 `copilot-<作用域>-catalog.json` |
| `grok` | 单账号 `grok-credentials.json`（Windows 上落成 `.dpapi`）与号池 `grok-pool.json` | `grok-settings.json` | 目录快照 `grok-api-catalog.json` |
| `sub2api` | 号池 `sub2api-pool.json`（凭据里带部署 URL） | `sub2api-settings.json` | 目录快照按账号隔离 |
| `chatgpt-api` | 号池 `chatgpt-api-pool.json`（每账号独立 Key + Base URL） | `chatgpt-api-settings.json` | 会话亲和 `chatgpt-api-affinity.json`、目录快照按账号与端点隔离 |
| `opencode-zen` | `opencode-zen-credentials.json`（可为空：免费模型不需要 Key，无号池） | `opencode-zen-settings.json` | 目录快照按 keyless / keyed 两档隔离 |
| `longcat` | `longcat-credentials.json` | `longcat-settings.json` | 目录快照 `longcat-api-catalog.json` |
| `qianfan-token-plan` | `qianfan-token-plan-credentials.json` | `qianfan-token-plan-settings.json` | 套餐无 listing，没有目录快照 |
| `xiaomi-mimo` | `xiaomi-mimo-credentials.json` | `xiaomi-mimo-settings.json` | 套餐无 listing，没有目录快照 |
| `tencent-tokenhub` | `tencent-tokenhub-credentials.json`（可含账号 SecretId / SecretKey） | `tencent-tokenhub-settings.json` | 套餐无 listing，没有目录快照 |
| `alibaba-token-plan` | `alibaba-token-plan-credentials.json`（可含账号 AccessKey 对） | `alibaba-token-plan-settings.json` | 套餐无 listing，没有目录快照 |
| `volcengine-ark` | `volcengine-ark-credentials.json`（可含账号 AccessKey 对） | `volcengine-ark-settings.json` | 套餐无 listing，没有目录快照 |
| `codearts` | 号池 `codearts-credentials.json`（OAuth2 令牌 + DPoP P-256 私钥一起加密） | `codearts-settings.json` | 目录快照 `codearts-catalog.json`；积分额度直读上游，不落盘 |

单凭据线路（`longcat`、`qianfan-token-plan`、`xiaomi-mimo`、`tencent-tokenhub`、`alibaba-token-plan`、`volcengine-ark`、`opencode-zen`）与其余线路一样走平台加密存储：Windows CurrentUser DPAPI、macOS 登录钥匙串、Linux Secret Service 与 `0600` 独占文件。控制面凭据（腾讯的 SecretId / SecretKey、阿里云与方舟的 AccessKey 对）与推理 Key 存在同一个凭据文档里，只发往各自的控制面，不进任何 web 响应。

---

## 3. 统一网络代理与网页抓取

### 每条线路自己的代理

代理设置**按线路隔离**：在主导航 **代理** 中打开目标线路，选择「设置 → 网络代理」。这里的配置只作用于该线路的对话生成、OAuth 兑换与续期、模型目录同步与额度查询，修改后即时生效。每条线路三选一（未设置时按「系统代理」处理）：

- **系统代理（自动检测）**：Windows 读取注册表 `ProxyEnable` / `ProxyServer`；macOS 读取 `scutil --proxy`；Linux 读取 GNOME `gsettings`（不支持 PAC 脚本）；若均未命中，自动回退读取进程环境变量或 `$DSH_HOME/.env` 中的 `HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY`；
- **自定义代理**：显式指定代理 URL；
- **直连**：不经过 HTTP 代理（适合无代理环境或纯虚拟网卡 TUN 全局接管场景）；
- **自动绕行规则**：回环地址（`127.0.0.0/8`、`::1`、`localhost`）以及 `NO_PROXY` / `no_proxy` 匹配的主机始终直连。旁路列表**全局共用一份**，每条线路卡片都能查看和编辑：逗号或空格分隔，保存时统一为逗号分隔并去重，存在插件偏好文档里，5 秒内生效；它与进程环境优先、其次 `$DSH_HOME/.env` 的部署级列表**合并生效、互不覆盖**。任一来源读取失败只丢弃该来源，不会把代理从所有线路上摘掉。
- **不属于任何线路的插件请求**（`web_fetch` 抓取接管与 Codex 搜索）跟随 **ChatGPT 线路**的代理设置。
- **从旧版本升级**：原来那份全局代理设置会**一次性复制到全部供应商线路**，升级后行为不变；此后每条线路各自独立。

### 搜索后端与 `web_fetch` 抓取接管

- **搜索来源**：可在 DSH 默认搜索与 **ChatGPT 订阅 Codex 搜索**之间即时切换。
- **为什么需要插件接管 `web_fetch`**：Clash / Mihomo 等代理客户端常开启 `fake-ip` DNS（将域名解析为 `198.18.0.0/15` 保留网段），而 DSH 内置 `web_fetch` 只认进程环境变量代理且会先做本地 DNS 解析与公网 IP 固定（DNS pinning），遇到 `fake-ip` 会直接报错 `WEB_BLOCKED_URL (resolves to a non-public IP address)`。
- **`fetchProvider` 三种模式**：
  - `auto`（默认）：检测到可用代理或启用了 Codex 搜索时，自动由本插件接管 `web_fetch`（将域名交由代理远端解析，放行 `198.18.0.0/15` fake-ip，同时继续拦截直接指向回环/私网的 SSRF 目标）；无代理时保留 DSH 内置抓取；
  - `plugin`：始终由本插件抓取；
  - `dsh`：始终保留 DSH 原生抓取，插件绝不接管。
- **体积边界说明**：`fetchMaxResponseBytes` 是在响应读入内存后、解码前截断的上限（非流式断连阈值），且 DSH 工具层自身仍有独立的结果长度裁剪预算。

---

## 4. 运行时并发控制与安全诊断

无需改动代码的运维级环境变量控制（修改后需重启 DSH）：

### 每凭据生成并发闸门（`DSH_PROVIDER_CONCURRENCY`）

限制同一凭据指纹在途的模型生成 POST 请求数（认证、续期、目录与额度查询永远绕行闸门，不被排队阻塞）：

```powershell
# PowerShell 示例
$env:DSH_PROVIDER_CONCURRENCY = '{"default":2,"codex-chatgpt":1,"ollama":2,"queueTimeoutMs":120000}'
```

- 支持键：`default`、`queueTimeoutMs`，以及任意线路键：`codex-chatgpt`、`claude`、`kimi-code`、`minimax-code`、`command-code`、`ollama`、`glm-coding-plan`、`step-code`、`cline-pass`、`qoder`、`opendesign`、`workbuddy-subscription`、`qianwen-token-plan`、`relayone`、`claude-api`、`opencode-go`、`copilot`、`volcengine-ark`、`qianfan-token-plan`、`longcat`、`xiaomi-mimo`、`tencent-tokenhub`、`alibaba-token-plan`、`opencode-zen`、`chatgpt-api`、`grok`、`sub2api`（共 27 条，与 `src/host/common/model-request-control.ts` 的 `CONTROLLED_PROVIDERS` 一致；Claude 订阅线路在这一层用的是 `claude`，不是路由 id `claude-subscription`）。
- `0` 或缺省表示不限制；非法 JSON 或未知字段会在启动时直接报错拒绝（fail-closed）。

### 脱敏请求诊断日志（`DSH_PROVIDER_DIAGNOSTICS`）

设置 `DSH_PROVIDER_DIAGNOSTICS=1` 后，宿主日志会输出带 `[provider-diagnostics]` 标签的结构化耗时（`firstByteMs`，不含并发闸门排队时间）与标准 token 统计。日志严格不含任何原始凭据、提示词正文、会话 ID、完整 URL 或上游不可信报错正文。

---

## 5. 环境变量全量参考

环境变量可设置在启动 `dsh` 的 Shell 环境中，部分代理类变量亦支持写入 `$DSH_HOME/.env`。

### 全局与通用

| 变量名 | 说明 |
| --- | --- |
| `DSH_HOME` | DSH 数据根目录（默认 `~/.dsh`），决定凭据、偏好与缓存存储位置 |
| `HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY` | 系统代理未检出时的回退代理地址（亦读取 `$DSH_HOME/.env`） |
| `NO_PROXY` / `no_proxy` | 强制直连的域名或 `host:port` 列表（亦读取 `$DSH_HOME/.env`） |
| `DSH_PROVIDER_CONCURRENCY` | 每凭据模型生成请求并发上限 JSON 配置 |
| `DSH_PROVIDER_DIAGNOSTICS` | 设为 `1` 开启脱敏 `[provider-diagnostics]` 请求指标日志 |

### 各线路专用环境变量

| 线路 | 变量名 | 说明 |
| --- | --- | --- |
| **Codex** | `CODEX_HOME` | 本机 Codex CLI 配置目录（默认 `~/.codex`，用于探测 `auth.json`） |
| | `DSH_CODEX_MAX_IMAGE_BYTES` | 单次请求图片负载字节上限（默认 `2097152`，即 2 MiB） |
| | `DSH_CODEX_REMOTE_COMPACTION` | 默认开启 Codex remote-v2 原生压缩；设为 `0` 恢复 DSH 压缩与工具结果剪裁 |
| | `DSH_CODEX_WEBSOCKET` | 设为 `0` / `1` 覆盖 Codex Responses WebSocket（默认开启） |
| | `DSH_CODEX_CLIENT_VERSION` | 固定 Codex CLI 上报版本（默认自动同步已核验版本 `0.177.4`） |
| | `DSH_CODEX_REQUEST_COMPRESSION` | 设为 `0` 关闭官方 Codex 端点的 zstd 请求压缩 |
| **Claude** | `CLAUDE_CONFIG_DIR` | 本机 Claude Code 配置目录（默认 `~/.claude`） |
| | `DSH_CLAUDE_CLI_VERSION` | 覆盖两条 Claude 线路共享的客户端版本；与 API 专用别名同时设置时必须一致。未知版本需同时给 `DSH_CLAUDE_CCH_SEED` |
| | `DSH_CLAUDE_OAUTH_AUTHORIZE_URL` | 覆盖 Claude OAuth 授权入口 URL |
| | `DSH_CLAUDE_REQUEST_COMPRESSION` | 设为 `0` 关闭 Claude 订阅官方端点的 gzip 请求压缩 |
| **Kimi Code** | `DSH_KIMI_CODE_OAUTH_HOST` / `KIMI_CODE_OAUTH_HOST` | 覆盖 OAuth 主机（国际区设为 `https://auth.kimi.ai`） |
| | `DSH_KIMI_CODE_BASE_URL` / `KIMI_CODE_BASE_URL` | 覆盖模型接口基址（国际区设为 `https://api.kimi.ai/coding`） |
| | `DSH_KIMI_CODE_MAX_BODY_BYTES` | 强制覆盖单次请求序列化字节上限（最高优先级） |
| | `DSH_KIMI_CODE_MAX_IMAGE_BYTES` | 覆盖粘性图片高水位预算（默认 20 MiB，低水位自动取其 50%） |
| | `DSH_KIMI_CODE_BYTES_PER_TOKEN` | 可选提前压缩窗口折算系数（如 ASCII 取 `4`、混合 `8`、中文 `12`） |
| | `DSH_KIMI_CODE_PRESERVE_THINKING` | 设为 `0` 关闭历史思考内容保留 |
| | `DSH_KIMI_CODE_CACHE_AFFINITY` | 覆盖多账号轮换时的前缀缓存亲和选号开关（`1` / `0`） |
| | `DSH_KIMI_CODE_TOOL_UPDATE` | 控制动态工具更新策略 |
| | `KIMI_CODE_CUSTOM_HEADERS` | 追加换行分隔的 `Name: Value` 自定义最低优先级请求头 |
| **MiniMax Code** | `DSH_MINIMAX_CODE_QUOTA_ATTRIBUTION` | 设为 `1` 允许额度查询携带官方客户端标识头以读取用量条 |
| | `DSH_MINIMAX_CODE_MAX_BODY_BYTES` | 覆盖单次请求体字节上限（默认 64 MB） |
| | `DSH_MINIMAX_CODE_MAX_IMAGE_BYTES` | 覆盖单次请求图片负载上限（默认 16 MB） |
| | `DSH_MINIMAX_CODE_BASE_URL` / `_ACCOUNT_HOST` / `_QUOTA_HOST` | 覆盖模型、账户或配额主机地址 |
| **Command Code** | `DSH_COMMAND_CODE_ZDR` / `CMD_ZDR` | 设为 `1` 强制发送 `x-cmd-zdr: 1` 零数据保留头（无可用渠道时闭锁报错） |
| | `DSH_COMMAND_CODE_ENV` / `DSH_COMMAND_CODE_ENDPOINT` | 切换 API 环境或覆盖端点地址 |
| **GLM** | `ZCODE_DATA_BASE_DIR` | 覆盖本机 ZCode 数据目录（默认 `~/.zcode`） |
| | `DSH_GLM_CN_BUSINESS_HOST` / `DSH_GLM_INTL_BUSINESS_HOST` | 覆盖国区 / 国际区业务与配额主机 |
| | `DSH_GLM_CN_API_HOST` / `DSH_GLM_INTL_API_HOST` | 覆盖国区 / 国际区模型面主机 |
| | `DSH_GLM_CN_AUTHORIZE_URL` / `DSH_GLM_INTL_AUTHORIZE_URL` | 覆盖两区浏览器授权地址 |
| | `DSH_GLM_CN_APP_ID` / `DSH_GLM_CLIENT_ID` / `DSH_GLM_KEY_NAME` | 覆盖 OAuth 应用标识与自动创建的 Key 名称 |
| | `DSH_GLM_OAUTH_API_BASE` / `DSH_GLM_OAUTH_WEB_BASE` | 覆盖 ZCode OAuth 控制面基址 |
| **Step Code** | `STEPCODE_AUTH_PATH` / `STEPCODE_LEGACY_AUTH_PATH` | 显式指定本机 `stepcode` 客户端 `auth.json` 或旧登录态路径 |
| | `STEPCODE_CONFIG_DIR` / `STEP_CODING_AGENT_DIR` | 覆盖本机 `stepcode` 配置目录或 Agent 根目录 |
| **Cline Pass** | `CLINE_PASS_API_KEY` | 号池为空时自动投射为首要账号的静态 API Key（不落盘） |
| **Qoder** | `QODER_CLI_AUTH_PATH` / `QODER_CLI_MACHINE_ID_PATH` | 显式指定本机 `qodercli` 凭据文件或 `machine_id` 路径 |
| **OpenDesign** | `OPENDESIGN_API_KEY` | 号池为空时自动投射为首要账号的静态 API Key（不落盘） |
| **WorkBuddy** | `CODEBUDDY_AUTH_DIR` / `WORKBUDDY_CONFIG_DIR` / `CODEBUDDY_CONFIG_DIR` | 覆盖本机 CodeBuddy / WorkBuddy 桌面端凭据与密钥目录 |
| **Claude API** | `DSH_CLAUDE_API_CLI_VERSION` | 两条 Claude 线路共享版本的兼容别名；与订阅变量冲突会报错。仅自动采用已有 cch 种子的 npm 版本，双方均超过各自缓存 TTL 后切换 |
| | `DSH_CLAUDE_CCH_SEED` | 与未知版本的显式 pin 成对提供 cch 种子（64 位 hex）；没有种子的 pin 不会发出可能错误的签名 |
| | `DSH_CLAUDE_API_REQUEST_COMPRESSION` | 设为 `0` 关闭 Claude API 官方端点的 gzip 请求压缩 |
| **Grok** | `GROK_AUTH_PATH` | 覆盖只读导入的 Grok Build 凭据路径（默认 `~/.grok/auth.json`）；导入后从不写回该文件 |
| **OpenCode Go** | `DSH_OPENCODE_GO_REQUEST_COMPRESSION` | 设为 `0` 关闭官方端点的 gzip 请求压缩 |
| **OpenCode Zen** | `DSH_OPENCODE_ZEN_REQUEST_COMPRESSION` | 设为 `0` 关闭官方端点的 gzip 请求压缩 |
| **ChatGPT API** | `DSH_CHATGPT_API_REQUEST_COMPRESSION` | 设为 `0` 关闭官方 Responses 端点的 zstd 请求压缩 |
| **Sub2API** | `DSH_SUB2API_REQUEST_COMPRESSION` | 设为 `0` 关闭模型 POST 的 zstd 请求压缩 |

本次新增的其余 10 条线路（`copilot`、`volcengine-ark`、`qianfan-token-plan`、`longcat`、`xiaomi-mimo`、`tencent-tokenhub`、`alibaba-token-plan`、`opencode-zen`、`chatgpt-api`、`sub2api`）没有专用环境变量：套餐 / 部署 / 区域都在设置卡里选，凭据只走各线路的凭据路由（`/credentials`、`/access-key`、`/secret-key`、`/cookie` 或 `/login/*`）。

---

## 6. 安全与隐私不变量

1. **凭据只留宿主（Host-Only）**：所有线路的 `access_token`、`refresh_token`、API Key、PKCE `code_verifier`、设备密钥及业务 JWT 只存在于宿主内存与本地凭据存储中，**绝不下发给 Web 浏览器、绝不写入 `settings.yaml`、绝不打印到日志**。唯一例外是用户主动发起的 WorkBuddy 登录凭证导出：宿主只返回口令加密后的密文文件，口令与明文令牌都不进入状态 DTO、日志或配置；文件由用户自行保管。诊断消息提及令牌时只输出不可逆指纹（`sha256:.../len:...`）。
2. **同源变更校验（Same-Origin POST）**：全部修改状态的宿主 HTTP 路由强制要求同源 JSON `POST` 并联合校验 `Origin` 与 `Host` 请求头，防御跨站请求伪造（CSRF）。
3. **本机凭据只读隔离**：所有 `adopt`（导入本机 CLI / 桌面端登录态）模块在点击导入前仅做 `stat` 探测，导入后从不创建、修改或删除第三方客户端文件，也不跨进程抢刷单次轮换令牌。
4. **多模态本地文件获取仅限回环**：工具结果与附件中的本地图片（`/describe-image/raw/...`）只通过受控的回环/宿主附件通道读取，拒绝任意外部私网探测。
5. **写入后回读校验与原子替换**：凭据与偏好落盘均采用临时文件原子替换或加密后立刻回读校验，校验不通过立即抛错，绝不破坏既有有效凭据。

## MOSSBRIDGE

MOSSBRIDGE 在设置卡粘贴 API Key，可以添加多个，并在账号卡片里手动切换；没有自动轮询——一条请求只会用当前选中的那把 Key。每个 Key 保存前先向 `/v1/models` 验证。保存后自动读取该 Key 当前分组可用的模型，无需手工填写分组或协议。可配置对话模型勾选、上下文窗口覆盖、默认推理等级和独立代理。

目录与额度快照只用于同一 Key，不会跨 Key 复用；切换 Key 会重新读取。

## Claude API

Claude API 在设置卡粘贴单个 API Key；端点默认官方地址，可改为任意 http/https origin。可配置对话模型勾选（未设置跟随目录、显式空选为全不启用）、上下文窗口覆盖、默认推理等级、缓存时长 5m/1h、快速模式、服务端压缩开关与独立代理。

客户端版本由两条 Claude 线路共享。后台仍读取 npm latest，但只有代码已登记对应 cch 种子的版本才进入候选；未知版本继续使用最后的已验证组合。两条线路各自最近一次活动都超过其记住的缓存 TTL 后才切换，活跃线路会阻止另一线路单独升级。`DSH_CLAUDE_CLI_VERSION` / `DSH_CLAUDE_API_CLI_VERSION` 是同一 pin 的兼容别名，冲突时明确报错；未知 pin 需成对设置 `DSH_CLAUDE_CCH_SEED`。压缩块、版本缓存与模型能力记忆（`claude-api-capability-memory.json`，端点+模型为键、7 天过期）位于 `$DSH_HOME/storages`，属主可读写；服务端压缩对任何路由到本线路的压缩请求生效，上游拒绝时同调用退回客户端压缩。

## Composio Arena（实验）

`composio` 使用 Composio Dashboard 登录会话（`orgSlug` + `wos-session`）而非项目 API Key，支持多账号池与 JSON 批量导入；设置页可直接粘贴导出的 `/api/arena` 请求头、`wos-session`、旧会话 JSON，或账号数组 / `{accounts:[...]}`，仅保留 `wos-session` 与组织标识。组织 slug 允许 `.`、`+` 等正常符号。凭据由平台加密存储承载，号池逻辑路径为 `$DSH_HOME/storages/composio-pool.json`（设置位于 `$DSH_HOME/storages/composio-settings.json`），旧单 Key 槽位会自动迁移并跟随当前主账号回写。各模型使用真实上下文与安全的默认输出预算；本地估算按文本长度及每张图片 1,600 tokens 预留，覆盖上下文最小 4,416。12 个视觉模型可接收 PNG、JPEG、GIF 或 WebP 图片，DeepSeek V4 Pro 仅接受文本；Cookie 仅在主机侧发往 Dashboard，不能放进聊天、预设或客户端配置。详见 [Composio 实验线路](composio-line-plan.md)。
