import { test, expect } from 'bun:test';
import { generateCode, parseCode } from '../../src/domain/code';
import { encode, FrameReader, FrameWriter } from '../../src/infrastructure/protocol';

test('连接码包含字母与数字，忽略大小写并拒绝非法格式', () => {
  const code = generateCode();
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
  expect(parseCode(code.toLowerCase())).toBe(code);
  expect(parseCode('a2b3c')).toBe('A2B3C');
  for (const invalid of ['12345', 'ABCDE', 'abc4', 'a2b3c4', 'abc-2'])
    expect(() => parseCode(invalid)).toThrow();
});

test('分帧处理每个拆分位置和连续帧，包括 UTF-8 多字节字符', () => {
  const messages = [{ type: 'chat_message', text: '收到 👋' }, { type: 'ping' }] as const;
  const bytes = Buffer.concat(messages.map(encode));
  for (let i = 0; i < bytes.length; i++) {
    const reader = new FrameReader();
    expect([...reader.read(bytes.subarray(0, i)), ...reader.read(bytes.subarray(i))]).toEqual([
      ...messages,
    ]);
  }
});

test('拒绝异常长度、非法 JSON 和终端控制字符', () => {
  for (const input of [
    Buffer.alloc(4),
    Buffer.alloc(4, 255),
    Buffer.from([0, 0, 0, 1, 123]),
    encode({ type: 'chat_message', text: '\x1b[31m' }),
  ]) {
    expect(() => [...new FrameReader().read(input)]).toThrow();
  }
});

test('部分写入后按原顺序续写两个帧', () => {
  const output: Buffer[] = [];
  const socket = {
    write(data: Buffer) {
      const part = data.subarray(0, 3);
      output.push(part);
      return part.length;
    },
  };
  const writer = new FrameWriter();
  writer.send(socket, { type: 'ping' });
  writer.send(socket, { type: 'pong' });
  for (let i = 0; i < 40; i++) writer.drain(socket);
  expect([...new FrameReader().read(Buffer.concat(output))]).toEqual([
    { type: 'ping' },
    { type: 'pong' },
  ]);
});
