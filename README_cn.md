# Hagicode Desktop

[![license](https://img.shields.io/badge/license-AGPL--3.0-ffd43b)](./LICENSE)
[![build](https://img.shields.io/github/actions/workflow/status/HagiCode-org/desktop/build.yml?branch=main&label=build)](https://github.com/HagiCode-org/desktop/actions/workflows/build.yml)

[English](./README.md)

Hagicode Desktop 帮助开发者通过桌面应用完成 HagiCode Server 的安装、启动和日常管理。

想在安装前看看界面，可以用电脑浏览器打开[网页演示版](https://desktop-demo.hagicode.com)，里面的数据是虚构的。

## 产品概览

Hagicode Desktop 把常用 HagiCode 操作集中到一个入口：首次配置、日常启动、服务检查、版本更新、包管理和 AI 执行器选择。

## 核心能力

- 引导首次配置，简化日常服务启动
- 在桌面端启动、停止、重启和切换 HagiCode Server 版本
- 在仪表盘中查看本机资源、服务状态和健康信息
- 管理包源、依赖项、许可证信息和运行时更新
- 选择 Claude Code、Codex、GitHub Copilot CLI 等执行器
- 通过系统托盘获得快捷的后台入口
- 界面支持 10 种语言，包括英文和简体中文

## 相关文档

- `docs/development.md` - 本地开发说明与更新源配置
- `docs/artifact-signing.md` - Windows 签名配置
- `docs/r2-storage-sync.md` - 后续发布同步说明
- `docs/i18n-hagi18n.md` - 使用 hagi18n YAML 源和生成的运行时 JSON 维护 Desktop 语言包

## 开发

使用 Node.js 24（CI 使用的版本）。pnpm 版本已在 `package.json` 中固定，首次使用前先运行一次 `corepack enable`。

```bash
pnpm install
pnpm run dev                  # 启动渲染进程、主进程和 preload 的监听构建，然后启动 Electron
pnpm run build:tsc:check      # 对主进程和 preload 源码做类型检查
pnpm run build:prod           # 完整构建，随后运行冒烟测试
pnpm run test:source <files>  # 用 Node 自带的测试运行器运行指定的 TypeScript 测试文件
```

打包和运行时脚本的测试位于 `scripts/__tests__/`，详见 `docs/development.md`。

## 许可证

本项目采用 GNU Affero General Public License v3.0（AGPL-3.0）授权，详见 [LICENSE](./LICENSE)。
