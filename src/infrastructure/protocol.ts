import { validText } from '../domain/message';

export type Packet =
  | { type: 'handshake'; code: string; instance: string }
  | { type: 'handshake_ack'; instance: string }
  | { type: 'ping' | 'pong' | 'busy' }
  | { type: 'chat_message'; text: string };

const maxPayload = 8192;
const decoder = new TextDecoder('utf-8', { fatal: true });

export function encode(packet: Packet): Buffer {
  const payload = Buffer.from(JSON.stringify({ version: 1, ...packet }));
  if (payload.length > maxPayload) throw new Error('消息过长');
  const header = Buffer.alloc(4);
  header.writeUInt32BE(payload.length);
  return Buffer.concat([header, payload]);
}

function decode(payload: Buffer): Packet {
  const value: unknown = JSON.parse(decoder.decode(payload));
  if (
    !value ||
    typeof value !== 'object' ||
    !('version' in value) ||
    value.version !== 1 ||
    !('type' in value)
  ) {
    throw new Error('无效的协议版本或消息');
  }
  const { type } = value;
  switch (type) {
    case 'handshake':
    case 'handshake_ack': {
      if (!('instance' in value) || typeof value.instance !== 'string') break;
      const instance = value.instance;
      if (type === 'handshake_ack') return { type, instance };
      if ('code' in value && typeof value.code === 'string')
        return { type, instance, code: value.code };
      break;
    }
    case 'busy':
    case 'ping':
    case 'pong':
      return { type };
    case 'chat_message':
      if ('text' in value && typeof value.text === 'string' && validText(value.text))
        return { type, text: value.text };
  }
  throw new Error('消息格式错误');
}

export class FrameReader {
  private pending = Buffer.alloc(0);

  *read(chunk: Buffer): Generator<Packet> {
    const data = this.pending.length ? Buffer.concat([this.pending, chunk]) : chunk;
    let offset = 0;
    while (data.length - offset >= 4) {
      const size = data.readUInt32BE(offset);
      if (size === 0 || size > maxPayload) throw new Error('无效的帧长度');
      if (data.length - offset < 4 + size) break;
      yield decode(data.subarray(offset + 4, offset + 4 + size));
      offset += 4 + size;
    }
    this.pending = Buffer.from(data.subarray(offset));
  }
}

export class FrameWriter {
  private pending = Buffer.alloc(0);

  send(socket: Pick<Bun.Socket, 'write'>, packet: Packet) {
    const frame = encode(packet);
    if (this.pending.length + frame.length > 65536) throw new Error('发送队列已满');
    const blocked = this.pending.length > 0;
    this.pending = Buffer.concat([this.pending, frame]);
    if (!blocked) this.drain(socket);
  }

  drain(socket: Pick<Bun.Socket, 'write'>) {
    if (!this.pending.length) return;
    const sent = socket.write(this.pending);
    if (sent < 0) throw new Error('连接已关闭');
    this.pending = this.pending.subarray(sent);
  }
}
