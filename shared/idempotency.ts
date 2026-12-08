import { createHash } from 'node:crypto';

/**
 * The `Idempotency-Key` a connector sends with a mutation (luv-social ADR-0023 §9).
 *
 * It is derived from what the automation platform calls one run of a step, not from a random UUID:
 * when the platform retries the same step after a timeout it sends the very same key, so the server
 * answers with the first result and no second post is made. Different items of one run, different
 * runs and different operations get different keys.
 *
 * Shape: `nc1-` + 64 hex characters (68 in all; the API accepts 8..128). `derived:` is reserved by
 * the server and is never used. Pure and dependency-free (`node:crypto` only).
 */
export function deriveIdempotencyKey(executionId: string, itemIndex: number, operation: string): string {
  if (executionId.length === 0) throw new Error('executionId must not be empty');
  if (!Number.isInteger(itemIndex) || itemIndex < 0) {
    throw new Error('itemIndex must be a non-negative integer');
  }
  if (operation.length === 0) throw new Error('operation must not be empty');

  // Length-prefixed fields: no separator character can make two different inputs hash alike.
  const material = [executionId, String(itemIndex), operation].map((p) => `${p.length}:${p}`).join('|');
  return `nc1-${createHash('sha256').update(material, 'utf8').digest('hex')}`;
}
