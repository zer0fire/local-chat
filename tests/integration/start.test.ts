import { expect, test } from 'bun:test';
import { createInterface } from 'node:readline';
import { spawn } from 'node:child_process';
import { advertise, findByCode } from '../../src/infrastructure/discovery';
import { generateCode } from '../../src/domain/code';
import { listen, join } from '../../src/infrastructure/tcp';

function start(...args: string[]) {
  const child = spawn(process.execPath, ['src/index.ts', 'start', ...args], {
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const exited = new Promise((resolve) => child.once('exit', resolve));
  return {
    async until(pattern: RegExp) {
      const timer = setTimeout(() => child.kill('SIGKILL'), 9000);
      try {
        while (true) {
          const { done, value } = await lines.next();
          if (done) throw new Error('进程退出，未收到 ' + pattern);
          const match = value.match(pattern);
          if (match) return match;
        }
      } finally {
        clearTimeout(timer);
      }
    },
    send(text: string) {
      child.stdin.write(text + '\n');
    },
    stop() {
      child.kill('SIGTERM');
    },
    exited,
  };
}

test('两个 CLI 进程按连接码建立会话，双向聊天后退出', async () => {
  const host = start();
  let guest: ReturnType<typeof start> | undefined;
  try {
    const match = await host.until(/连接码 ([A-Z0-9]{5})/);
    guest = start(match[1]!.toLowerCase());
    await Promise.all([host.until(/已连接/), guest.until(/已连接/)]);
    guest.send('你好 👋');
    await host.until(/对方 +你好 👋/);
    host.send('收到');
    await guest.until(/对方 +收到/);
    guest.stop();
    expect(await guest.exited).toBe(0);
    await host.until(/连接已关闭/);
    expect(await host.exited).toBe(0);
  } finally {
    host.stop();
    guest?.stop();
  }
}, 18000);

test('无匹配连接码时结束查找并报告超时', async () => {
  await expect(findByCode('AB001', new AbortController().signal, 150)).rejects.toThrow('未找到');
});

test('两个同码公告触发重码提示', async () => {
  const code = generateCode();
  const stop = [1, 2].map(() =>
    advertise(code, crypto.randomUUID(), 45001, (error) => {
      throw error;
    }),
  );
  try {
    await expect(findByCode(code, new AbortController().signal, 4000)).rejects.toThrow('多个设备');
  } finally {
    for (const withdraw of stop) withdraw();
  }
});

test('错误连接码无法占用会话，正确连接后第三方无法加入', async () => {
  const code = generateCode();
  const instance = crypto.randomUUID();
  const connected = Promise.withResolvers<string>();
  const server = listen(code, instance, {
    connected: connected.resolve,
    receive: () => {},
    closed: () => {},
  });
  const clients: ReturnType<typeof join>[] = [];
  function connect(input: string) {
    const result = Promise.withResolvers<string>();
    clients.push(
      join(
        input,
        { host: '127.0.0.1', port: server.port, instance },
        { connected: result.resolve, closed: result.reject, receive: () => {} },
      ),
    );
    return result.promise;
  }
  try {
    await expect(connect('00000')).rejects.toBeDefined();
    await connect(code);
    await connected.promise;
    await expect(connect(code)).rejects.toBeDefined();
  } finally {
    for (const client of clients) client.close();
    server.close();
  }
});
