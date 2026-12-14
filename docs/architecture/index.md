# 系统架构与目录

本页介绍技术选型、模块职责和项目结构。具体交互与实现方案按专题收录在 `docs/architecture/` 下。

## 补充文档

- [终端输入框与斜杠命令](cli-interaction.md)（待审查）涵盖输入框草图、快捷键、命令行为，以及[实现边界与验收](cli-interaction.md#实现边界与验收)。

## 技术选型

| 分类                 | 技术方案                                   |
| -------------------- | ------------------------------------------ |
| Runtime              | Bun                                        |
| Language             | TypeScript Strict                          |
| CLI                  | Commander.js                               |
| Terminal UI          | Ink + React                                |
| State                | 轻量 External Store + useSyncExternalStore |
| Architecture         | 轻量六边形架构                             |
| Dependency Injection | 普通函数和构造参数注入                     |
| Discovery            | mDNS + DNS-SD                              |
| Discovery Fallback   | 手动 IP 直连                               |
| Transport            | Bun 原生 TCP                               |
| Protocol             | Length-Prefixed Binary Framing             |
| Control Message      | JSON                                       |
| File Transfer        | Stream + Binary Chunk                      |
| Integrity            | 流式 SHA-256                               |
| Config               | 本地 JSON                                  |
| Validation           | 运行时校验                                 |
| Testing              | Bun Test                                   |
| Formatting           | Prettier                                   |
| Process Model        | 单进程、单活跃会话                         |
| Distribution         | Bun Compile                                |

## 系统架构

采用轻量六边形架构。下图的箭头表示代码依赖方向。

```text
CLI ────────────► Application ───► Domain
                       ▲
Infrastructure ────────┘
```

应用层定义发现、连接和文件读写接口，基础设施层实现这些接口。入口负责组装各层，通过普通函数或构造参数注入实现。

### 运行时职责

| 职责                  | 负责模块                                                                   |
| --------------------- | -------------------------------------------------------------------------- |
| 创建和持有 TCP Server | 基础设施层的 TCP 适配器按应用运行时的指令启动和关闭监听                    |
| 维护当前连接          | 会话管理器决定保留哪个会话，TCP 适配器持有 Socket                          |
| 维护设备列表          | 设备管理器按 Device ID 合并发现记录，更新地址和在线状态                    |
| 接收网络事件          | 发现和 TCP 适配器接收事件，协议模块解析并校验消息，应用层处理业务事件      |
| 决定能否传输文件      | 传输管理器检查会话状态、文件限制和接收方确认结果                           |
| 通知 Ink 更新         | 应用层向外部 Store 发布状态快照，Ink 通过 `useSyncExternalStore` 订阅      |
| 启动与退出            | 应用运行时协调各模块启动、停止及启动失败后的清理，各模块释放自己持有的资源 |

### 命令行层（CLI Layer）

负责：

- 命令解析。
- 终端界面渲染。
- 用户输入处理。
- 消息和通知展示。
- 文件传输进度展示。
- 用户交互状态管理。

CLI 层不能直接实现网络协议或文件传输逻辑。

终端交互的[设计稿](#补充文档)划分了草稿、会话消息和设备查询的职责。关闭一个视图只释放该视图的资源，应用运行时继续持有当前会话。

### 应用层（Application Layer）

负责协调应用层的业务用例。

建议包含以下用例：

- DiscoverPeers
- ConnectToPeer
- SendMessage
- ReceiveMessage
- SendFile
- ReceiveFile
- DisconnectPeer

应用服务应该依赖抽象接口，而不是直接依赖具体 CLI 组件。

### 领域层（Domain Layer）

负责核心业务模型和业务规则。

建议实体：

- Peer
- Message
- FileTransfer
- Connection
- DeviceInfo

领域模型必须独立于终端渲染和网络实现。

### 基础设施层（Infrastructure Layer）

负责：

- 局域网设备发现。
- TCP 连接。
- 消息序列化。
- 文件流传输。
- 文件系统操作。
- 网络错误处理。
- 网络资源管理。

协议实现必须与应用层解耦。

## 推荐项目结构

主题目录与入口的引用规则见[文档索引](../index.md#文档组织与引用)。

初始项目结构参考如下：

    local-chat/
    ├── src/
    │   ├── cli/
    │   │   ├── commands/
    │   │   │   ├── start.ts
    │   │   │   ├── devices.ts
    │   │   │   └── config.ts
    │   │   ├── components/
    │   │   ├── screens/
    │   │   ├── hooks/
    │   │   └── index.ts
    │   │
    │   ├── application/
    │   │   ├── services/
    │   │   ├── use-cases/
    │   │   └── events/
    │   │
    │   ├── domain/
    │   │   ├── entities/
    │   │   ├── types/
    │   │   └── interfaces/
    │   │
    │   ├── infrastructure/
    │   │   ├── discovery/
    │   │   ├── network/
    │   │   ├── protocol/
    │   │   ├── transfer/
    │   │   └── filesystem/
    │   │
    │   ├── shared/
    │   │   ├── constants/
    │   │   ├── utils/
    │   │   └── errors/
    │   │
    │   └── index.ts
    │
    ├── tests/
    │   ├── unit/
    │   ├── integration/
    │   └── fixtures/
    │
    ├── docs/
    │   ├── index.md
    │   ├── architecture/
    │   │   ├── index.md
    │   │   └── cli-interaction.md
    │   ├── development/index.md
    │   ├── product/index.md
    │   ├── protocol/index.md
    │   ├── roadmap/index.md
    │   ├── testing/index.md
    │   └── workflow/index.md
    │
    ├── AGENTS.md
    ├── .prettierrc
    ├── .prettierignore
    ├── .gitignore
    ├── package.json
    ├── tsconfig.json
    ├── bunfig.toml
    └── README.md

此结构仅供参考，不要求在项目初始化时创建所有目录。

只有当目录存在实际的实现职责时，才创建对应目录。

避免创建空目录和不必要的抽象。

如果后续发现更合适的目录结构，可以在说明理由后调整，但必须保持模块职责清晰。
