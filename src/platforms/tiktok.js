// TikTok LIVE chat and gifts through the "tiktok-live-connector" library.
// Unofficial: TikTok has no public live-chat API. The library uses the free
// Euler Stream signing service, which has rate limits; an optional key
// (TIKTOK_SIGN_API_KEY) raises them.

import {
  TikTokLiveConnection,
  WebcastEvent,
  ControlEvent,
  UserOfflineError,
  SignatureRateLimitError,
} from 'tiktok-live-connector';
import { backoff, createRetrier, formatDelay } from '../retry.js';

/** @typedef {import('../types.js').ChatMessage} ChatMessage */
/** @typedef {import('../types.js').ChatUser} ChatUser */

const OFFLINE_RETRY_MS = 60000;
const MIN_RETRY_MS = 15000;
const STREAKABLE_GIFT_TYPE = 1;

/**
 * @param {{ username: string, signApiKey?: string, minGiftCoins?: number }} settings
 * @param {import('../types.js').PlatformContext} context
 * @returns {import('../types.js').PlatformConnection}
 */
export function startTikTok({ username, signApiKey, minGiftCoins = 0 }, { emit, setStatus, log }) {
  const retry = createRetrier(connect);
  let connection = null;
  let attempt = 0;

  async function connect() {
    setStatus('connecting');

    // A fresh connection object per attempt, so event listeners never pile up.
    connection?.removeAllListeners();
    const current = new TikTokLiveConnection(username, { signApiKey, processInitialData: false });
    connection = current;
    let isLive = false;

    current.on(WebcastEvent.CHAT, (data) => emit(toChatMessage(data)));
    current.on(WebcastEvent.GIFT, (data) => {
      const message = toGiftMessage(data);
      if (message && message.gift.coins >= minGiftCoins) emit(message);
    });
    current.on(WebcastEvent.STREAM_END, () => log('stream ended'));
    current.on(ControlEvent.ERROR, () => {}); // The same errors are thrown by connect() below.
    current.on(ControlEvent.DISCONNECTED, () => {
      // Only a drop of a working connection is handled here; failed connects are handled below.
      if (!isLive || retry.stopped || connection !== current) return;
      isLive = false;
      const delay = Math.max(MIN_RETRY_MS, backoff(attempt++));
      setStatus('disconnected', `retrying in ${formatDelay(delay)}`);
      retry.schedule(delay);
    });

    try {
      const { roomId } = await current.connect();
      isLive = true;
      attempt = 0;
      setStatus('connected', `@${username} (room ${roomId})`);
    } catch (err) {
      if (retry.stopped) return;
      retry.schedule(handleConnectError(err));
    }
  }

  /** Reports why connecting failed and returns how long to wait before trying again. */
  function handleConnectError(err) {
    if (err instanceof UserOfflineError) {
      setStatus('offline', `@${username} is not live, checking again in ${formatDelay(OFFLINE_RETRY_MS)}`);
      return OFFLINE_RETRY_MS;
    }
    if (err instanceof SignatureRateLimitError) {
      const delay = Math.max(OFFLINE_RETRY_MS, Number(err.retryAfter) || 0);
      setStatus('error', `signing service rate limit, retrying in ${formatDelay(delay)}`);
      return delay;
    }
    const delay = Math.max(MIN_RETRY_MS, backoff(attempt++, 5000, 120000));
    setStatus('error', `${err?.message ?? err} (retrying in ${formatDelay(delay)})`);
    return delay;
  }

  connect();

  return {
    stop() {
      retry.stop();
      connection?.removeAllListeners();
      connection?.disconnect().catch(() => {});
    },
  };
}

/** @returns {ChatMessage} */
export function toChatMessage(data) {
  return {
    type: 'chat',
    platform: 'tiktok',
    id: messageId(data),
    user: toChatUser(data),
    parts: [{ type: 'text', text: data.comment ?? data.content ?? '' }],
    ts: Date.now(),
  };
}

/**
 * Gifts that can be sent in a streak arrive once per tap while the streak runs,
 * then once more with `repeatEnd` set. Only that last event becomes a message,
 * with the final count, so one viewer can't flood the chat.
 * @returns {ChatMessage | null}  null while a streak is still running.
 */
export function toGiftMessage(data) {
  // The library's current format puts gift info in `gift`; older formats used `giftDetails`.
  const gift = data.gift ?? {};
  const details = data.giftDetails ?? {};

  const type = gift.type ?? details.giftType;
  if (type === STREAKABLE_GIFT_TYPE && !data.repeatEnd) return null;

  const count = Math.max(1, Number(data.repeatCount) || 1);
  const coinsEach = Number(gift.diamondCount ?? details.diamondCount ?? data.diamondCount) || 0;

  return {
    type: 'chat',
    platform: 'tiktok',
    id: messageId(data),
    user: toChatUser(data),
    parts: [],
    gift: {
      name: gift.name || details.giftName || data.giftName || 'a gift',
      count,
      coins: coinsEach * count,
      image: gift.image?.urlList?.[0] ?? gift.icon?.urlList?.[0] ?? data.giftPictureUrl ?? null,
    },
    ts: Date.now(),
  };
}

/** @returns {ChatUser} */
function toChatUser(data) {
  const user = data.user ?? {};
  const roles = [];
  if (user.isModerator || data.userIdentity?.isModeratorOfAnchor) roles.push('moderator');
  if (user.isSubscriber || data.userIdentity?.isSubscriberOfAnchor) roles.push('member');

  return {
    id: user.userId?.toString() ?? user.uniqueId,
    name: user.nickname || user.uniqueId || 'unknown',
    color: null,
    avatar:
      user.profilePictureUrl ??
      user.profilePicture?.url?.[0] ??
      user.profilePicture?.urls?.[0] ??
      user.avatarThumb?.urlList?.[0] ??
      null,
    roles,
  };
}

function messageId(data) {
  return (
    data.common?.msgId?.toString() ?? data.msgId?.toString() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}
