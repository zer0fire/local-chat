import { generateCode } from '../domain/code';
import { validText } from '../domain/message';

export interface Endpoint {
  host: string;
  port: number;
  instance: string;
}

export interface Events {
  connected(address: string): void;
  receive(text: string): void;
  closed(error?: Error): void;
}

export interface Connection {
  send(text: string): void;
  close(): void;
}

export interface Network {
  advertise(code: string, instance: string, port: number, fail: (error: Error) => void): () => void;
  findByCode(code: string, signal: AbortSignal): Promise<Endpoint>;
  listen(code: string, instance: string, events: Events): Connection & { port: number };
  join(code: string, endpoint: Endpoint, events: Events): Connection;
}

export interface Status {
  phase: 'waiting' | 'searching' | 'connecting' | 'connected' | 'closed';
  code: string;
  address?: string;
  messages: readonly string[];
  error?: string;
}

export function createSession(network: Network, target?: string) {
  const code = target ?? generateCode();
  const controller = new AbortController();
  let state: Status = { phase: target ? 'searching' : 'waiting', code, messages: [] };
  const listeners = new Set<() => void>();
  let connection: Connection | undefined;
  let started = false;
  let withdraw: (() => void) | undefined;

  function update(changes: Partial<Status>) {
    state = { ...state, ...changes };
    for (const listener of listeners) listener();
  }

  function stop(error?: Error) {
    if (controller.signal.aborted) return;
    controller.abort();
    withdraw?.();
    connection?.close();
    update({ phase: 'closed', error: error?.message });
  }

  function append(sender: string, text: string) {
    const time = new Date().toTimeString().slice(0, 8);
    update({ messages: [...state.messages.slice(-19), time + '  ' + sender + '  ' + text] });
  }

  const events: Events = {
    connected(address) {
      withdraw?.();
      withdraw = undefined;
      update({ phase: 'connected', address });
    },
    receive(text) {
      append('对方', text);
    },
    closed: stop,
  };

  async function start() {
    if (started || controller.signal.aborted) return;
    started = true;
    try {
      if (target) {
        const endpoint = await network.findByCode(code, controller.signal);
        if (controller.signal.aborted) return;
        update({ phase: 'connecting' });
        connection = network.join(code, endpoint, events);
      } else {
        const instance = crypto.randomUUID();
        const server = network.listen(code, instance, events);
        connection = server;
        withdraw = network.advertise(code, instance, server.port, stop);
      }
    } catch (error) {
      stop(error instanceof Error ? error : new Error('启动连接失败'));
    }
  }

  return {
    start,
    stop,
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    send(text: string) {
      if (state.phase !== 'connected' || !connection || !validText(text)) return;
      try {
        connection.send(text);
        append('我', text);
      } catch (error) {
        stop(error instanceof Error ? error : new Error('发送失败'));
      }
    },
  };
}

export type Session = ReturnType<typeof createSession>;
