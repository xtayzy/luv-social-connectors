import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { LuvSocial } from '../nodes/LuvSocial/LuvSocial.node';
import { EVENT_TYPES, LuvSocialTrigger } from '../nodes/LuvSocialTrigger/LuvSocialTrigger.node';

type Call = { method: string; url: string; headers: Record<string, string>; body?: unknown };
type Reply = { statusCode: number; body: unknown };

function fakeHttp(replies: Reply[]) {
  const calls: Call[] = [];
  const fn = vi.fn(async (_cred: string, opts: Call) => {
    calls.push(opts);
    return replies.shift() ?? { statusCode: 200, body: {} };
  });
  return { calls, fn };
}

const creds = { apiKey: 'luv_sk_x', workspaceId: 'ws-1', baseUrl: 'https://luv.example/' };
const node = { name: 'luv-social', type: 'luvSocial' };

function execCtx(params: Record<string, unknown>, executionId: string, http: ReturnType<typeof fakeHttp>) {
  return {
    getInputData: () => [{ json: {} }],
    getExecutionId: () => executionId,
    getNodeParameter: (name: string, _i: number, dflt?: unknown) => (name in params ? params[name] : dflt),
    getCredentials: async () => creds,
    getNode: () => node,
    continueOnFail: () => false,
    helpers: { httpRequestWithAuthentication: http.fn },
  };
}

const createParams = {
  resource: 'post', operation: 'create', mode: 'draft', text: 'Hi', channelIds: ['c1'], additional: {},
};
const postOk = { statusCode: 200, body: { post: { id: 'p1' }, targets: [], warnings: [], draftUrl: 'https://x' } };

describe('LuvSocial: post.create', () => {
  it('a retry of the same step in the same execution sends the same Idempotency-Key (one post)', async () => {
    const http = fakeHttp([postOk, postOk]);
    const run = (execId: string) =>
      new LuvSocial().execute.call(execCtx(createParams, execId, http) as never);
    await run('exec-7');
    await run('exec-7'); // n8n "retry on fail" re-runs the node in the same execution
    await run('exec-8'); // a new execution is a new post
    const keys = http.calls.map((c) => c.headers['Idempotency-Key']);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(http.calls[0]).toMatchObject({
      method: 'POST',
      url: 'https://luv.example/api/v1/workspaces/ws-1/posts',
      body: { mode: 'draft', items: [{ text: 'Hi' }], targets: [{ channelId: 'c1' }] },
    });
  });

  it('turns 402 PLAN_FEATURE_REQUIRED into a readable error naming the feature', async () => {
    const http = fakeHttp([{ statusCode: 402, body: { code: 'PLAN_FEATURE_REQUIRED', data: { feature: 'apiAccess' } } }]);
    await expect(new LuvSocial().execute.call(execCtx(createParams, 'e', http) as never)).rejects.toThrow(/apiAccess/);
  });

  it('turns a revoked key (401) into a readable error, not a silent empty result', async () => {
    const http = fakeHttp([{ statusCode: 401, body: { code: 'UNAUTHORIZED', message: 'Authentication required' } }]);
    await expect(new LuvSocial().execute.call(execCtx(createParams, 'e', http) as never)).rejects.toThrow(/API key/);
  });

  it('returns the post status as the API reports it (a channel needing reauth is not "published")', async () => {
    const http = fakeHttp([{ statusCode: 200, body: { post: { id: 'p1', status: 'attention' }, targets: [] } }]);
    const [out] = await new LuvSocial().execute.call(
      execCtx({ resource: 'post', operation: 'get', postId: 'p1' }, 'e', http) as never,
    );
    expect(out?.[0]?.json).toMatchObject({ post: { status: 'attention' } });
  });
});

function hookCtx(http: ReturnType<typeof fakeHttp>, store: Record<string, unknown>) {
  return {
    getWorkflowStaticData: () => store,
    getNodeWebhookUrl: () => 'https://n8n.example/webhook/luv-social',
    getNodeParameter: () => ['post.published'],
    getWorkflow: () => ({ id: 'wf-1' }),
    getNode: () => ({ name: 'luv-social Trigger' }),
    getCredentials: async () => creds,
    helpers: { httpRequestWithAuthentication: http.fn },
  };
}

