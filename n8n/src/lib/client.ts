import {
  type IExecuteFunctions,
  type IHookFunctions,
  type ILoadOptionsFunctions,
  type IHttpRequestMethods,
  type IWebhookFunctions,
  type JsonObject,
  NodeApiError,
} from 'n8n-workflow';
import { type ApiErrorBody, describeApiError } from './errors';

export type LuvContext = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions | IWebhookFunctions;

export type LuvRequest = {
  method: IHttpRequestMethods;
  /** Path under `/workspaces/{workspaceId}`, e.g. `/channels`. */
  path: string;
  body?: object;
  qs?: Record<string, string | number | boolean>;
  idempotencyKey?: string;
  /** What the call is for; only used to word a 400. */
  subscription?: boolean;
};

export type LuvResponse = { status: number; body: unknown };

/** One call; the status is returned, never thrown (the caller decides what a 404 or 409 means). */
export async function luvRequest(ctx: LuvContext, req: LuvRequest): Promise<LuvResponse> {
  const creds = await ctx.getCredentials('luvSocialApi');
  const baseUrl = String(creds.baseUrl ?? '').replace(/\/+$/, '');
  const workspaceId = String(creds.workspaceId ?? '').trim();
  const headers: Record<string, string> = {};
  if (req.idempotencyKey) headers['Idempotency-Key'] = req.idempotencyKey;

  const response = (await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'luvSocialApi', {
    method: req.method,
    url: `${baseUrl}/api/v1/workspaces/${workspaceId}${req.path}`,
    headers,
    ...(req.body !== undefined ? { body: req.body } : {}),
    ...(req.qs ? { qs: req.qs } : {}),
    json: true,
    returnFullResponse: true,
    ignoreHttpStatusErrors: true,
  })) as { statusCode: number; body: unknown };
  return { status: response.statusCode, body: response.body };
}

/** Like `luvRequest`, but any status outside 2xx (and `accept`) becomes a readable node error. */
export async function luvCall(
  ctx: LuvContext,
  req: LuvRequest,
  accept: readonly number[] = [],
): Promise<LuvResponse> {
  const res = await luvRequest(ctx, req);
  if ((res.status >= 200 && res.status < 300) || accept.includes(res.status)) return res;
  const body = (typeof res.body === 'object' && res.body !== null ? res.body : undefined) as ApiErrorBody;
  const message = describeApiError(res.status, body, req.subscription ? { subscription: true } : {});
  throw new NodeApiError(ctx.getNode(), (body ?? {}) as JsonObject, { message, httpCode: String(res.status) });
}
