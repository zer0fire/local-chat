#!/usr/bin/env bun
import { Command, InvalidArgumentError } from 'commander';
import { createSession } from './application/session';
import { parseCode } from './domain/code';
import { advertise, findByCode } from './infrastructure/discovery';
import { join, listen } from './infrastructure/tcp';
import { runTerminal } from './cli/terminal';

const program = new Command().name('local-chat').description('局域网点对点聊天');
program
  .command('start', { isDefault: true })
  .description('生成连接码，或输入对方的连接码加入聊天')
  .argument('[id]', '五位字母数字连接码', (value: string) => {
    try {
      return parseCode(value);
    } catch (error) {
      throw new InvalidArgumentError((error as Error).message);
    }
  })
  .action(async (id?: string) => {
    const session = createSession({ advertise, findByCode, join, listen }, id);
    await runTerminal(session);
  });
await program.parseAsync();
