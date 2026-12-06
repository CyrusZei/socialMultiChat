import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createChatHub } from '../src/chat-hub.js';

const message = (id, overrides = {}) => ({
  type: 'chat',
  platform: 'twitch',
  id,
  user: { id: 'u1', name: 'viewer', color: null, avatar: null, roles: [] },
  parts: [{ type: 'text', text: `message ${id}` }],
  ts: 0,
  ...overrides,
});

function hubWithLog(options) {
  const hub = createChatHub(options);
  const received = [];
  hub.subscribe((event) => received.push(event));
  return { hub, received };
}

describe('createChatHub', () => {
  it('passes messages on and keeps them in history', () => {
    const { hub, received } = hubWithLog();
    hub.publish(message('1'));
    assert.equal(received.length, 1);
    assert.deepEqual(hub.snapshot().history.map((m) => m.id), ['1']);
  });

  it('drops a message it has already seen', () => {
    const { hub, received } = hubWithLog();
    hub.publish(message('1'));
    hub.publish(message('1'));
    assert.equal(received.length, 1);
  });

  it('treats the same id on two platforms as two messages', () => {
    const { hub, received } = hubWithLog();
    hub.publish(message('1'));
    hub.publish(message('1', { platform: 'kick' }));
    assert.equal(received.length, 2);
  });

  it('applies the text transform to text but not to emotes', () => {
    const { hub, received } = hubWithLog({ transformText: (text) => text.toUpperCase() });
    hub.publish(
      message('1', {
        parts: [
          { type: 'text', text: 'hello ' },
          { type: 'emote', name: 'Kappa', url: 'x' },
        ],
      }),
    );
    assert.deepEqual(received[0].parts, [
      { type: 'text', text: 'HELLO ' },
      { type: 'emote', name: 'Kappa', url: 'x' },
    ]);
  });

  it('keeps only the newest messages', () => {
    const { hub } = hubWithLog({ historySize: 2 });
    ['1', '2', '3'].forEach((id) => hub.publish(message(id)));
    assert.deepEqual(hub.snapshot().history.map((m) => m.id), ['2', '3']);
  });

  it('removes deleted messages, timed-out users and cleared chats from history', () => {
    const { hub } = hubWithLog();
    hub.publish(message('1'));
    hub.publish(message('2', { user: { id: 'u2', name: 'troll', color: null, avatar: null, roles: [] } }));
    hub.publish(message('3', { platform: 'kick' }));
    hub.publish(message('4'));

    hub.publish({ type: 'delete', platform: 'twitch', id: '1' });
    assert.deepEqual(hub.snapshot().history.map((m) => m.id), ['2', '3', '4']);

    hub.publish({ type: 'delete-user', platform: 'twitch', userId: 'u2' });
    assert.deepEqual(hub.snapshot().history.map((m) => m.id), ['3', '4']);

    hub.publish({ type: 'clear', platform: 'twitch' });
    assert.deepEqual(hub.snapshot().history.map((m) => m.id), ['3']);
  });

  it('only reports a status when it changes', () => {
    const { hub, received } = hubWithLog();
    assert.equal(hub.setStatus('twitch', 'connected', '#swebliss'), true);
    assert.equal(hub.setStatus('twitch', 'connected', '#swebliss'), false);
    assert.equal(received.length, 1);
    assert.deepEqual(hub.snapshot().statuses, { twitch: { state: 'connected', detail: '#swebliss' } });
  });

  it('stops sending to a listener after it unsubscribes', () => {
    const hub = createChatHub();
    const received = [];
    const unsubscribe = hub.subscribe((event) => received.push(event));
    unsubscribe();
    hub.publish(message('1'));
    assert.equal(received.length, 0);
  });
});
