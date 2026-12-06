// Kick chat through the public Pusher WebSocket that kick.com's own chat uses.
// No account or key needed. Unofficial: Kick can change it without notice.
// (Kick's official API only delivers chat through webhooks, which need a
// developer app and a public HTTPS address.)

import WebSocket from 'ws';
import { backoff, createRetrier, formatDelay } from '../retry.js';

/** @typedef {import('../types.js').ChatMessage} ChatMessage */
/** @typedef {import('../types.js').MessagePart} MessagePart */

// Kick changed this key in October 2026. If it changes again, set KICK_PUSHER_KEY.
const DEFAULT_PUSHER_KEY = '34bf7a0ff419a2a775b9';
const PUSHER_HOST = 'wss://ws-us2.pusher.com';

/**
 * @param {{ chatroomId: string, channel?: string, pusherKey?: string }} settings
 * @param {import('../types.js').PlatformContext} context
 * @returns {import('../types.js').PlatformConnection}
 */
export function startKick({ chatroomId, channel, pusherKey = DEFAULT_PUSHER_KEY }, { emit, setStatus, log }) {
  const roomId = Number(chatroomId);
  if (!Number.isInteger(roomId) || roomId <= 0) {
    setStatus('error', 'KICK_CHATROOM_ID must be a number (see README for how to find it)');
    return { stop() {} };
  }

  const url = `${PUSHER_HOST}/app/${pusherKey}?protocol=7&client=js&version=8.4.0&flash=false`;
  const label = channel ?? `chatroom ${roomId}`;
  const retry = createRetrier(connect);
  let socket = null;
  let attempt = 0;
  let pingTimer = null;

  function connect() {
    setStatus('connecting');
    socket = new WebSocket(url);

    socket.on('message', (data) => {
      const frame = parseJson(data.toString());
      if (frame) handleFrame(frame.event, typeof frame.data === 'string' ? parseJson(frame.data) : frame.data);
    });

    socket.on('error', (err) => log('socket error:', err.message));

    socket.on('close', () => {
      clearInterval(pingTimer);
      if (retry.stopped) return;
      const delay = backoff(attempt++);
      setStatus('disconnected', `retrying in ${formatDelay(delay)}`);
      retry.schedule(delay);
    });
  }

  function send(event, data = {}) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ event, data }));
  }

  function handleFrame(event, data) {
    switch (event) {
      case 'pusher:connection_established': {
        send('pusher:subscribe', { auth: '', channel: `chatrooms.${roomId}.v2` });
        const activityTimeoutMs = (data?.activity_timeout ?? 120) * 1000;
        clearInterval(pingTimer);
        pingTimer = setInterval(() => send('pusher:ping'), Math.max(30000, activityTimeoutMs - 10000));
        break;
      }
      case 'pusher_internal:subscription_succeeded':
        attempt = 0;
        setStatus('connected', label);
        break;
      case 'pusher:ping':
        send('pusher:pong');
        break;
      case 'pusher:error':
        log('pusher error:', JSON.stringify(data));
        break;
      case 'App\\Events\\ChatMessageEvent':
        if (data) emit(toChatMessage(data));
        break;
      case 'App\\Events\\MessageDeletedEvent':
        if (data?.message?.id) emit({ type: 'delete', platform: 'kick', id: String(data.message.id) });
        break;
      case 'App\\Events\\UserBannedEvent':
        if (data?.user?.id) emit({ type: 'delete-user', platform: 'kick', userId: String(data.user.id) });
        break;
      case 'App\\Events\\ChatroomClearEvent':
        emit({ type: 'clear', platform: 'kick' });
        break;
    }
  }

  connect();

  return {
    stop() {
      retry.stop();
      clearInterval(pingTimer);
      socket?.close();
    },
  };
}

const ROLE_BY_BADGE = {
  broadcaster: 'owner',
  moderator: 'moderator',
  vip: 'vip',
  subscriber: 'member',
  founder: 'member',
  verified: 'verified',
};

/**
 * @param {any} data  Payload of a ChatMessageEvent.
 * @returns {ChatMessage}
 */
export function toChatMessage(data) {
  const sender = data.sender ?? {};
  const badges = (sender.identity?.badges ?? []).map((badge) => badge.type);
  const roles = [...new Set(badges.map((badge) => ROLE_BY_BADGE[badge]).filter(Boolean))];

  return {
    type: 'chat',
    platform: 'kick',
    id: String(data.id),
    user: {
      id: sender.id != null ? String(sender.id) : undefined,
      name: sender.username ?? 'unknown',
      color: sender.identity?.color || null,
      avatar: null,
      roles,
    },
    parts: splitEmotes(data.content ?? ''),
    ts: Date.parse(data.created_at) || Date.now(),
  };
}

/**
 * Kick writes emotes inline as "[emote:12345:name]".
 * @returns {MessagePart[]}
 */
export function splitEmotes(content) {
  const parts = [];
  let cursor = 0;

  for (const match of content.matchAll(/\[emote:(\d+):([^\]]*)\]/g)) {
    if (match.index > cursor) parts.push({ type: 'text', text: content.slice(cursor, match.index) });
    parts.push({ type: 'emote', name: match[2], url: `https://files.kick.com/emotes/${match[1]}/fullsize` });
    cursor = match.index + match[0].length;
  }
  if (cursor < content.length) parts.push({ type: 'text', text: content.slice(cursor) });

  return parts;
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
