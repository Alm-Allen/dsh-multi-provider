# 第三方代理 · dsh-multi-provider

一个插件接入多条供应线路。**线路之间隔离，公共能力只实现一次。** 一条线路登录失败、额度耗尽或协议变更，不应影响其他线路。这里负责模型接入，不负责规定智能体如何思考、委派或使用工具。

[README](README.md) 列出当前线路和用户入口，[文档索引](docs/README.md) 按主题展开。新增或排查线路时，以注册代码、模型目录和测试为准，不在这里再维护一份会过期的线路表。

## 沿一次请求排查

| 从哪里出问题 | 先读 | 判断依据 |
| --- | --- | --- |
| 导航缺项、卡片不见、改完设置未刷新 | [客户端入口](src/client/index.tsx)、[线路卡片](src/client/hub/providers.tsx)、[设置中心](docs/settings-hub-redesign.md) | 主导航注册、卡片 ID、启用状态和模型目录刷新是否一致 |
| 线路可见却不可选、代理或限流未生效 | [宿主入口](src/index.ts)、[请求控制](src/host/common/model-request-control.ts)、[运行控制](docs/provider-runtime-controls.md) | 实际注册 ID、控制键、模型过滤与线路配置 |
| 账号丢失、调度错误、额度不准 | [配置与存储](docs/configuration.md)、[号池设计](docs/design-multi-account-pool.md)、[逐账号额度](docs/per-account-quota.md) | 存储模式、账号作用域、冷却原因和额度来源 |
| 工具参数、图片、思考块或流式事件异常 | [线路协议](docs/providers.md)、[协议测试矩阵](docs/provider-protocol-test-matrix.md) | 先对照该线路实际走的协议，再看请求映射和响应事件顺序 |
| 多条线路出现相同问题 | [共享架构](docs/architecture.md)、`src/host/common/` | 共用的代理、流空闲检测、上下文预算、目录快照和同源校验 |

## 先分清三种 ID

同一个名字不一定贯穿整条调用链。比如 Claude 订阅的控制键和卡片 ID 都是 `claude`，但实际注册的是 `claude-subscription`。把三处强行统一，会让既有配置失效。

| 线路 | 请求控制键 | DSH 注册 ID / 卡片 `proxyLine` | 卡片 `id` |
| --- | --- | --- | --- |
| Codex 订阅 | `codex-chatgpt` | `codex-chatgpt` | `chatgpt` |
| Claude 订阅 | `claude` | `claude-subscription` | `claude` |
| WorkBuddy | `workbuddy-subscription` | `workbuddy-subscription` | `workbuddy` |

- 查 `CONTROLLED_PROVIDERS`、`normalizeControlledProvider` 和 `HUB_PROVIDERS`，不要从显示名推导路由。新增线路按 [接入清单](.dsh/skills/add-subscription-line/SKILL.md) 逐处核对；实验线路也要检查，例如 [Composio](docs/composio-line-plan.md)。
- 设置入口在主导航“代理”，`main` 与 `sidebar.panellist` 共用 `dsh-multi-provider`。`ProviderHubPage` 管页面外壳，`ProviderHubSection` 管总览和详情。不要恢复插件配置页里的重复入口。

## 账号与数据边界

- **包名不是存储地址。** `POOL_RECORD_SCOPE`、`DEFAULT_SERVICE`、`keychainService`、`PREFERENCES_NAMESPACE`、`dsh-chatgpt-subscription-preferences.json` 及 `$DSH_HOME/storages/dsh-chatgpt-subscription/` 保留旧名。改这些值会让用户看起来像是丢了全部账号。
- `poolStorage` 只有 `keyring` 和 `credentials`。前者默认使用 Windows CurrentUser DPAPI、macOS Keychain 或 Linux Secret Service；后者交给 DSH 凭据库，不等同于系统密钥环。保留文件权限和账号隔离，不新增静默切换。
- 外部客户端资料只能按用户授权只读导入，不能改写、删除或回填。密钥留在宿主，账号列表仅返回必要的展示信息；日志、错误、测试样例和浏览器响应都不能暴露原始凭据。改变状态的请求必须通过 `isSameOriginMutation`。
- 账号级冷却和上游整体过载分开处理。不要因一次全局故障把整个号池轮空。公用逻辑放在 [账号池](src/host/common/account-pool.ts) 和 [存储层](src/host/common/pool-storage.ts)，不为新线路复制一套调度器。

## 协议适配与上游同步

先指出要修正的请求字段、响应事件或账号状态，再决定改哪一层。保留中途 `system` 消息的位置，只有开头连续的系统消息可合并。不要把一个供应商的特殊格式推广到所有线路。

- MiniMax 的工具参数修复、GLM 对签名思考块来源和内容的核验、Kimi 的缓存亲和与续热都有各自的协议条件。不能伪造签名或把上一条线路的推理块带到新线路。自动标题短路也仅适用于本插件的线路。
- 对照上游 `@eddyskywalker/dsh-chatgpt-subscription` 时，只选取协议适配、模型目录、账号池、额度及明确需要的请求优化。不要整包合并，也不要引入行为提示、工具干预、顾问、自动压缩或媒体生成等无关能力。
- 宿主文案在 `src/host/common/i18n/`，客户端核对 `LocaleNamespaceMap` 和对应词典。中文、英文、俄文同步修改，全部文件使用 UTF-8 无 BOM。客户端保持自包含，改本地 `SlotMap` 前对照对应 DSH 源码。

## 验证与交付

1. 先跑相关线路的离线用例。共享层变更至少选另一条线路做对照，覆盖正常返回、失败、取消和流式结束；协议测试通过不等于真实账号登录或额度查询已验证。
2. 公共类型或依赖变化时用本地 TypeScript 执行 `tsc -b --force`，再运行 `npm run typecheck`、`npm run build`、`npm test`。先构建再跑全套，因为部分测试加载 `lib/`。不要提交 `lib/`、本机凭据或临时打包文件。
3. 宿主接口对照 `../deepseek-harness/` 的目标版本。保留 `@deepseek-ai/dsh-*` 的 `*` peer 声明，不添加 `engines.dsh`。发布另按 [发布流程](.dsh/skills/release-plugin/SKILL.md) 执行，不把发布脚本当作普通验证命令。
