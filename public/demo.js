// Demo mode (?demo): example messages from every platform, so the look can be
// tried without being live. Nothing here talks to the server.

const USERS = [
  { platform: 'twitch', name: 'NightOwl', color: '#ff7f50', roles: ['moderator'] },
  { platform: 'twitch', name: 'pixelpanda', color: '#1e90ff', roles: ['member'] },
  { platform: 'youtube', name: 'Sara Lind', color: null, roles: ['member'] },
  { platform: 'youtube', name: 'GamerDad77', color: null, roles: [] },
  { platform: 'kick', name: 'kickfan_99', color: '#53fc18', roles: ['vip'] },
  { platform: 'kick', name: 'retro_rick', color: '#ffd166', roles: [] },
  { platform: 'tiktok', name: 'luna.dances', color: null, roles: [] },
  { platform: 'tiktok', name: 'mikko_fi', color: null, roles: ['moderator'] },
];

const LINES = [
  'hello from the other side!',
  'gg that was clean',
  'what game is next?',
  'LOL',
  'first time here, love the stream',
  'can you play the song again?',
  'hype hype hype',
  'greetings from Stockholm',
];

const GIFTS = [
  { name: 'Rose', coins: 1 },
  { name: 'TikTok', coins: 1 },
  { name: 'Finger Heart', coins: 5 },
  { name: 'Galaxy', coins: 1000 },
];

const KAPPA = { type: 'emote', name: 'Kappa', url: 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0' };

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const chance = (probability) => Math.random() < probability;

/**
 * @param {(event: object) => void} handleEvent  The page's event handler.
 * @param {string[]} platforms
 */
export function startDemo(handleEvent, platforms) {
  for (const platform of platforms) {
    handleEvent({ type: 'status', platform, state: 'connected', detail: 'demo' });
  }

  let nextId = 0;
  setInterval(() => {
    const { platform, name, color, roles } = pick(USERS);
    const parts = [{ type: 'text', text: pick(LINES) }];
    if (platform === 'twitch' && chance(0.3)) parts.push({ type: 'text', text: ' ' }, KAPPA);

    handleEvent({
      type: 'chat',
      platform,
      id: `demo-${nextId++}`,
      user: { id: name, name, color, avatar: null, roles },
      parts,
      highlight: platform === 'youtube' && chance(0.1) ? { label: '$5.00', color: '#1de9b6' } : null,
      gift: platform === 'tiktok' && chance(0.4) ? randomGift() : null,
      ts: Date.now(),
    });
  }, 900);
}

function randomGift() {
  const { name, coins } = pick(GIFTS);
  const count = 1 + Math.floor(Math.random() * 10);
  return { name, count, coins: coins * count, image: null };
}
