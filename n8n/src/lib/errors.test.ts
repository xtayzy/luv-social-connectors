import { describe, expect, it } from 'vitest';
import { describeApiError } from './errors';

describe('describeApiError', () => {
  it('explains a rejected key (401)', () => {
    expect(describeApiError(401, { code: 'UNAUTHORIZED', message: 'Authentication required' })).toMatch(/API key/i);
  });
  it('names the plan feature on 402 PLAN_FEATURE_REQUIRED', () => {
    expect(describeApiError(402, { code: 'PLAN_FEATURE_REQUIRED', data: { feature: 'webhooks' } })).toMatch(/webhooks/);
  });
  it('explains a missing permission on 403', () => {
    expect(describeApiError(403, { code: 'FORBIDDEN_SCOPE', message: 'scope missing' })).toMatch(/permission/i);
  });
  it('tells the user the receiver must be public https on 400 VALIDATION_FAILED for a subscription', () => {
    expect(describeApiError(400, { code: 'VALIDATION_FAILED', message: 'bad url' }, { subscription: true })).toMatch(/https/);
  });
  it('falls back to the server message and never prints an empty text', () => {
    expect(describeApiError(422, { code: 'X', message: 'Nope' })).toContain('Nope');
    expect(describeApiError(500, undefined)).toMatch(/500/);
  });
});
