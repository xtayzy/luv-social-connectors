export type CreatePostParams = {
  mode: 'draft' | 'scheduled';
  text: string;
  channelIds: string[];
  title?: string;
  mediaIds?: string[];
  when?: 'time' | 'next_slot' | 'next_free_slot' | 'queue_front';
  /** Value of an n8n date-time field; read as a WALL clock time in `zone`. */
  wall?: string;
  zone?: string;
};

export type CreatePostBody = {
  mode: 'draft' | 'scheduled';
  title?: string;
  items: Array<{ text: string; media?: Array<{ mediaId: string }> }>;
  targets: Array<{ channelId: string }>;
  schedule?: { wall: string; zone: string } | 'next_slot' | 'next_free_slot' | 'queue_front';
};

/** `2026-12-10T14:05:30+05:00` → `2026-12-10T14:05` (local date and time, no seconds, no offset). */
export function wallClock(value: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(value.trim());
  if (!match) throw new Error(`"${value}" is not a date and time (expected YYYY-MM-DDTHH:mm)`);
  return `${match[1]}T${match[2]}`;
}

export function buildCreatePostBody(p: CreatePostParams): CreatePostBody {
  if (p.text.trim().length === 0) throw new Error('The post text must not be empty');
  if (p.channelIds.length === 0) throw new Error('Choose at least one channel');

  const item: CreatePostBody['items'][number] = { text: p.text };
  if (p.mediaIds && p.mediaIds.length > 0) item.media = p.mediaIds.map((mediaId) => ({ mediaId }));

  const body: CreatePostBody = {
    mode: p.mode,
    items: [item],
    targets: p.channelIds.map((channelId) => ({ channelId })),
  };
  if (p.title && p.title.length > 0) body.title = p.title;

  if (p.mode === 'scheduled') {
    const when = p.when ?? 'time';
    if (when === 'time') {
      if (!p.wall) throw new Error('Set the date and time for a scheduled post');
      body.schedule = { wall: wallClock(p.wall), zone: p.zone && p.zone.length > 0 ? p.zone : 'UTC' };
    } else {
      body.schedule = when;
    }
  }
  return body;
}
