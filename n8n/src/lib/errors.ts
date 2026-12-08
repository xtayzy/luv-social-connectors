export type ApiErrorBody = { code?: string; message?: string; data?: Record<string, unknown> } | undefined;

/** A human sentence for an error answer of the luv-social API (never an empty string). */
export function describeApiError(
  status: number,
  body: ApiErrorBody,
  opts: { subscription?: boolean } = {},
): string {
  const server = body?.message ? ` Server said: ${body.message}` : '';
  if (status === 401) {
    return `luv-social rejected the API key. It may be revoked or expired, or its creator is no longer an admin of the workspace.${server}`;
  }
  if (status === 402 && body?.code === 'PLAN_FEATURE_REQUIRED') {
    const feature = typeof body.data?.feature === 'string' ? body.data.feature : 'this feature';
    return `The workspace plan does not include ${feature}. Upgrade the plan in luv-social.`;
  }
  if (status === 403) {
    return `The API key has no permission for this action. Create a key with the needed access in "Agents and API".${server}`;
  }
  if (status === 400 && opts.subscription) {
    return `luv-social refused the webhook address. n8n must be reachable at a public https URL (set WEBHOOK_URL).${server}`;
  }
  if (status === 429) return `luv-social rate limit reached. Retry later.${server}`;
  return `luv-social answered ${status}${body?.code ? ` ${body.code}` : ''}.${server}`;
}
