// Reads all settings from environment variables (loaded from .env by `npm start`)
// and turns them into one plain object. A platform whose setting is empty is
// `null`, which means "turned off".

/**
 * @typedef {object} Config
 * @property {number} port
 * @property {string} host
 * @property {boolean} logChat
 * @property {string} wordFile
 * @property {{ channel: string } | null} twitch
 * @property {{ handle?: string, channelId?: string, videoId?: string } | null} youtube
 * @property {{ chatroomId: string, channel?: string, pusherKey?: string } | null} kick
 * @property {{ username: string, signApiKey?: string, minGiftCoins: number } | null} tiktok
 */

/**
 * @param {NodeJS.ProcessEnv} env
 * @returns {Config}
 */
export function loadConfig(env = process.env) {
  const value = (key) => env[key]?.trim() || undefined;

  const twitchChannel = channelName(env.TWITCH_CHANNEL);
  const youtube = {
    handle: channelName(env.YOUTUBE_HANDLE) || undefined,
    channelId: value('YOUTUBE_CHANNEL_ID'),
    videoId: value('YOUTUBE_VIDEO_ID'),
  };
  const kickChatroomId = value('KICK_CHATROOM_ID');
  const tiktokUsername = channelName(env.TIKTOK_USERNAME);

  return {
    port: Number(env.PORT) || 3000,
    host: value('HOST') ?? '127.0.0.1',
    logChat: env.LOG_CHAT === '1',
    wordFile: value('REPLACEMENTS_FILE') ?? 'replacements.txt',

    twitch: twitchChannel ? { channel: twitchChannel.toLowerCase() } : null,

    youtube: youtube.handle || youtube.channelId || youtube.videoId ? youtube : null,

    kick: kickChatroomId
      ? {
          chatroomId: kickChatroomId,
          channel: channelName(env.KICK_CHANNEL) || undefined,
          pusherKey: value('KICK_PUSHER_KEY'),
        }
      : null,

    tiktok: tiktokUsername
      ? {
          username: tiktokUsername,
          signApiKey: value('TIKTOK_SIGN_API_KEY'),
          minGiftCoins: Math.max(0, Number(env.TIKTOK_MIN_GIFT_COINS) || 0),
        }
      : null,
  };
}

/**
 * Accepts a plain name, "@name" or a profile URL and returns just the name:
 * "https://twitch.tv/swebliss" and "tiktok.com/@swebliss/live" both give "swebliss".
 * @param {string | undefined} input
 */
export function channelName(input) {
  let name = String(input ?? '').trim();
  if (!name) return '';

  const looksLikeUrl = /^https?:\/\//i.test(name) || /^(www\.)?[\w-]+\.(tv|com)\//i.test(name);
  if (looksLikeUrl) {
    try {
      const url = new URL(/^https?:/i.test(name) ? name : `https://${name}`);
      const segments = url.pathname.split('/').filter(Boolean);
      name = segments.find((segment) => segment.startsWith('@')) ?? segments[0] ?? '';
    } catch {
      // Not a valid URL after all: use it as typed.
    }
  }

  try {
    name = decodeURIComponent(name);
  } catch {
    // Keep it as typed.
  }
  return name.replace(/^[@#]/, '').trim();
}
