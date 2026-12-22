# 供应商详情页 UI 优化提案（已选 C · 按截图修订）

> 状态：用户已选 C 双栏设置中心，已按四轮截图反馈修订 Demo，并已开始落地生产组件（第一批：双栏外壳与共享控件样式）。打开 [ui-demo/detail-options.html](../ui-demo/detail-options.html) 默认看 C 修订版，也可切换其余方案和四条线路配置。
>
> 原则：**各线路的配置可以不同，设计元素统一**。不把 30 条线路的表单拉成一样，只统一外壳、层级、行、控件、状态和反馈。

## 0. 已选方向与截图反馈（2026-12-22）

- **已选 C · 双栏设置中心。**
- **反馈 1：侧栏的「● 已启用」不要。** 顶部开关已经表达状态，不重复写。C 侧栏只留品牌、名称、摘要 `8 个账号 · 1/32 个模型` 与分区导航。
- **反馈 2：账号展开后的内容空间利用率不够高。** 去掉摘要已有且重复的「区域」「令牌到期」，把剩余的 `UIN`、`上次调用`、`账号协议` 三个事实压成一条约 38px 的单行信息条，三个操作按钮同行右对齐。展开后的内容高度从多行灰块压到一行，信息不再重复。
- **反馈 3：类似「● 已连接」的状态都可以不要。** Claude API 凭证卡、Ollama 本地服务卡移除绿色状态点、「已连接」和「已保存」字样，只留真正有用的上次验证 / 延迟。启用状态只由开关表达，异常才提示。
- **反馈 4：多账号的每行改用开关，开关跟 DSH 统一，不用蓝色。** 开关按平台的 `--dsw-alias-brand-primary` 语义：浅色近黑、深色近白，开启态滑块用前景反色。WorkBuddy 每行账号也改卡片样式（细边框、圆角、浅灰底），同款开关放每行右端，代替「当前使用」徽章；默认前 3 个开启、最后 1 个关闭示意。
- **反馈 5：模型页顶栏合并。** 原「模型 / 1/32 已启用 + 全选全不选」和下一行搜索框，合成一条：左「模型 1/32 已启用」、中间弹性搜索框、右两个按钮。
- **反馈 6：打勾用 DSH 原生 Checkbox。** 16×16、0.5px 边框、4px 圆角；选中底 `--dsw-alias-button-primary-fill`（即 `brand-primary`），12px 的 check-outline 单线勾（非文字 ✓）。
- **反馈 7：设置里能开关化的尽量都开关化。** WorkBuddy「每日签到」「每日额度护栏」与 Claude API「Prompt 缓存」从折叠文字行改 DSH 同款开关行；非布尔的 select、折叠信息行保持原控件。
- **反馈 8：下拉框式设置按 DSH 原生样式优化。** 网络代理、协议模式从「右侧文字 + ›」的伪折叠改成真下拉：参考 DSH `PreferenceRow` 的 selector pill，高 36px、圆角 12px、无边框、浅灰底（`--dsw-alias-bg-module-platform`）、14px 字体、右端 chevron；展开是 16px 圆角浮层，选中项带 ✓。默认思考深度、默认模型等原有 select 同步换同一套，行标题 14/22、说明 12/18、行距 16px 与 DSH 一致。

## 1. 现状盘点

统计口径：只读 `src/client` 下 30 条线路各自的 `*Section.tsx`（排除 `common/` 共享块与 `ProviderHubSection.tsx`）的 JSX 静态计数；不把共用组件内部的文案重复计入。

| 指标 | 数值 | 读法 |
|---|---:|---|
| 详情页 Section | 30 个 | 30 条线路各有一个独立 Section，共 11,741 行源码 |
| `dsha-group` 分组 | 161 个 | 平均 5.4 组 / 页，最多的 Step Code 有 9 个 `<h3>` |
| 分组标题 `<h3>` | 164 个 | 大小、间距与右侧操作的位置各页写法有差 |
| `dsha-muted` 说明 | 337 处 | 平均 2.1 条 / 组；几乎每条设置旁边都常驻一段解释 |
| `<details>` 折叠 | 24 个 | 30 页合计，绝大多数次要配置默认铺开 |
| `<button>` / `<select>` / `<input>` | 220 / 94 / 90 | 控件种类不多，但同一种控件在不同页的外观不一致 |
| 共享块 | AccountPool 21/30 · ModelChecklist 29/30 · ContextWindowEditor 27/30 · 代理/协议 29/30 | 底子已有，页面外壳和排版仍各写各的 |

