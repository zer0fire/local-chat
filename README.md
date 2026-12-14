# local-chat

在同一局域网内用五位连接码建立一对一文本聊天。两台设备都需要安装 Bun，并在项目目录执行一次以下命令。

```bash
bun install
bun link
```

在第一台设备上运行以下命令，保持终端打开。

```bash
local-chat start
```

假如屏幕显示 `K7D3P`，在第二台设备输入以下命令。字母大小写均可。

```bash
local-chat start k7d3p
```

两端显示“已连接”后，输入文本并按回车发送。任一端按 `Ctrl+C` 即可结束会话。再次启动会生成新码。

也可以在项目目录直接运行 `bun run start` 和 `bun run start k7d3p`。查找超时请核对连接码并确认网络允许 IPv4 组播和设备间 TCP 直连。当前消息以明文传输，连接码仅用于找到会话。
