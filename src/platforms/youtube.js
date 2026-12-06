// YouTube live chat through the "youtube-chat" library, which reads the same
// data the YouTube website uses. No API key and no quota.
// Unofficial: it can stop working if YouTube changes its website.

import { LiveChat } from 'youtube-chat';
import { createRetrier, formatDelay } from '../retry.js';

/** @typedef {import('../types.js').ChatMessage} ChatMessage */

const POLL_INTERVAL_MS = 1500;
const OFFLINE_RETRY_MS = 30000;
const MAX_ERRORS_PER_MINUTE = 5;
// The first poll returns a backlog of older messages; skip anything older than
// this before the connection, so the overlay isn't flooded when the stream is found.
const BACKLOG_GRACE_MS = 15000;

/**
 * Exactly one of handle, channelId or videoId is used, in that order of preference:
 * videoId, channelId, handle.
 * @param {{ handle?: string, channelId?: string, videoId?: string }} settings
 * @param {import('../types.js').PlatformContext} context
 * @returns {import('../types.js').PlatformConnection}
 */
export function startYouTube({ handle, channelId, videoId }, { emit, setStatus, log }) {
  const source = videoId ? { liveId: videoId } : channelId ? { channelId } : { handle };
  const label = videoId ? `video ${videoId}` : (channelId ?? `@${handle}`);
  const retry = createRetrier(connect);
  let chat = null;

  async function connect() {
    setStatus('connecting');
    const current = new LiveChat(source, POLL_INTERVAL_MS);
    chat = current;
    const connectedAt = Date.now();
    let recentErrors = 0;

    current.on('start', (liveId) => setStatus('connected', `${label} (live ${liveId})`));

    current.on('chat', (item) => {
      const message = toChatMessage(item);
      if (message.ts >= connectedAt - BACKLOG_GRACE_MS) emit(message);
    });

    // Polls fail now and then; many failures in a row usually mean the stream ended.
    current.on('error', (err) => {
      recentErrors++;
      setTimeout(() => recentErrors--, 60000);
      if (recentErrors >= MAX_ERRORS_PER_MINUTE) {
        log('too many errors, the stream probably ended:', err?.message ?? err);
        current.stop('errors');
      }
    });

    current.on('end', () => {
      if (retry.stopped) return;
      setStatus('offline', `checking again in ${formatDelay(OFFLINE_RETRY_MS)}`);
      retry.schedule(OFFLINE_RETRY_MS);
    });

    const started = await current.start();
    if (!started && !retry.stopped) {
      current.removeAllListeners();
      setStatus('offline', `${label} is not live, checking again in ${formatDelay(OFFLINE_RETRY_MS)}`);
      retry.schedule(OFFLINE_RETRY_MS);
    }
  }

  connect();

  return {
    stop() {
      retry.stop();
      chat?.stop('shutdown');
    },
  };
}

/**
 * @param {import('youtube-chat/dist/types/data').ChatItem} item
 * @returns {ChatMessage}
 */
export function toChatMessage(item) {
  const roles = [];
  if (item.isOwner) roles.push('owner');
  if (item.isModerator) roles.push('moderator');
  if (item.isMembership) roles.push('member');
  if (item.isVerified) roles.push('verified');

  const parts = item.message.map((run) => {
    if ('text' in run) return { type: 'text', text: run.text };
    // Channel (member) emoji are images; standard emoji are sent as Unicode text.
    if (run.isCustomEmoji) return { type: 'emote', name: run.emojiText || run.alt, url: run.url };
    return { type: 'text', text: run.emojiText || run.alt || '' };
  });

  return {
    type: 'chat',
    platform: 'youtube',
    id: item.id,
    user: {
      id: item.author.channelId,
      name: item.author.name,
      color: null,
      avatar: item.author.thumbnail?.url ?? null,
      roles,
    },
    parts,
    highlight: item.superchat ? { label: item.superchat.amount, color: item.superchat.color } : null,
    ts: item.timestamp instanceof Date ? item.timestamp.getTime() : Date.now(),
  };
}
