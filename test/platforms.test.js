// Tests for how each platform's raw data becomes a chat message.
// No network: the inputs are copies of what each platform sends.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as twitch from '../src/platforms/twitch.js';
import * as kick from '../src/platforms/kick.js';
import * as youtube from '../src/platforms/youtube.js';
import * as tiktok from '../src/platforms/tiktok.js';

describe('Twitch', () => {
  const line =
    '@badge-info=subscriber/12;badges=moderator/1,subscriber/12;color=#00FFFF;display-name=ItsTruck\\sJB;' +
    'emotes=25:6-10;id=abc-123;tmi-sent-ts=1700000000000;user-id=796945468 ' +
    ':itstruckjb!itstruckjb@itstruckjb.tmi.twitch.tv PRIVMSG #xqc :hello Kappa !';

  it('parses an IRC line with tags, prefix and trailing text', () => {
    const parsed = twitch.parseIrcLine(line);
    assert.equal(parsed.command, 'PRIVMSG');
    assert.equal(parsed.prefix, 'itstruckjb!itstruckjb@itstruckjb.tmi.twitch.tv');
    assert.deepEqual(parsed.params, ['#xqc', 'hello Kappa !']);
    assert.equal(parsed.tags['display-name'], 'ItsTruck JB', 'unescapes \\s to a space');
  });

  it('parses a PING without tags', () => {
    assert.deepEqual(twitch.parseIrcLine('PING :tmi.twitch.tv'), {
      tags: {},
      prefix: null,
      command: 'PING',
      params: ['tmi.twitch.tv'],
    });
  });

  it('turns a PRIVMSG into a chat message with emotes and roles', () => {
    const message = twitch.toChatMessage(twitch.parseIrcLine(line));
    assert.equal(message.id, 'abc-123');
    assert.equal(message.ts, 1700000000000);
    assert.deepEqual(message.user, {
      id: '796945468',
      name: 'ItsTruck JB',
      color: '#00FFFF',
      avatar: null,
      roles: ['moderator', 'member'],
    });
    assert.deepEqual(message.parts, [
      { type: 'text', text: 'hello ' },
      { type: 'emote', name: 'Kappa', url: 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0' },
      { type: 'text', text: ' !' },
    ]);
  });

  it('counts emote positions in characters, so emoji before an emote work', () => {
    assert.deepEqual(twitch.splitEmotes('😀 Kappa', '25:2-6'), [
      { type: 'text', text: '😀 ' },
      { type: 'emote', name: 'Kappa', url: 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0' },
    ]);
  });

  it('recognizes /me messages', () => {
    const message = twitch.toChatMessage(twitch.parseIrcLine(':a!a@a PRIVMSG #c :\u0001ACTION waves\u0001'));
    assert.equal(message.action, true);
    assert.deepEqual(message.parts, [{ type: 'text', text: 'waves' }]);
  });
});

describe('Kick', () => {
  it('turns a chat event into a chat message with emotes and roles', () => {
    const message = kick.toChatMessage({
      id: 'e7ff356c',
      content: 'gg [emote:1579033:emojiAstonished] wow',
      created_at: '2026-12-06T01:20:02Z',
      sender: {
        id: 5467,
        username: 'CoolSurferBoi',
        identity: { color: '#53FC18', badges: [{ type: 'moderator' }, { type: 'subscriber' }, { type: 'founder' }] },
      },
    });

    assert.equal(message.id, 'e7ff356c');
    assert.equal(message.ts, Date.parse('2026-12-06T01:20:02Z'));
    assert.deepEqual(message.user, {
      id: '5467',
      name: 'CoolSurferBoi',
      color: '#53FC18',
      avatar: null,
      roles: ['moderator', 'member'],
    });
    assert.deepEqual(message.parts, [
      { type: 'text', text: 'gg ' },
      { type: 'emote', name: 'emojiAstonished', url: 'https://files.kick.com/emotes/1579033/fullsize' },
      { type: 'text', text: ' wow' },
    ]);
  });

  it('handles a message that is only text', () => {
    assert.deepEqual(kick.splitEmotes('hello'), [{ type: 'text', text: 'hello' }]);
  });
});

describe('YouTube', () => {
  it('turns a chat item into a chat message, with member emoji as images and Super Chats highlighted', () => {
    const message = youtube.toChatMessage({
      id: 'LCC.abc',
      author: { name: '@Sara', channelId: 'UC1', thumbnail: { url: 'https://yt3/avatar.jpg', alt: '' } },
      message: [
        { text: 'hi ' },
        { url: 'https://yt3/custom.png', alt: ':cat:', emojiText: ':cat:', isCustomEmoji: true },
        { url: 'https://yt3/smile.svg', alt: 'smile', emojiText: '😀', isCustomEmoji: false },
      ],
      superchat: { amount: '$5.00', color: '#1DE9B6' },
      isMembership: true,
      isVerified: false,
      isOwner: false,
      isModerator: true,
      timestamp: new Date(1700000000000),
    });

    assert.equal(message.ts, 1700000000000);
    assert.deepEqual(message.user.roles, ['moderator', 'member']);
    assert.equal(message.user.avatar, 'https://yt3/avatar.jpg');
    assert.deepEqual(message.highlight, { label: '$5.00', color: '#1DE9B6' });
    assert.deepEqual(message.parts, [
      { type: 'text', text: 'hi ' },
      { type: 'emote', name: ':cat:', url: 'https://yt3/custom.png' },
      { type: 'text', text: '😀' },
    ]);
  });
});

describe('TikTok', () => {
  const user = { nickname: 'Groveofmetal', uniqueId: 'grove', userId: '42' };
  const rose = { name: 'Rose', type: 1, diamondCount: 1, image: { urlList: ['https://tiktok/rose.png'] } };

  it('turns a comment into a chat message', () => {
    const message = tiktok.toChatMessage({ common: { msgId: '7715' }, user, comment: 'hello' });
    assert.equal(message.id, '7715');
    assert.equal(message.user.name, 'Groveofmetal');
    assert.deepEqual(message.parts, [{ type: 'text', text: 'hello' }]);
  });

  it('shows a gift streak once, when it ends, with the final count', () => {
    const tap = (count, repeatEnd) => tiktok.toGiftMessage({ common: { msgId: String(count) }, user, gift: rose, repeatCount: count, repeatEnd });
    assert.equal(tap(1, 0), null);
    assert.equal(tap(2, 0), null);

    const final = tap(3, 1);
    assert.deepEqual(final.gift, { name: 'Rose', count: 3, coins: 3, image: 'https://tiktok/rose.png' });
  });

  it('shows a gift that cannot be streaked right away', () => {
    const galaxy = { name: 'Galaxy', type: 2, diamondCount: 1000, image: { urlList: [] } };
    const message = tiktok.toGiftMessage({ common: { msgId: '9' }, user, gift: galaxy, repeatCount: 1, repeatEnd: 0 });
    assert.deepEqual(message.gift, { name: 'Galaxy', count: 1, coins: 1000, image: null });
  });

  it('understands the older gift format too', () => {
    const message = tiktok.toGiftMessage({
      msgId: '10',
      user,
      giftDetails: { giftName: 'Heart', giftType: 2, diamondCount: 10 },
      repeatCount: 2,
      repeatEnd: true,
    });
    assert.deepEqual(message.gift, { name: 'Heart', count: 2, coins: 20, image: null });
  });
});
