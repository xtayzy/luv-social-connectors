import { describe, expect, it } from 'vitest';
import { deriveIdempotencyKey } from './idempotency.ts';

describe('deriveIdempotencyKey', () => {
  it('is the same for the same execution, item and operation (a platform retry must not make a second post)', () => {
    expect(deriveIdempotencyKey('exec-42', 0, 'post.schedule')).toBe(
      deriveIdempotencyKey('exec-42', 0, 'post.schedule'),
    );
  });

  it('differs for another item index, execution or operation', () => {
    const base = deriveIdempotencyKey('exec-42', 0, 'post.schedule');
    expect(deriveIdempotencyKey('exec-42', 1, 'post.schedule')).not.toBe(base);
    expect(deriveIdempotencyKey('exec-43', 0, 'post.schedule')).not.toBe(base);
    expect(deriveIdempotencyKey('exec-42', 0, 'post.createDraft')).not.toBe(base);
  });

  it('fits the API limits: 8..128 characters, no reserved "derived:" prefix, header-safe characters', () => {
    const key = deriveIdempotencyKey('exec-42', 7, 'post.schedule');
    expect(key).toMatch(/^nc1-[0-9a-f]{64}$/);
    expect(key.length).toBeGreaterThanOrEqual(8);
    expect(key.length).toBeLessThanOrEqual(128);
    expect(key.startsWith('derived:')).toBe(false);
  });

  it('cannot be confused across fields (the separator is not a collision)', () => {
    expect(deriveIdempotencyKey('a|1', 2, 'op')).not.toBe(deriveIdempotencyKey('a', 12, 'op'));
    expect(deriveIdempotencyKey('a', 1, '2|op')).not.toBe(deriveIdempotencyKey('a', 12, 'op'));
  });

  it('rejects an empty execution id, a negative or fractional index and an empty operation', () => {
    expect(() => deriveIdempotencyKey('', 0, 'op')).toThrow(/executionId/);
    expect(() => deriveIdempotencyKey('e', -1, 'op')).toThrow(/itemIndex/);
    expect(() => deriveIdempotencyKey('e', 1.5, 'op')).toThrow(/itemIndex/);
    expect(() => deriveIdempotencyKey('e', 0, '')).toThrow(/operation/);
  });
});
