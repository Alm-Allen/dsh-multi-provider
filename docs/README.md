# 项目文档导航（Documentation Index）

欢迎查阅 `@alm-allen/dsh-multi-provider` 文档库。本目录收录面向普通用户、部署运维人员与代码贡献者的系统化手册，以及号池与设置中心的专题设计档案。

---

## 一、核心参考手册（推荐优先阅读）

| 文档 | 适用读者 | 核心内容 |
| --- | --- | --- |
| [根 README.md](../README.md) | 所有用户 | 项目简介、30 条供应线路矩阵、核心特性、快速安装与上手指南 |
| [供应线路完整指南（providers.md）](providers.md) | 所有用户 / 运维 | 全部 30 条线路的登录鉴权、本机 CLI 收编规则、模型能力、缓存与额度机制、验证边界及完整 HTTP 路由表 |
| [部署配置与安全参考（configuration.md）](configuration.md) | 运维 / 高级用户 | `cordis.patch.yml` 全量配置项、`poolStorage`（桌面密钥环 vs 无头服务器凭据库）、共享网络代理与 `web_fetch`、全量环境变量及安全不变量 |
| [架构设计与开发指南（architecture.md）](architecture.md) | 贡献者 / 维护者 | 目录与包导出边界、`volatile` 配置接线、共享号池内核、线路适配器结构与流可靠性、DSH 兼容边界与测试发版规范 |
| [故障排查手册（troubleshooting.md）](troubleshooting.md) | 所有用户 / 运维 | 登录回调/钥匙环报错、路由冲突、401/403/429/5xx 分类、上下文溢出与图片预算、`fake-ip` 代理抓网页排障 |

---

## 二、专题参考

| 文档 | 说明 |
| --- | --- |
| [多账号号池设计稿（design-multi-account-pool.md）](design-multi-account-pool.md) | 统一号池的轮转策略、429 冷却与 401 失效标记、`keyring` 与 `credentials` 双存储后端的设计取舍 |
| [单账号精细额度设计（per-account-quota.md）](per-account-quota.md) | 逐账号额度与额度窗口的采集、缓存与展示口径 |
| [订阅服务设置中心重构（settings-hub-redesign.md）](settings-hub-redesign.md) | Web 设置中心（订阅服务总览页与各线路设置卡）的信息架构与交互设计 |
| [代理详情页与控件规范（provider-detail-ui.md）](provider-detail-ui.md#6-生产界面) | 当前生产界面的账号、模型、设置分区，帮助图标和线路差异 |
| [运行时控制与设计取舍（provider-runtime-controls.md）](provider-runtime-controls.md) | `DSH_PROVIDER_CONCURRENCY` 并发闸门、`DSH_PROVIDER_DIAGNOSTICS` 安全诊断日志、`DSH_COMMAND_CODE_ZDR` 隐私头及明确不采纳的特性边界决策 |
| [协议测试矩阵（provider-protocol-test-matrix.md）](provider-protocol-test-matrix.md) | 跨线路协议映射、流式解析、错误分类与重试策略的离线测试覆盖矩阵 |
| [Composio 实验线路设计与证据](composio-line-plan.md) | 云端沙箱原始调用链、模型事实与本地预算、工具/流限制、来源与未验证边界 |