结论：重复的不是功能，是页面语法。当前一页先给 3–5 个同级分组，每组再给标题、说明、行、按钮；没有统一的身份头和标签，用户要先读说明才知道哪里能点。应统一的是「谁、开没开、看哪一类、当前值是什么」，详情仍可按线路的配置组增减。

## 2. 统一的 8 个设计元素

| # | 元素 | 统一规格（三案共享语义，呈现随方案） |
|---|---|---|
| 01 | 身份头 | 40px 品牌图 + 20px 名称 + 一行摘要（账号数 · 模型数）+ 开关；启用状态只由开关表达，不另写文字；每页只出现一次 |
| 02 | 一级分区标签 | 13px，计数为 11px 次级字；A/C 用下划线、B 用浅药丸；同一时刻只有一个选中态，没有内容的标签不显示 |
| 03 | 分组标题 | 14px / 650；右侧只放一个最高优先操作（例如「添加账号」「刷新模型」） |
| 04 | 设置行 | 44px 一条：左 label，右当前值或控件；解释默认收起，需要才展开 |
| 05 | 折叠行 | 原生 details；一行 label + 当前值 + ›；打开才看字段、阈值和说明 |
| 06 | 表单控件 | 下拉选择按 DSH `PreferenceRow`：36px 高、12px 圆角、浅灰底、14px；输入 / 按钮 32px；主按钮每屏最多一个；开关与勾选均用 DSH 原生语义 |
| 07 | 异常提示 | 不显示「已连接／已启用／当前使用」等状态词；启用态只由 DSH 同款开关表达，异常才提示 |
| 08 | 反馈条 | 一行结果 + 一个操作；不弹窗、不先写两段解释 |

配置差异怎么接：只按能力显示对应的标签和分组，不新增第二种视觉。WorkBuddy（号池 + 配额 + 签到）走完整型；Claude API（只有 API Key）用同一张凭证卡；Ollama（本地地址）用同一张连接卡；Composio（只剩一个设置组）只显示一个标签。

## 3. 三套可选择的排版

### A · 原生清单（推荐起点）

- 延续 DSH 原生设置页：白底、细线、一列到底、下划线标签；不新增卡片皮肤。
- 头部三件：返回条 → 品牌 + 名称 + 状态 + 摘要 + 开关 → 下划线标签。
- 分组靠一条 `dsha-group` 分隔线隔开；普通设置按压平的行；账号列表每一行先给一行摘要，点开才看 UIN / 到期 / 操作。
- 改动最小、最稳；缺点是对「数字型」信息（账号 8、模型 1/32）没有横向扫读区。

### B · 卡片工作台

- 身份头放大（26px 名称 + 40px 品牌）；下方一块四列数字摘要（账号 / 模型 / 本期已用 / 设置组）。
- 标签换成轻量药丸 segment；账号行是圆角小卡片；设置组仍沿用同一 `设置行`和`折叠行`。
- 更像刚改完的「已启用优先」概览，层级最强、扫读最快；缺点是比 A 多一层底色和阴影，视觉重量更大。

### C · 双栏设置中心

- 左边 236px 固定栏：品牌、名称、摘要和纵向分区导航（数量右对齐）；**不重复显示已启用**（顶部开关足够）。
- 适合配置最多的线路，轮转标签不用在长页里找；在窄屏（<800px）折叠为顶部导航。
- 最像设置中心，但对只有 1 个设置组的极简线路显得空。
- **已选修订：** 账号展开区只留 `UIN` / `上次调用` / `账号协议` 三个不重复的事实，单行排完，操作按钮同一行右对齐；原先重复的「区域」「令牌到期」和四列留白删掉。
- **第 3 轮修订：** WorkBuddy 账号行改卡片（圆角边框、浅灰底，展开变白）；每行右端加 36×20 的 DSH 同款开关，前三个开、最后一个关；删除「当前使用」徽章与 Claude API / Ollama 的「已连接」状态字。
- **第 4 轮修订：** 模型页顶栏合并为一条（标题计数 / 搜索 / 全选·全不选）；勾选框改 DSH 原生 Checkbox + check-outline（16×16）；每日签到、每日额度护栏、Prompt 缓存改 DSH 同款开关行。
- **第 5 轮修订：** 网络代理、协议模式改 DSH `PreferenceRow` 同款 selector pill（36×12 圆角、浅灰底、chevron、展开菜单带选中 ✓）；默认思考深度、默认模型等全部 select 同步换皮；字段行标题 14/22、说明 12/18、padding 16。

