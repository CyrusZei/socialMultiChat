// The meeting point between platforms and pages: platforms publish events here,
// the hub drops duplicates, applies the word filter, keeps a short history and
// passes every event on to its subscribers (the web server).

/** @typedef {import('./types.js').ChatEvent} ChatEvent */
/** @typedef {import('./types.js').ChatMessage} ChatMessage */
/** @typedef {import('./types.js').ConnectionState} ConnectionState */

const MAX_REMEMBERED_IDS = 5000;

/**
 * @param {object} [options]
 * @param {number} [options.historySize]  Messages replayed to a page when it (re)connects.
 * @param {(text: string) => string} [options.transformText]  Applied to message text, e.g. the word filter.
 * @param {(message: ChatMessage) => void} [options.onMessage]  Called for every new message.
 */
export function createChatHub({ historySize = 150, transformText = (text) => text, onMessage } = {}) {
  /** @type {ChatMessage[]} */
  const history = [];
  const seenIds = new Set(); // "platform:id", to drop repeats after a reconnect
  /** @type {Record<string, { state: ConnectionState, detail: string }>} */
  const statuses = {};
  const listeners = new Set();

  function broadcast(event) {
    for (const listener of listeners) listener(event);
  }

  /** @param {ChatEvent} event */
  function publish(event) {
    if (event.type === 'chat') {
      const message = acceptMessage(event);
      if (message) broadcast(message);
    } else {
      removeFromHistory(event);
      broadcast(event);
    }
  }

  /** @param {ChatMessage} event */
  function acceptMessage(event) {
    const id = String(event.id ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);
    const key = `${event.platform}:${id}`;
    if (seenIds.has(key)) return null;

    seenIds.add(key);
    if (seenIds.size > MAX_REMEMBERED_IDS) seenIds.delete(seenIds.values().next().value);

    const message = {
      ...event,
      id,
      parts: event.parts.map((part) => (part.type === 'text' ? { ...part, text: transformText(part.text) } : part)),
    };

    history.push(message);
    if (history.length > historySize) history.shift();
    onMessage?.(message);
    return message;
  }

  /** Keeps history in step with moderation: deleted messages and timed-out users. */
  function removeFromHistory(event) {
    const matches = {
      clear: (message) => message.platform === event.platform,
      delete: (message) => message.platform === event.platform && message.id === String(event.id),
      'delete-user': (message) => message.platform === event.platform && message.user.id === String(event.userId),
    }[event.type];
    if (!matches) return;

    for (let i = history.length - 1; i >= 0; i--) {
      if (matches(history[i])) history.splice(i, 1);
    }
  }

  /**
   * @param {string} platform
   * @param {ConnectionState} state
   * @returns {boolean} false if nothing changed.
   */
  function setStatus(platform, state, detail = '') {
    const previous = statuses[platform];
    if (previous?.state === state && previous?.detail === detail) return false;
    statuses[platform] = { state, detail };
    broadcast({ type: 'status', platform, state, detail });
    return true;
  }

  return {
    publish,
    setStatus,
    /** Current statuses and recent history, sent to a page when it connects. */
    snapshot: () => ({ statuses: structuredClone(statuses), history: [...history] }),
    /** @param {(event: object) => void} listener  @returns {() => void} unsubscribe */
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
