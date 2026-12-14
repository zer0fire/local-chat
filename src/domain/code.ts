const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function parseCode(input: string): string {
  if (!/^[a-zA-Z0-9]{5}$/.test(input) || !/[a-zA-Z]/.test(input) || !/[0-9]/.test(input)) {
    throw new Error('连接码应为 5 位，包含英文字母和数字。');
  }
  return input.toUpperCase();
}

export function generateCode(): string {
  // 32 个字符，取每个随机字节的低 5 位，避免容易混淆的 I、O、0、1。
  const bytes = new Uint8Array(5);
  while (true) {
    crypto.getRandomValues(bytes);
    const code = Array.from(bytes, (byte) => alphabet[byte & 31]).join('');
    if (/[A-Z]/.test(code) && /[0-9]/.test(code)) return code;
  }
}