## 4. 我的建议

用户已选 **C 双栏设置中心**，本轮以 C 修订版为准。A/B 留作历史对照；三案共用第 2 节同一套设计元素，不改变各线路的配置逻辑。

## 5. Demo 与截图

- 交互入口：[ui-demo/detail-options.html](../ui-demo/detail-options.html)
- 已选 C 修订版（默认）：`ui-demo/preview-detail-options.png`（同 `ui-demo/preview-detail-options-c.png`）
- C 修订局部放大：`ui-demo/preview-detail-options-c-revised.png`
- 第 4 轮：模型页（合并顶栏 + DSH 勾选框）`ui-demo/preview-detail-options-c-models.png`
- 第 5 轮：设置页（DSH 下拉样式，关闭态）`ui-demo/preview-detail-options-c-settings.png`
- 第 5 轮：设置页（下拉菜单展开）`ui-demo/preview-detail-options-c-settings-open.png`
- A 留档：`ui-demo/preview-detail-options-a.png`
- B 留档：`ui-demo/preview-detail-options-b.png`
- Demo 可切换：方案 A/B/C；线路 WorkBuddy（全量型）、Claude API（凭证型）、Ollama（本地型）、Composio（极简型）；账号 / 模型 / 设置标签；账号展开与设置折叠。地址参数：`?option=a|b|c&provider=workbuddy|claude-api|ollama|composio&tab=accounts|models|settings&theme=dark`。
- 页面上的「设计元素统计」来自生产源码的静态计数；Demo 内的数据均为示意。


## 6. 生产实现进度（截至 2.0.1）

- **已落地：双栏外壳。** `ProviderHubSection` 输出 `.dsh-hub-detail-page` / `.dsh-hub-detail-side` / `.dsh-hub-detail-main`：侧栏顶部为 logo 与返回、名称 + 从 overview 取的一行摘要 + 按线路实际内容生成的「账号 / 模型 / 设置」分类导航（没有对应内容的线路省略该分类）；默认显示第一个可用分类，点击只显示该类的顶层 `.dsha-group`，不改各线路 Section 的数据逻辑。
- **已落地：共享视觉覆盖。** `hub-styles.ts` 的 `.dsh-hub-detail-body` 作用域把 `.dsha-select` 改 DSH 原生浅灰 36px/12px 圆角，`.dsha-btn-primary` 改 DSH `button-primary-fill`，`.dsh-mcl-check` 改 DSH 16px 方框 + 方形勾；`.dsha-account-card` 用 12px 圆角。
- **已落地：账号开关。** `AccountPoolSection` 的每张账号卡 header 新增 `.dsh-hub-switch.dsha-account-switch`，`aria-checked` 绑定当前 active 账号，点击非当前账号调用 `onSetPrimary`；详情内隐藏旧的 `dsha-badge.active` / `primary` 文字徽章。
- **本轮修订：** 详情内残留的原生 checkbox 统一为 DSH `Checkbox` 规格（16×16、0.5px 描边、4px 圆角、主色填充、12px check-outline），模型清单的勾形同步为 DSH check-outline；`role="switch"` 的 checkbox（`.dsha-switch`，含 Vercel 的缓存开关）改 DSH 同款 36×20 开关，并按 DSH Switch 补 `corner-shape: round` 保持胶囊轨道与圆形滑块；设置行的小字解释（`.dsha-pref-row .dsha-muted` 与 `.dsh-codex-check small`）收进 12px DSH info-outline 图标，hover / 键盘焦点显示同款 Tooltip 气泡。
- **待后续批次：** 模型页顶栏合并/搜索、布尔设置项按线路改成真实可写开关、DSH `PreferenceRow` 的完整下拉浮层与字段排版尚未逐线路迁移（本轮先落共用外壳与共享控件）。
