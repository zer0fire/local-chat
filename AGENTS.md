# AGENTS.md

local-chat 是用 Bun 和 TypeScript 开发的局域网点对点聊天工具。

开发前先阅读 [docs/index.md](docs/index.md)，按任务查阅相关主题的规范和补充文档。

## 常用命令

- 用 `bun install` 安装依赖。
- 用 `bun run start` 生成连接码，在另一个终端用 `bun run start <连接码>` 加入聊天。
- 用 `bun test` 运行测试，用 `bun run typecheck` 和 `bun run format:check` 检查类型和格式。

## 代码约定

- 使用 TypeScript 严格模式，按项目的 Prettier 配置格式化修改过的文件。
- Ink 组件负责展示和交互。业务逻辑放在应用层，网络操作由基础设施层处理。
