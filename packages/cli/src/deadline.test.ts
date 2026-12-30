import { describe, expect, it } from 'vitest';
import { withDeadline } from './deadline.js';

const late = (): Error => new Error('late');

describe('withDeadline', () => {
  it('passes results and failures through', async () => {
    await expect(withDeadline(Promise.resolve(7), 1000, late)).resolves.toBe(7);
    await expect(withDeadline(Promise.reject(new Error('own')), 1000, late)).rejects.toThrow('own');
  });
  it('gives up on work that never settles', async () => {
    await expect(withDeadline(new Promise(() => undefined), 10, late)).rejects.toThrow('late');
  });
});
