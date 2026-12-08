import { randomUUID } from 'node:crypto';
import {
  type IDataObject,
  type IHookFunctions,
  type INodeType,
  type INodeTypeDescription,
  type IWebhookFunctions,
  type IWebhookResponseData,
  NodeConnectionTypes,
} from 'n8n-workflow';
import { luvCall, luvRequest } from '../../src/lib/client';
import { findHeader, verifyWebhookSignature } from '../../src/lib/signature';
import { deriveIdempotencyKey } from '../../src/shared/idempotency';

/** The event types of the v1 catalog (`GET …/webhook-event-types`); a test pins them to the contract. */
export const EVENT_TYPES = [
  'post.scheduled',
  'post.published',
  'post.partially_published',
  'post.failed',
  'post.cancelled',
  'target.published',
  'target.failed',
  'target.needs_review',
  'channel.connected',
  'channel.needs_reauth',
  'channel.expiring',
] as const;

const SEEN_LIMIT = 200;

type Stored = { subscriptionId?: string; secret?: string; nonce?: string; seen?: string[] };

export class LuvSocialTrigger implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'luv-social Trigger',
    name: 'luvSocialTrigger',
    icon: { light: 'file:luv-social.svg', dark: 'file:luv-social.dark.svg' },
    group: ['trigger'],
    version: 1,
    subtitle: '={{$parameter["events"].join(", ")}}',
    description: 'Starts a workflow when something happens to a post or a channel in luv-social',
    defaults: { name: 'luv-social Trigger' },
    inputs: [],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: 'luvSocialApi', required: true }],
    webhooks: [{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'luv-social' }],
    properties: [
      {
        displayName: 'Events',
        name: 'events',
        type: 'multiOptions',
        required: true,
        default: ['post.published'],
        options: EVENT_TYPES.map((value) => ({ name: value, value })),
        description: 'The API key needs the "Subscribe to webhooks" permission. n8n must be reachable at a public https URL.',
      },
    ],
  };

  webhookMethods = {
    default: {
      async checkExists(this: IHookFunctions): Promise<boolean> {
        const data = this.getWorkflowStaticData('node') as Stored;
        if (!data.subscriptionId) return false;
        const res = await luvRequest(this, { method: 'GET', path: `/webhook-subscriptions/${data.subscriptionId}` });
        if (res.status === 200) return true;
        if (res.status === 404) {
          delete data.subscriptionId;
          delete data.secret;
          return false;
        }
        await luvCall(this, { method: 'GET', path: `/webhook-subscriptions/${data.subscriptionId}` });
        return false;
      },

      async create(this: IHookFunctions): Promise<boolean> {
        const data = this.getWorkflowStaticData('node') as Stored;
        const url = this.getNodeWebhookUrl('default') as string;
        const eventTypes = this.getNodeParameter('events') as string[];
        const workflowId = String(this.getWorkflow().id ?? 'workflow');

        // One nonce per activation: a retry of THIS activation repeats the key, a later activation
        // (after a delete) does not collide with the deleted subscription's key.
        for (let attempt = 0; attempt < 2; attempt++) {
          data.nonce ??= randomUUID();
          const res = await luvCall(
            this,
            {
              method: 'POST',
              path: '/webhook-subscriptions',
              body: { url, eventTypes },
              idempotencyKey: deriveIdempotencyKey(`${workflowId}:${this.getNode().name}:${data.nonce}`, 0, 'webhook.subscribe'),
              subscription: true,
            },
            [409],
          );
          if (res.status === 200) {
            const created = res.body as { id: string; secret: string };
            data.subscriptionId = created.id;
            data.secret = created.secret;
            delete data.nonce;
            data.seen = [];
            return true;
          }
          // 409 secret_already_issued: the subscription exists but its secret was lost with an
          // earlier, interrupted activation. Close it and subscribe again with a new nonce.
          const conflict = res.body as { data?: { reason?: string; id?: string } };
          if (conflict.data?.reason === 'secret_already_issued' && conflict.data.id) {
            await luvRequest(this, { method: 'DELETE', path: `/webhook-subscriptions/${conflict.data.id}` });
            delete data.nonce;
            continue;
          }
          await luvCall(this, { method: 'POST', path: '/webhook-subscriptions', body: { url, eventTypes }, subscription: true });
        }
        return false;
      },

      async delete(this: IHookFunctions): Promise<boolean> {
        const data = this.getWorkflowStaticData('node') as Stored;
        if (data.subscriptionId) {
          await luvCall(this, { method: 'DELETE', path: `/webhook-subscriptions/${data.subscriptionId}` }, [404]);
        }
        delete data.subscriptionId;
        delete data.secret;
        delete data.nonce;
        delete data.seen;
        return true;
      },
    },
  };

  async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
    const data = this.getWorkflowStaticData('node') as Stored;
    const req = this.getRequestObject();
    const res = this.getResponseObject();
    const reject = (status: number, message: string): IWebhookResponseData => {
      res.status(status).json({ error: message });
      return { noWebhookResponse: true };
    };

    const rawBody = (req as unknown as { rawBody?: Buffer }).rawBody?.toString('utf8');
    const signature = findHeader(req.headers as Record<string, string | string[] | undefined>, '-signature');
    if (!data.secret || rawBody === undefined || !signature) return reject(401, 'missing signature');

    const check = verifyWebhookSignature({
      secret: data.secret,
      rawBody,
      header: signature,
      nowSeconds: Math.floor(Date.now() / 1000),
    });
    if (!check.ok) return reject(401, `signature ${check.reason}`);

    const event = JSON.parse(rawBody) as IDataObject;
    // At-least-once delivery: the same event id may arrive again; run the workflow once.
    const id = typeof event.id === 'string' ? event.id : (findHeader(req.headers as Record<string, string | string[] | undefined>, '-webhook-id') ?? '');
    const seen = (data.seen ??= []);
    if (id && seen.includes(id)) return { webhookResponse: 'duplicate' };
    if (id) {
      seen.push(id);
      if (seen.length > SEEN_LIMIT) seen.splice(0, seen.length - SEEN_LIMIT);
    }
    return { workflowData: [this.helpers.returnJsonArray(event)] };
  }
}