describe('LuvSocialTrigger subscription lifecycle', () => {
  const methods = new LuvSocialTrigger().webhookMethods.default;

  it('subscribes with the n8n webhook URL and keeps id and secret', async () => {
    const http = fakeHttp([{ statusCode: 200, body: { id: 's1', secret: 'sec', eventTypes: ['post.published'], createdAt: 'x' } }]);
    const store: Record<string, unknown> = {};
    expect(await methods.create.call(hookCtx(http, store) as never)).toBe(true);
    expect(http.calls[0]).toMatchObject({
      method: 'POST',
      url: 'https://luv.example/api/v1/workspaces/ws-1/webhook-subscriptions',
      body: { url: 'https://n8n.example/webhook/luv-social', eventTypes: ['post.published'] },
    });
    expect(store).toMatchObject({ subscriptionId: 's1', secret: 'sec' });
  });

  it('on 409 secret_already_issued closes the orphan subscription and subscribes again', async () => {
    const http = fakeHttp([
      { statusCode: 409, body: { code: 'CONFLICT', data: { reason: 'secret_already_issued', id: 'old' } } },
      { statusCode: 200, body: { id: 'old' } },
      { statusCode: 200, body: { id: 's2', secret: 'sec2' } },
    ]);
    const store: Record<string, unknown> = { nonce: 'n1' };
    expect(await methods.create.call(hookCtx(http, store) as never)).toBe(true);
    expect(http.calls.map((c) => c.method)).toEqual(['POST', 'DELETE', 'POST']);
    expect(http.calls[1]?.url).toMatch(/webhook-subscriptions\/old$/);
    expect(http.calls[2]?.headers['Idempotency-Key']).not.toBe(http.calls[0]?.headers['Idempotency-Key']);
    expect(store.subscriptionId).toBe('s2');
  });

  it('says what to do when the webhook address is refused (not public https)', async () => {
    const http = fakeHttp([{ statusCode: 400, body: { code: 'VALIDATION_FAILED', message: 'private range' } }]);
    await expect(methods.create.call(hookCtx(http, {}) as never)).rejects.toThrow(/public https/);
  });

  it('unsubscribes on deactivation and tolerates an already-missing subscription (404)', async () => {
    const http = fakeHttp([{ statusCode: 404, body: { code: 'NOT_FOUND' } }]);
    const store: Record<string, unknown> = { subscriptionId: 's1', secret: 'x' };
    expect(await methods.delete.call(hookCtx(http, store) as never)).toBe(true);
    expect(http.calls[0]?.method).toBe('DELETE');
    expect(store.subscriptionId).toBeUndefined();
  });

  it('checkExists forgets a subscription the server no longer has (revoked key, 410 receiver)', async () => {
    const http = fakeHttp([{ statusCode: 404, body: {} }]);
    const store: Record<string, unknown> = { subscriptionId: 's1', secret: 'x' };
    expect(await methods.checkExists.call(hookCtx(http, store) as never)).toBe(false);
    expect(store.subscriptionId).toBeUndefined();
  });
});

describe('LuvSocialTrigger webhook()', () => {
  const secret = 'sek';
  const event = { id: 'evt-1', type: 'post.published', version: 'v1', data: { post_id: 'p1' } };
  const raw = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const goodHeader = `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;

  function whCtx(store: Record<string, unknown>, headers: Record<string, string>, body = raw) {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    return {
      res,
      ctx: {
        getWorkflowStaticData: () => store,
        getRequestObject: () => ({ headers, rawBody: Buffer.from(body) }),
        getResponseObject: () => res,
        helpers: { returnJsonArray: (j: unknown) => [{ json: j }] },
      },
    };
  }

  it('starts the workflow with the event when the signature is valid (any header prefix)', async () => {
    const { ctx } = whCtx({ secret }, { 'x-placeholder-signature': goodHeader });
    const out = await new LuvSocialTrigger().webhook.call(ctx as never);
    expect(out.workflowData?.[0]?.[0]?.json).toEqual(event);
  });

  it('answers 401 and starts nothing for a bad signature or a missing header', async () => {
    const bad = whCtx({ secret }, { 'x-placeholder-signature': `t=${t},v1=${'0'.repeat(64)}` });
    const out = await new LuvSocialTrigger().webhook.call(bad.ctx as never);
    expect(out.workflowData).toBeUndefined();
    expect(bad.res.status).toHaveBeenCalledWith(401);
    const none = whCtx({ secret }, {});
    await new LuvSocialTrigger().webhook.call(none.ctx as never);
    expect(none.res.status).toHaveBeenCalledWith(401);
  });

  it('runs the workflow once for an event delivered twice (at-least-once)', async () => {
    const store: Record<string, unknown> = { secret };
    const first = await new LuvSocialTrigger().webhook.call(whCtx(store, { 'luv-signature': goodHeader }).ctx as never);
    const second = await new LuvSocialTrigger().webhook.call(whCtx(store, { 'luv-signature': goodHeader }).ctx as never);
    expect(first.workflowData).toBeDefined();
    expect(second.workflowData).toBeUndefined();
  });
});

describe('contract', () => {
  const contract = JSON.parse(readFileSync(resolve(__dirname, '../../shared/api-contract.json'), 'utf8'));
  it('EVENT_TYPES equals the event types the API accepts', () => {
    const accepted =
      contract.paths['/workspaces/{workspaceId}/webhook-subscriptions'].post.requestBody.content['application/json']
        .schema.properties.eventTypes.items.enum;
    expect([...EVENT_TYPES]).toEqual(accepted);
  });
  it('every path the connector calls exists in the contract with that method', () => {
    const p = contract.paths;
    expect(p['/workspaces/{workspaceId}/channels'].get).toBeDefined();
    expect(p['/workspaces/{workspaceId}/posts'].post).toBeDefined();
    expect(p['/workspaces/{workspaceId}/posts/{postId}'].get).toBeDefined();
    expect(p['/workspaces/{workspaceId}/media/imports'].post).toBeDefined();
    expect(p['/workspaces/{workspaceId}/webhook-subscriptions'].post).toBeDefined();
    expect(p['/workspaces/{workspaceId}/webhook-subscriptions/{subscriptionId}'].get).toBeDefined();
    expect(p['/workspaces/{workspaceId}/webhook-subscriptions/{subscriptionId}'].delete).toBeDefined();
  });
});
