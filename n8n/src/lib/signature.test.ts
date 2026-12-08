import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { findHeader, verifyWebhookSignature } from './signature';

const secret = 'c2VjcmV0LXNlY3JldC1zZWNyZXQtc2VjcmV0LTEyMzQ';
const body = '{"id":"0192","type":"post.published"}';
const sign = (t: number, b = body, s = secret) => createHmac('sha256', s).update(`${t}.${b}`).digest('hex');

describe('findHeader', () => {
  it('finds a header by suffix whatever the (still undecided) prefix is', () => {
    expect(findHeader({ 'x-placeholder-signature': 'a' }, '-signature')).toBe('a');
    expect(findHeader({ 'luv-signature': 'b' }, '-signature')).toBe('b');
    expect(findHeader({ 'X-Foo-Webhook-Id': 'c' }, '-webhook-id')).toBe('c');
    expect(findHeader({ other: 'd' }, '-signature')).toBeUndefined();
  });
});

describe('verifyWebhookSignature', () => {
  const now = 1_800_000_000;
  it('accepts a fresh, correctly signed body', () => {
    expect(verifyWebhookSignature({ secret, rawBody: body, header: `t=${now},v1=${sign(now)}`, nowSeconds: now })).toEqual({ ok: true });
  });
  it('accepts when only the second v1 (previous secret rotation) matches', () => {
    const header = `t=${now},v1=${'0'.repeat(64)},v1=${sign(now)}`;
    expect(verifyWebhookSignature({ secret, rawBody: body, header, nowSeconds: now }).ok).toBe(true);
  });
  it('rejects a tampered body, a wrong secret, a stale timestamp and a malformed header', () => {
    const header = `t=${now},v1=${sign(now)}`;
    expect(verifyWebhookSignature({ secret, rawBody: body + ' ', header, nowSeconds: now })).toEqual({ ok: false, reason: 'mismatch' });
    expect(verifyWebhookSignature({ secret: 'other', rawBody: body, header, nowSeconds: now })).toEqual({ ok: false, reason: 'mismatch' });
    expect(verifyWebhookSignature({ secret, rawBody: body, header: `t=${now - 301},v1=${sign(now - 301)}`, nowSeconds: now })).toEqual({ ok: false, reason: 'stale' });
    expect(verifyWebhookSignature({ secret, rawBody: body, header: 'garbage', nowSeconds: now })).toEqual({ ok: false, reason: 'malformed' });
    expect(verifyWebhookSignature({ secret, rawBody: body, header: `t=${now},v1=zz`, nowSeconds: now })).toEqual({ ok: false, reason: 'mismatch' });
  });
});
