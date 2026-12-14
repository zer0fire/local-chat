import type { Connection, Endpoint, Events } from '../application/session';
import { encode, FrameReader, FrameWriter, type Packet } from './protocol';

interface Peer {
  reader: FrameReader;
  writer: FrameWriter;
  deadline: ReturnType<typeof setTimeout>;
}

type Socket = Bun.Socket<Peer>;

function createTransport(code: string, instance: string, events: Events, outgoing: boolean) {
  const sockets = new Set<Socket>();
  let active: Socket | undefined;
  let stopped = false;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let lastReceived = 0;

  function fail(error: Error) {
    if (!stopped) events.closed(error);
  }

  function drop(socket: Socket, error?: Error, closed = false) {
    if (!sockets.delete(socket)) return;
    clearTimeout(socket.data.deadline);
    if (!closed) {
      if (error || active !== socket) socket.terminate();
      else {
        socket.end();
        socket.unref();
      }
    }
    if (stopped) return;
    if (active === socket) events.closed(error);
    else if (outgoing) fail(error ?? new Error('对方未接受握手，请重新获取连接码。'));
  }

  function send(socket: Socket, packet: Packet) {
    try {
      socket.data.writer.send(socket, packet);
    } catch {
      drop(socket, new Error('发送失败，连接已关闭。'));
    }
  }

  function handshake(socket: Socket, packet: Packet) {
    if (active || packet.type === 'busy') {
      drop(socket, new Error('对方已有连接。'));
      return;
    }
    if (outgoing) {
      if (packet.type !== 'handshake_ack' || packet.instance !== instance) {
        drop(socket, new Error('连接确认无效。'));
        return;
      }
    } else {
      if (packet.type !== 'handshake' || packet.code !== code || packet.instance !== instance) {
        drop(socket);
        return;
      }
      send(socket, { type: 'handshake_ack', instance });
      if (!sockets.has(socket)) return;
    }
    clearTimeout(socket.data.deadline);
    active = socket;
    lastReceived = Date.now();
    heartbeat = setInterval(() => {
      if (Date.now() - lastReceived >= 30000) drop(socket, new Error('连接超时。'));
      else send(socket, { type: 'ping' });
    }, 10000);
    events.connected(socket.remoteAddress);
  }

  const handler: Bun.SocketHandler<Peer> = {
    open(socket) {
      clearTimeout(deadline);
      if (stopped) {
        socket.terminate();
        return;
      }
      if (active || sockets.size >= 8) {
        socket.end(encode({ type: 'busy' }));
        return;
      }
      sockets.add(socket);
      socket.data = {
        reader: new FrameReader(),
        writer: new FrameWriter(),
        deadline: setTimeout(() => drop(socket, new Error('握手超时。')), 5000),
      };
      if (outgoing) send(socket, { type: 'handshake', code, instance });
    },
    data(socket, chunk) {
      if (!sockets.has(socket)) return;
      try {
        for (const packet of socket.data.reader.read(chunk)) {
          if (active !== socket) handshake(socket, packet);
          else {
            lastReceived = Date.now();
            if (packet.type === 'chat_message') events.receive(packet.text);
            else if (packet.type === 'ping') send(socket, { type: 'pong' });
            else if (packet.type !== 'pong') throw new Error('会话消息无效');
          }
          if (!sockets.has(socket)) return;
        }
      } catch {
        drop(socket, new Error('收到无效数据，连接已关闭。'));
      }
    },
    drain(socket) {
      if (!sockets.has(socket)) return;
      try {
        socket.data.writer.drain(socket);
      } catch {
        drop(socket, new Error('写入失败。'));
      }
    },
    error: drop,
    end: drop,
    close(socket, error) {
      drop(socket, error, true);
    },
  };

  const connection: Connection = {
    send(text) {
      if (!active || stopped) throw new Error('连接已关闭。');
      active.data.writer.send(active, { type: 'chat_message', text });
    },
    close() {
      stopped = true;
      clearInterval(heartbeat);
      clearTimeout(deadline);
      for (const socket of sockets) drop(socket);
    },
  };
  if (outgoing) deadline = setTimeout(() => fail(new Error('连接超时。')), 5000);
  return { handler, connection, fail };
}

export function listen(code: string, instance: string, events: Events) {
  const { handler, connection } = createTransport(code, instance, events, false);
  const server = Bun.listen<Peer>({ hostname: '0.0.0.0', port: 0, socket: handler });
  return {
    ...connection,
    port: server.port,
    close() {
      connection.close();
      server.stop();
    },
  };
}

export function join(code: string, endpoint: Endpoint, events: Events) {
  const { handler, connection, fail } = createTransport(code, endpoint.instance, events, true);
  Bun.connect<Peer>({ hostname: endpoint.host, port: endpoint.port, socket: handler }).catch(() =>
    fail(new Error('连接失败，请确认对方在线且允许局域网连接。')),
  );
  return connection;
}
