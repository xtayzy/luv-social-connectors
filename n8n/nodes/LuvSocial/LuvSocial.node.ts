import {
  type IDataObject,
  type IExecuteFunctions,
  type ILoadOptionsFunctions,
  type INodeExecutionData,
  type INodePropertyOptions,
  type INodeType,
  type INodeTypeDescription,
  type JsonObject,
  NodeApiError,
  NodeConnectionTypes,
  NodeOperationError,
} from 'n8n-workflow';
import { luvCall } from '../../src/lib/client';
import { buildCreatePostBody } from '../../src/lib/post';
import { deriveIdempotencyKey } from '../../src/shared/idempotency';

export class LuvSocial implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'luv-social',
    name: 'luvSocial',
    icon: { light: 'file:luv-social.svg', dark: 'file:luv-social.dark.svg' },
    group: ['output'],
    version: 1,
    subtitle: '={{$parameter["resource"] + ": " + $parameter["operation"]}}',
    description: 'Schedule and publish social media posts with luv-social',
    defaults: { name: 'luv-social' },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    usableAsTool: true,
    credentials: [{ name: 'luvSocialApi', required: true }],
    properties: [
      {
        displayName: 'Resource',
        name: 'resource',
        type: 'options',
        noDataExpression: true,
        options: [
          { name: 'Channel', value: 'channel' },
          { name: 'Media', value: 'media' },
          { name: 'Post', value: 'post' },
        ],
        default: 'post',
      },
      // channel
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        displayOptions: { show: { resource: ['channel'] } },
        options: [{ name: 'Get Many', value: 'getAll', action: 'Get many channels' }],
        default: 'getAll',
      },
      // media
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        displayOptions: { show: { resource: ['media'] } },
        options: [
          {
            name: 'Import From URL',
            value: 'importFromUrl',
            action: 'Import media from a URL',
            description: 'Downloads a public image or video by its address into luv-social',
          },
        ],
        default: 'importFromUrl',
      },
      {
        displayName: 'URL',
        name: 'url',
        type: 'string',
        required: true,
        default: '',
        displayOptions: { show: { resource: ['media'], operation: ['importFromUrl'] } },
        description: 'Public http(s) address of an image or a video',
      },
      {
        displayName: 'Additional Fields',
        name: 'mediaAdditional',
        type: 'collection',
        placeholder: 'Add field',
        default: {},
        displayOptions: { show: { resource: ['media'], operation: ['importFromUrl'] } },
        options: [{ displayName: 'Alt Text', name: 'alt', type: 'string', default: '' }],
      },
      // post
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        displayOptions: { show: { resource: ['post'] } },
        options: [
          { name: 'Create', value: 'create', action: 'Create a draft or scheduled post' },
          { name: 'Get Status', value: 'get', action: 'Get a post and its status' },
        ],
        default: 'create',
      },
      {
        displayName: 'Mode',
        name: 'mode',
        type: 'options',
        displayOptions: { show: { resource: ['post'], operation: ['create'] } },
        options: [
          { name: 'Draft', value: 'draft', description: 'Saved for a human to review and publish' },
          { name: 'Schedule', value: 'scheduled', description: 'Published at the chosen time' },
        ],
        default: 'draft',
      },
      {
        displayName: 'Text',
        name: 'text',
        type: 'string',
        typeOptions: { rows: 4 },
        required: true,
        default: '',
        displayOptions: { show: { resource: ['post'], operation: ['create'] } },
      },
      {
        displayName: 'Channel Names or IDs',
        name: 'channelIds',
        description:
          'Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
        type: 'multiOptions',
        typeOptions: { loadOptionsMethod: 'getChannels' },
        required: true,
        default: [],
        displayOptions: { show: { resource: ['post'], operation: ['create'] } },
      },
      {
        displayName: 'When',
        name: 'when',
        required: true,
        type: 'options',
        displayOptions: { show: { resource: ['post'], operation: ['create'], mode: ['scheduled'] } },
        options: [
          { name: 'At a Specific Time', value: 'time' },
          { name: 'Next Queue Slot', value: 'next_slot' },
          { name: 'Next Free Queue Slot', value: 'next_free_slot' },
          { name: 'Front of the Queue', value: 'queue_front' },
        ],
        default: 'time',
      },
      {
        displayName: 'Date and Time',
        name: 'wall',
        required: true,
        type: 'dateTime',
        default: '',
        displayOptions: { show: { resource: ['post'], operation: ['create'], mode: ['scheduled'], when: ['time'] } },
        description: 'Read as the clock time in the time zone below, whatever offset the picker adds',
      },
      {
        displayName: 'Time Zone',
        name: 'zone',
        required: true,
        type: 'string',
        default: 'UTC',
        placeholder: 'Europe/Berlin',
        displayOptions: { show: { resource: ['post'], operation: ['create'], mode: ['scheduled'], when: ['time'] } },
        description: 'IANA time zone name',
      },
      {
        displayName: 'Additional Fields',
        name: 'additional',
        type: 'collection',
        placeholder: 'Add field',
        default: {},
        displayOptions: { show: { resource: ['post'], operation: ['create'] } },
        options: [
          { displayName: 'Media IDs', name: 'mediaIds', type: 'string', default: '', description: 'Comma-separated IDs from "Media → Import From URL"' },
          { displayName: 'Title', name: 'title', type: 'string', default: '' },
        ],
      },
      {
        displayName: 'Post ID',
        name: 'postId',
        type: 'string',
        required: true,
        default: '',
        displayOptions: { show: { resource: ['post'], operation: ['get'] } },
      },
    ],
  };

  methods = {
    loadOptions: {
      async getChannels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
        const res = await luvCall(this, { method: 'GET', path: '/channels' });
        const channels = (res.body as { channels?: Array<{ id: string; displayName: string; providerId: string }> }).channels ?? [];
        return channels.map((c) => ({ name: `${c.displayName} (${c.providerId})`, value: c.id }));
      },
    },
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const executionId = this.getExecutionId();
    const out: INodeExecutionData[] = [];

    for (let i = 0; i < items.length; i++) {
      try {
        const resource = this.getNodeParameter('resource', i) as string;
        const operation = this.getNodeParameter('operation', i) as string;
        // The key depends on the platform's id of this run and the item, never on a random value:
        // when n8n retries the step after a timeout, the same key makes the server answer with the
        // first result instead of making a second post.
        const key = (op: string) => deriveIdempotencyKey(executionId, i, op);

        if (resource === 'channel' && operation === 'getAll') {
          const res = await luvCall(this, { method: 'GET', path: '/channels' });
          const channels = (res.body as { channels?: IDataObject[] }).channels ?? [];
          for (const channel of channels) out.push({ json: channel, pairedItem: { item: i } });
        } else if (resource === 'media' && operation === 'importFromUrl') {
          const body: IDataObject = { url: this.getNodeParameter('url', i) as string };
          const { alt } = this.getNodeParameter('mediaAdditional', i, {}) as { alt?: string };
          if (alt) body.alt = alt;
          const res = await luvCall(this, { method: 'POST', path: '/media/imports', body, idempotencyKey: key('media.import') });
          out.push({ json: res.body as IDataObject, pairedItem: { item: i } });
        } else if (resource === 'post' && operation === 'create') {
          const additional = this.getNodeParameter('additional', i, {}) as { mediaIds?: string; title?: string };
          const mode = this.getNodeParameter('mode', i) as 'draft' | 'scheduled';
          let body;
          try {
            body = buildCreatePostBody({
              mode,
              text: this.getNodeParameter('text', i) as string,
              channelIds: this.getNodeParameter('channelIds', i) as string[],
              ...(additional.title ? { title: additional.title } : {}),
              ...(additional.mediaIds
                ? { mediaIds: additional.mediaIds.split(',').map((s) => s.trim()).filter(Boolean) }
                : {}),
              ...(mode === 'scheduled'
                ? {
                    when: this.getNodeParameter('when', i) as 'time' | 'next_slot' | 'next_free_slot' | 'queue_front',
                    wall: this.getNodeParameter('wall', i, '') as string,
                    zone: this.getNodeParameter('zone', i, 'UTC') as string,
                  }
                : {}),
            });
          } catch (error) {
            throw new NodeOperationError(this.getNode(), (error as Error).message, { itemIndex: i });
          }
          const res = await luvCall(this, { method: 'POST', path: '/posts', body, idempotencyKey: key('post.create') });
          out.push({ json: res.body as IDataObject, pairedItem: { item: i } });
        } else if (resource === 'post' && operation === 'get') {
          const postId = encodeURIComponent(this.getNodeParameter('postId', i) as string);
          const res = await luvCall(this, { method: 'GET', path: `/posts/${postId}` });
          out.push({ json: res.body as IDataObject, pairedItem: { item: i } });
        } else {
          throw new NodeOperationError(this.getNode(), `Unsupported operation ${resource}.${operation}`, { itemIndex: i });
        }
      } catch (error) {
        if (this.continueOnFail()) {
          out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
          continue;
        }
        const failure =
          error instanceof NodeApiError || error instanceof NodeOperationError
            ? error
            : new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
        throw failure;
      }
    }
    return [out];
  }
}
