# n8n-nodes-luv-social

n8n community node for [luv-social](https://app.luv-social.com): schedule and publish social media posts.

## Nodes

- **luv-social** — Channel: get many. Media: import from URL. Post: create (draft or scheduled, at a time or in a queue slot), get status. Usable as an AI Agent tool.
- **luv-social Trigger** — starts a workflow on `post.published`, `post.failed`, `target.needs_review`, `channel.needs_reauth` and the other v1 events. It subscribes when the workflow is activated and unsubscribes when it is deactivated. n8n must be reachable at a public **https** URL (`WEBHOOK_URL`).

## Credentials

1. In luv-social open **Agents and API → Create key**.
2. Choose **Prepare drafts** (a human publishes) or **Publish on schedule**. For the trigger also tick **Subscribe to webhooks**.
3. In n8n create a *Luv Social API* credential: the key, the workspace UUID, and the server URL (default `https://app.luv-social.com`).

## Duplicates

Every write sends an `Idempotency-Key` derived from the n8n execution and item index. If n8n retries a step after a timeout, the same key is sent and luv-social answers with the first result: one post, not two. Running the workflow again is a new execution and makes a new post.

## Development

```sh
pnpm install
pnpm -F n8n-nodes-luv-social test
pnpm -F n8n-nodes-luv-social build
npx @n8n/scan-community-package ./n8n
```
