// Twitch chat through Twitch's IRC chat server, logged in anonymously.
// The "justinfanNNNNN" login gives read-only access to any public chat, with
// no account, token or Client ID.

import WebSocket from 'ws';
import { backoff, createRetrier, formatDelay } from '../retry.js';

/** @typedef {import('../types.js').ChatMessage} ChatMessage */
/** @typedef {import('../types.js').MessagePart} MessagePart */

const IRC_URL = 'wss://irc-ws.chat.twitch.tv:443';
const IDLE_TIMEOUT_MS = 6 * 60 * 1000; // Twitch sends a PING about every 5 minutes.

/**
 * @param {{ channel: string }} settings
 * @param {import('../types.js').PlatformContext} context
 * @returns {import('../types.js').PlatformConnection}
 */
export function startTwitch({ channel }, { emit, setStatus, log }) {
  const retry = createRetrier(connect);
  let socket = null;
  let attempt = 0;
  let idleTimer = null;

  function connect() {
    setStatus('connecting');
    socket = new WebSocket(IRC_URL);

    socket.on('open', () => {
      socket.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      socket.send('PASS SCHMOOPIIE');
      socket.send(`NICK justinfan${10000 + Math.floor(Math.random() * 80000)}`);
      socket.send(`JOIN #${channel}`);
      resetIdleTimer();
    });

    socket.on('message', (data) => {
      resetIdleTimer();
      for (const line of data.toString().split('\r\n')) {
        if (line) handleLine(parseIrcLine(line));
      }
    });

    socket.on('error', (err) => log('socket error:', err.message));

    socket.on('close', () => {
      clearTimeout(idleTimer);
      if (retry.stopped) return;
      const delay = backoff(attempt++);
      setStatus('disconnected', `retrying in ${formatDelay(delay)}`);
      retry.schedule(delay);
    });
  }

  function resetIdleTimer() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      log('no data from Twitch for a while, reconnecting');
      socket?.terminate();
    }, IDLE_TIMEOUT_MS);
  }

  function handleLine(message) {
    const { command, tags, params } = message;
    switch (command) {
      case 'PING':
        socket.send(`PONG :${params.at(-1)}`);
        break;
      case 'ROOMSTATE': // Twitch sends this once the JOIN worked.
        attempt = 0;
        setStatus('connected', `#${channel}`);
        break;
      case 'RECONNECT': // Twitch is restarting the server; the close handler reconnects.
        socket.close();
        break;
      case 'NOTICE':
        log('notice:', params.at(-1));
        break;
      case 'PRIVMSG':
        emit(toChatMessage(message));
        break;
      case 'CLEARMSG':
        emit({ type: 'delete', platform: 'twitch', id: tags['target-msg-id'] });
        break;
      case 'CLEARCHAT':
        emit(
          tags['target-user-id']
            ? { type: 'delete-user', platform: 'twitch', userId: tags['target-user-id'] }
            : { type: 'clear', platform: 'twitch' },
        );
        break;
    }
  }

  connect();

  return {
    stop() {
      retry.stop();
      clearTimeout(idleTimer);
      socket?.close();
    },
  };
}

/**
 * Converts a parsed PRIVMSG into a chat message.
 * @param {ReturnType<typeof parseIrcLine>} message
 * @returns {ChatMessage}
 */
export function toChatMessage({ tags, prefix, params }) {
  let text = params[1] ?? '';
  const action = text.match(/^\u0001ACTION (.*)\u0001$/);
  if (action) text = action[1];

  const badges = new Set((tags.badges || '').split(',').filter(Boolean).map((badge) => badge.split('/')[0]));
  const roles = [];
  if (badges.has('broadcaster')) roles.push('owner');
  if (badges.has('moderator')) roles.push('moderator');
  if (badges.has('vip')) roles.push('vip');
  if (badges.has('subscriber') || badges.has('founder')) roles.push('member');

  return {
    type: 'chat',
    platform: 'twitch',
    id: tags.id,
    user: {
      id: tags['user-id'],
      name: tags['display-name'] || prefix?.split('!')[0] || 'unknown',
      color: tags.color || null,
      avatar: null,
      roles,
    },
    parts: splitEmotes(text, tags.emotes),
    action: Boolean(action),
    ts: Number(tags['tmi-sent-ts']) || Date.now(),
  };
}

/**
 * Splits a message into text and emote images using the "emotes" tag,
 * e.g. "25:0-4,12-16/1902:6-10". Positions count Unicode characters, not bytes.
 * @returns {MessagePart[]}
 */
export function splitEmotes(text, emotesTag) {
  if (!emotesTag) return [{ type: 'text', text }];

  const ranges = emotesTag
    .split('/')
    .flatMap((entry) => {
      const [id, positions = ''] = entry.split(':');
      return positions.split(',').map((range) => {
        const [start, end] = range.split('-').map(Number);
        return { id, start, end };
      });
    })
    .sort((a, b) => a.start - b.start);

  const chars = Array.from(text);
  const parts = [];
  let cursor = 0;

  for (const { id, start, end } of ranges) {
    if (start < cursor) continue;
    if (start > cursor) parts.push({ type: 'text', text: chars.slice(cursor, start).join('') });
    parts.push({
      type: 'emote',
      name: chars.slice(start, end + 1).join(''),
      url: `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0`,
    });
    cursor = end + 1;
  }
  if (cursor < chars.length) parts.push({ type: 'text', text: chars.slice(cursor).join('') });

  return parts;
}

/**
 * Parses one IRC line, e.g. "@id=1;color=#FF0000 :nick!nick@host PRIVMSG #chan :hello".
 * @param {string} line
 * @returns {{ tags: Record<string, string>, prefix: string | null, command: string, params: string[] }}
 */
export function parseIrcLine(line) {
  const tags = {};
  let prefix = null;
  let rest = line;

  if (rest.startsWith('@')) {
    const space = rest.indexOf(' ');
    for (const pair of rest.slice(1, space).split(';')) {
      const equals = pair.indexOf('=');
      const key = equals < 0 ? pair : pair.slice(0, equals);
      tags[key] = equals < 0 ? '' : unescapeTagValue(pair.slice(equals + 1));
    }
    rest = rest.slice(space + 1);
  }

  if (rest.startsWith(':')) {
    const space = rest.indexOf(' ');
    prefix = rest.slice(1, space);
    rest = rest.slice(space + 1);
  }

  let trailing;
  const trailingStart = rest.indexOf(' :');
  if (trailingStart >= 0) {
    trailing = rest.slice(trailingStart + 2);
    rest = rest.slice(0, trailingStart);
  }

  const params = rest.split(' ').filter(Boolean);
  const command = params.shift() ?? '';
  if (trailing !== undefined) params.push(trailing);

  return { tags, prefix, command, params };
}

const TAG_ESCAPES = { s: ' ', ':': ';', r: '\r', n: '\n', '\\': '\\' };

function unescapeTagValue(value) {
  return value.replace(/\\(.)/g, (_, char) => TAG_ESCAPES[char] ?? char);
}
