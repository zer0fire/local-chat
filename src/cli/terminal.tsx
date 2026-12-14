import { Box, Text, render, useInput } from 'ink';
import { useState, useSyncExternalStore } from 'react';
import { createInterface } from 'node:readline';
import type { Session, Status } from '../application/session';

function describe(state: Status) {
  switch (state.phase) {
    case 'waiting':
      return '连接码 ' + state.code + '  ·  请在另一台设备运行 local-chat start ' + state.code;
    case 'searching':
      return '正在查找 ' + state.code + ' …';
    case 'connecting':
      return '正在连接 ' + state.code + ' …';
    case 'connected':
      return '已连接 ' + state.address + '  ·  输入消息后按回车发送';
    case 'closed':
      return state.error ?? '连接已关闭';
  }
}

function Chat({ session }: { session: Session }) {
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [draft, setDraft] = useState('');
  useInput((input, key) => {
    if (key.ctrl && input === 'c') {
      session.stop();
      return;
    }
    if (state.phase !== 'connected') return;
    if (key.return) {
      if (draft.trim()) session.send(draft);
      setDraft('');
    } else if (key.backspace || key.delete) {
      setDraft((value) => Array.from(value).slice(0, -1).join(''));
    } else if (!key.ctrl && !key.meta && input) {
      setDraft((value) => (value + input.replace(/\p{Cc}/gu, ' ')).slice(0, 1024));
    }
  });
  return (
    <Box flexDirection="column">
      <Text bold color="cyan">
        local-chat <Text dimColor>Ctrl+C 退出</Text>
      </Text>
      <Text color={state.error ? 'red' : state.phase === 'connected' ? 'green' : 'yellow'}>
        {describe(state)}
      </Text>
      {state.messages.map((line, index) => (
        <Text key={index}>{line}</Text>
      ))}
      {state.phase === 'connected' && <Text>› {draft}▏</Text>}
    </Box>
  );
}

export async function runTerminal(session: Session) {
  const interactive = process.stdin.isTTY && process.stdout.isTTY;
  const ui = interactive
    ? render(<Chat session={session} />, { exitOnCtrlC: false, interactive: true })
    : undefined;
  const input = interactive ? undefined : createInterface({ input: process.stdin });
  input?.on('line', (line) => {
    if (line.trim()) session.send(line);
  });
  const stop = () => session.stop();
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  let previous = session.getSnapshot();
  if (!ui) console.log(describe(previous));
  try {
    await new Promise<void>((resolve) => {
      const unsubscribe = session.subscribe(() => {
        const state = session.getSnapshot();
        if (!ui) {
          if (previous.phase !== state.phase) console.log(describe(state));
          if (previous.messages !== state.messages) console.log(state.messages.at(-1));
        }
        previous = state;
        if (state.phase === 'closed') {
          unsubscribe();
          resolve();
        }
      });
      void session.start();
    });
    if (previous.error) process.exitCode = 1;
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    input?.close();
    session.stop();
    if (ui) {
      ui.unmount();
      await ui.waitUntilExit();
    }
  }
}
