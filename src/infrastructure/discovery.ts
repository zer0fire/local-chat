import Bonjour from 'bonjour-service';
import { isIPv4 } from 'node:net';
import type { Endpoint } from '../application/session';

const type = 'local-chat';

function tag(instance: string, code: string) {
  return new Bun.CryptoHasher('sha256').update(instance + ':' + code).digest('hex');
}

export function advertise(
  code: string,
  instance: string,
  port: number,
  fail: (error: Error) => void,
) {
  const bonjour = new Bonjour({}, fail);
  try {
    bonjour.publish({
      name: instance,
      type,
      port,
      probe: false,
      disableIPv6: true,
      txt: { v: '1', tag: tag(instance, code) },
    });
  } catch (error) {
    bonjour.destroy();
    throw error;
  }
  return () => bonjour.unpublishAll(() => bonjour.destroy());
}

export function findByCode(
  code: string,
  signal: AbortSignal,
  timeoutMs = 15000,
): Promise<Endpoint> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const bonjour = new Bonjour({}, fail);
    const browser = bonjour.find({ type });
    const retry = setInterval(() => browser.update(), 1500);
    const deadline = setTimeout(
      () => fail(new Error('未找到匹配设备，请检查连接码、局域网和组播设置。')),
      timeoutMs,
    );
    let settle: ReturnType<typeof setTimeout> | undefined;
    function cleanup() {
      clearTimeout(deadline);
      clearTimeout(settle);
      clearInterval(retry);
      signal.removeEventListener('abort', cancel);
      browser.stop();
      bonjour.destroy();
    }
    function fail(error: Error) {
      cleanup();
      reject(error);
    }
    function cancel() {
      fail(signal.reason);
    }
    function check() {
      const matches = browser.services.filter(
        (service) => service.txt?.v === '1' && service.txt.tag === tag(service.name, code),
      );
      if (matches.length > 1) {
        fail(new Error('发现多个设备使用相同连接码，请让对方重新启动以换码。'));
        return;
      }
      const match = matches[0];
      if (!match) return;
      const host = match.referer?.address;
      if (
        !host ||
        !isIPv4(host) ||
        !Number.isInteger(match.port) ||
        match.port < 1 ||
        match.port > 65535
      )
        return;
      // 短暂收集同时到达的公告，避免直接选中第一个同码实例。
      if (!settle)
        settle = setTimeout(() => {
          settle = undefined;
          if (!browser.services.includes(match)) {
            check();
            return;
          }
          cleanup();
          resolve({ host, port: match.port, instance: match.name });
        }, 650);
    }
    signal.addEventListener('abort', cancel, { once: true });
    browser.on('up', check);
    browser.on('txt-update', check);
    browser.on('srv-update', check);
  });
}
