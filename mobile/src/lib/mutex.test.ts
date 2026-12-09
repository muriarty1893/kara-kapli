import { describe, expect, it } from 'vitest';
import { createMutex } from './mutex';

describe('createMutex', () => {
  it('runs tasks one at a time, in call order', async () => {
    const lock = createMutex();
    const log: string[] = [];
    let running = 0;
    const task = (name: string, ms: number) => async () => {
      running++;
      expect(running).toBe(1);
      log.push('start ' + name);
      await new Promise((r) => setTimeout(r, ms));
      log.push('end ' + name);
      running--;
    };
    await Promise.all([lock(task('a', 20)), lock(task('b', 1)), lock(task('c', 5))]);
    expect(log).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
  });

  it('a rejected task does not block the next', async () => {
    const lock = createMutex();
    const bad = lock(async () => {
      throw new Error('boom');
    });
    const good = lock(async () => 'ok');
    await expect(bad).rejects.toThrow('boom');
    await expect(good).resolves.toBe('ok');
  });

  it('returns each task value', async () => {
    const lock = createMutex();
    const [a, b] = await Promise.all([lock(async () => 1), lock(async () => 'two')]);
    expect(a).toBe(1);
    expect(b).toBe('two');
  });
});
