import { createHmac, timingSafeEqual } from 'node:crypto';

/** Same freshness window as the server's delivery contract (ADR-0026 §4): 5 minutes. */
export const SIGNATURE_TOLERANCE_SECONDS = 300;

/**
 * The header prefix of luv-social webhooks is still a placeholder (decision 11), so a header is
 * found by its suffix, e.g. `-signature` or `-webhook-id`, case-insensitively.
 */
export function findHeader(
  headers: Record<string, string | string[] | undefined>,
  suffix: string,
): string | undefined {
  for (const [name, value] of Object.entries(headers)) {
    if (!name.toLowerCase().endsWith(suffix)) continue;
    return Array.isArray(value) ? value[0] : value;
  }
  return undefined;
}

export type SignatureCheck = { ok: true } | { ok: false; reason: 'malformed' | 'stale' | 'mismatch' };

/**
 * `t=<unix seconds>,v1=<hex HMAC-SHA256>[,v1=<previous secret>]` over `"<t>.<raw body>"`, key = the
 * secret text as shown once at subscription (UTF-8). Any `v1` may match (secret rotation overlap).
 */
export function verifyWebhookSignature(input: {
  secret: string;
  rawBody: string;
  header: string;
  nowSeconds: number;
}): SignatureCheck {
  let t: number | undefined;
  const candidates: string[] = [];
  for (const part of input.header.split(',')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === 't' && /^\d+$/.test(value)) t = Number(value);
    else if (key === 'v1') candidates.push(value);
  }
  if (t === undefined || candidates.length === 0) return { ok: false, reason: 'malformed' };
  if (Math.abs(input.nowSeconds - t) > SIGNATURE_TOLERANCE_SECONDS) return { ok: false, reason: 'stale' };

  const expected = createHmac('sha256', input.secret).update(`${t}.${input.rawBody}`).digest();
  for (const candidate of candidates) {
    if (!/^[0-9a-f]{64}$/i.test(candidate)) continue;
    if (timingSafeEqual(expected, Buffer.from(candidate, 'hex'))) return { ok: true };
  }
  return { ok: false, reason: 'mismatch' };
}
