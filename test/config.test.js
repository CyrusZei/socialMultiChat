import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { channelName, loadConfig } from '../src/config.js';

describe('channelName', () => {
  const cases = [
    ['swebliss', 'swebliss'],
    ['  swebliss  ', 'swebliss'],
    ['@swebliss', 'swebliss'],
    ['#swebliss', 'swebliss'],
    ['https://twitch.tv/swebliss', 'swebliss'],
    ['https://www.twitch.tv/swebliss/', 'swebliss'],
    ['https://www.tiktok.com/@swebliss/live', 'swebliss'],
    ['tiktok.com/@swebliss', 'swebliss'],
    ['https://www.youtube.com/@swebliss/streams', 'swebliss'],
    ['https://kick.com/swebliss', 'swebliss'],
    ['', ''],
    [undefined, ''],
  ];

  for (const [input, expected] of cases) {
    it(`${JSON.stringify(input)} → ${JSON.stringify(expected)}`, () => {
      assert.equal(channelName(input), expected);
    });
  }
});

describe('loadConfig', () => {
  it('turns off every platform when nothing is set', () => {
    const config = loadConfig({});
    assert.equal(config.port, 3000);
    assert.equal(config.host, '127.0.0.1');
    assert.equal(config.twitch, null);
    assert.equal(config.youtube, null);
    assert.equal(config.kick, null);
    assert.equal(config.tiktok, null);
  });

  it('reads every platform and cleans up names', () => {
    const config = loadConfig({
      PORT: '4000',
      TWITCH_CHANNEL: 'https://twitch.tv/SweBliss',
      YOUTUBE_HANDLE: '@swebliss',
      KICK_CHATROOM_ID: ' 59836 ',
      KICK_CHANNEL: 'swebliss',
      TIKTOK_USERNAME: '@swebliss',
      TIKTOK_MIN_GIFT_COINS: '100',
    });

    assert.equal(config.port, 4000);
    assert.deepEqual(config.twitch, { channel: 'swebliss' });
    assert.deepEqual(config.youtube, { handle: 'swebliss', channelId: undefined, videoId: undefined });
    assert.deepEqual(config.kick, { chatroomId: '59836', channel: 'swebliss', pusherKey: undefined });
    assert.deepEqual(config.tiktok, { username: 'swebliss', signApiKey: undefined, minGiftCoins: 100 });
  });

  it('ignores a Kick name without a chatroom id', () => {
    assert.equal(loadConfig({ KICK_CHANNEL: 'swebliss' }).kick, null);
  });

  it('treats a bad gift minimum as 0', () => {
    assert.equal(loadConfig({ TIKTOK_USERNAME: 'x', TIKTOK_MIN_GIFT_COINS: 'lots' }).tiktok.minGiftCoins, 0);
  });
});
