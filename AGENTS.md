# 仓库指引

## 项目结构与模块划分

本仓库（`@alm-allen/dsh-multi-provider`）是 DeepSeek Harness（DSH）的多订阅接入插件。它注册 **15 条相互隔离的供应线路**，每条线路自带模型适配器、凭据存储与号池（按线路能力）、模型目录、宿主 HTTP 路由、Web 设置卡与额度胶囊。

源码在 `src/`；构建产物输出到被 git 忽略的构建目录，必须由 `npm run build` 生成，不要手改。

- `src/index.ts`：**唯一的宿主入口**。`Config` schema、15 条线路的接线、共享内核初始化与公开类型再导出都在这里。
- `src/client/index.tsx`：**唯一的浏览器入口**（打包为浏览器端 bundle）。注册「设置 → 订阅服务」分区与 13 条线路的输入框额度胶囊。
- `src/compat.ts`：跨层常量（`ROUTE_PREFIX`、`PLUGIN_VERSION`、Codex 的 OAuth 端点与上游端点）。
- `src/host/`：宿主侧实现。`src/host/` 根目录下的文件就是 Codex（ChatGPT 订阅）线路（`adapter.ts`、`oauth-service.ts`、`responses-client.ts`、`responses-mapper.ts`、`codex-account-pool.ts`、`codex-catalog.ts`、`routes.ts`）；其余线路各占一个子目录：`claude/`、`claude-api/`、`cline-pass/`、`command-code/`、`glm-coding-plan/`、`kimi-code/`、`minimax-code/`、`ollama/`、`opendesign/`、`qianwen-token-plan/`、`qoder/`、`relayone/`、`step-code/`、`workbuddy/`。
- `src/host/common/`：共享内核（多账号池、`poolStorage`、代理管理器、双阶段流空闲看门狗、上下文溢出、输出预留、图片预算、目录快照、同源校验、三语运行时）。新增线路必须复用它，不要复制另一条线路的实现。
- `src/client/`：设置中心（`hub/`）、各线路设置卡与额度胶囊（`<line>/`）、共享号池卡片（`common/`）、俄语语言包（`locales-ru/`）。
- `src/shared/`：宿主与浏览器共用的无副作用契约（DTO 与线路常量）。
- `test/`：Vitest 测试套件；`test/setup/isolated-home.ts` 把 `DSH_HOME` 指向临时目录。
- `docs/`：参考手册（`providers.md`、`configuration.md`、`architecture.md`、`troubleshooting.md`、号池与额度设计、协议测试矩阵等）。
- `.dsh/skills/`：仓库维护技能（`add-subscription-line`、`release-plugin`），不随 npm 包发布。
- `.github/workflows/`：`ci.yml`（Linux 与 Windows 上的类型检查、构建、测试与打包体积核对）与 `release.yml`。

包导出只有两个子路径：`.`（宿主入口）与 `./client`（浏览器入口）。没有其它子入口。

## 宿主版本面向

`package.json` 的 `peerDependencies` 仍保留从 `0.1.2-alpha.5` 起的版本区间，那是给既有安装做依赖解析用的。**本版本实际只面向 `@deepseek-ai/dsh` `0.2.2-rc.3` 一代构建与验证**：历史兼容分支尚未清理，但不在支持范围内，也不要按旧代际的行为做新增设计。

改动版本敏感的接缝（设置服务、附件、工具、客户端槽位、会话事件）时，按 `0.2.2-rc.3` 的形状写，不要为了旧代际新增分支。需要理解共享内核的既有约束时先读 `docs/architecture.md`；需要新增或扩展一条线路时先按 `.dsh/skills/add-subscription-line/SKILL.md` 的接缝清单推进。

## 构建、测试与开发命令

```powershell
npm run typecheck
```

对宿主工程、客户端工程与 `test/tsconfig.json` 做 TypeScript 检查。改过公共类型或依赖后，跑一次 `npx tsc -b --force`，避免陈旧的 `.tsbuildinfo` 缓存掩盖错误。

```powershell
npm test
```

跑离线 Vitest 套件（OAuth、SSE 流、额度载荷、DPAPI / keyring 存储与 jsdom 客户端行为全部 mock）。

```powershell
npm run build
```

`tsc -b` 产出类型声明，`tsdown` 打包出 ESM 宿主入口与 CJS 浏览器 bundle。

```powershell
npm pack --dry-run
```

改动包元数据、`exports` 或 `files` 之后，用它核对最终发布的文件清单。

## 发布

`publishConfig` 故意不带 `tag`：稳定版发布即落在 `latest`；预发布请显式指定 `--tag alpha`。

构建输出是增量写入的目录，删除源码后可能残留旧的 `.d.ts`。发布前按 `.dsh/skills/release-plugin/SKILL.md` 操作，确保打包内容来自一次干净构建，并核对 `src/compat.ts` 的 `PLUGIN_VERSION` 与 `package.json` 的 `version` 一致。

## 编码风格、i18n 与命名

使用严格 TypeScript 与 ESM 导入。改动要小而集中，与邻近代码保持一致：函数与变量用 camelCase，React 组件与类用 PascalCase，包名、插件 id 与路由标识用 kebab-case。

新增用户可见文案时：

- 宿主侧文案放在 `src/host/common/i18n/{zh,en,ru}.ts`，其中 `en` 与 `ru` 以 `keyof typeof zh` 做编译期校验。
- 客户端命名空间在 `src/client/index.tsx` 的 `LocaleNamespaceMap` 里强类型声明；中英文字典在 `src/client/locales.ts`，俄语在 `src/client/locales-ru/`。
- 所有源文件、配置与文档都不得带 UTF-8 BOM，`test/package-integrity.test.ts` 会强制检查。

## 测试规范

测试位于 `test/*.test.ts`（浏览器行为用 `.tsx`，并在文件头声明 `// @vitest-environment jsdom`）。行为改动要同步补聚焦的单元或集成测试，尤其是协议映射、流式客户端、OAuth 与号池状态机。

测试不得依赖真实凭据或外网连接。

## 提交与 PR 规范

提交信息用简明的祈使句并带 Conventional Commit 前缀（`feat:`、`fix:`、`test:`、`docs:`、`refactor:`、`chore(release):`）。PR 描述要包含问题陈述、改动摘要、实际执行过的验证命令；改动客户端界面时附截图。

## 安全与配置不变量

- 凭据只留在宿主：绝不打印原始令牌或 Key，绝不把密钥放进浏览器 DTO。
- 会改变状态的宿主路由必须保留同源校验（`isSameOriginMutation`，检查 `Origin` 与 `Host`），不得放宽。
- 不得写入或删除外部客户端的文件（`codex`、`claude`、`zcode`、`stepcode`、`qodercli`、`minimax`、`codebuddy`）。
- 保留 Windows CurrentUser DPAPI、macOS Keychain、Linux Secret Service 与 `0600` 独占权限这三条存储路径的语义。
- 保留本地附件读取与网页抓取上的 SSRF 防护。
