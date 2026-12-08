import { describe, expect, it } from 'vitest';
import { buildCreatePostBody, wallClock } from './post';

const base = { text: 'Hello', channelIds: ['c1', 'c2'] };

describe('buildCreatePostBody', () => {
  it('builds a draft without a schedule', () => {
    expect(buildCreatePostBody({ ...base, mode: 'draft' })).toEqual({
      mode: 'draft',
      items: [{ text: 'Hello' }],
      targets: [{ channelId: 'c1' }, { channelId: 'c2' }],
    });
  });
  it('schedules at a wall-clock time in a zone', () => {
    const body = buildCreatePostBody({ ...base, mode: 'scheduled', when: 'time', wall: '2026-12-10T14:00:00', zone: 'Europe/Berlin' });
    expect(body.schedule).toEqual({ wall: '2026-12-10T14:00', zone: 'Europe/Berlin' });
  });
  it('supports the queue slots', () => {
    expect(buildCreatePostBody({ ...base, mode: 'scheduled', when: 'next_slot' }).schedule).toBe('next_slot');
    expect(buildCreatePostBody({ ...base, mode: 'scheduled', when: 'next_free_slot' }).schedule).toBe('next_free_slot');
    expect(buildCreatePostBody({ ...base, mode: 'scheduled', when: 'queue_front' }).schedule).toBe('queue_front');
  });
  it('attaches media ids and a title', () => {
    const body = buildCreatePostBody({ ...base, mode: 'draft', title: 'T', mediaIds: ['m1', 'm2'] });
    expect(body.title).toBe('T');
    expect(body.items[0]).toEqual({ text: 'Hello', media: [{ mediaId: 'm1' }, { mediaId: 'm2' }] });
  });
  it('rejects an empty text or no channel, and a scheduled post without a time', () => {
    expect(() => buildCreatePostBody({ ...base, text: '  ', mode: 'draft' })).toThrow(/text/i);
    expect(() => buildCreatePostBody({ text: 'x', channelIds: [], mode: 'draft' })).toThrow(/channel/i);
    expect(() => buildCreatePostBody({ ...base, mode: 'scheduled', when: 'time' })).toThrow(/date/i);
  });
});

describe('wallClock', () => {
  it('keeps the local wall time and drops seconds and offset', () => {
    expect(wallClock('2026-12-10T14:00:00.000Z')).toBe('2026-12-10T14:00');
    expect(wallClock('2026-12-10T14:05:30+05:00')).toBe('2026-12-10T14:05');
  });
  it('rejects something that is not a date-time', () => {
    expect(() => wallClock('tomorrow')).toThrow(/date/i);
  });
});
