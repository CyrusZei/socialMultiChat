// Social Multichat: reads Twitch, YouTube, Kick and TikTok chat and serves one
// combined chat at http://localhost:3000, ready for OBS.
//
//   platforms/*  ──publish──►  chat hub  ──subscribe──►  web server  ──WebSocket──►  page
//                              (dedupe, word filter, history)

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { createLogger } from './logger.js';
import { createChatHub } from './chat-hub.js';
import { watchWordFilter } from './word-filter.js';
import { createWebServer } from './web-server.js';
import { startPlatforms } from './platforms/index.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const config = loadConfig();
const log = createLogger('server');

const wordFilter = watchWordFilter(path.resolve(ROOT_DIR, config.wordFile), createLogger('words'));
const hub = createChatHub({
  transformText: wordFilter.apply,
  onMessage: config.logChat ? logChatMessage : undefined,
});

const connections = startPlatforms(config, (platform) => {
  const platformLog = createLogger(platform);
  return {
    log: platformLog,
    emit: hub.publish,
    setStatus(state, detail = '') {
      if (hub.setStatus(platform, state, detail)) platformLog(detail ? `${state}: ${detail}` : state);
    },
  };
});

if (connections.length === 0) {
  log('No platforms configured. Copy .env.example to .env and fill in at least one channel.');
  log('You can still open the page with ?demo to see example messages.');
}

const web = createWebServer({ publicDir: PUBLIC_DIR, hub });

try {
  await web.listen(config.port, config.host);
} catch (err) {
  if (err.code === 'EADDRINUSE') {
    log(`Port ${config.port} is already in use. Social Multichat is probably already running in another terminal.`);
    log('Stop that one first (Ctrl+C), or set a different PORT in .env.');
  } else {
    log('could not start the web server:', err.message);
  }
  stopEverything();
  process.exit(1);
}

log(`Combined chat:  http://localhost:${config.port}/`);
log(`OBS overlay:    http://localhost:${config.port}/?mode=overlay`);

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

function shutdown() {
  log('shutting down');
  stopEverything();
  web.close();
  setTimeout(() => process.exit(0), 500).unref();
}

function stopEverything() {
  for (const connection of connections) connection.stop();
  wordFilter.close();
}

/** @param {import('./types.js').ChatMessage} message */
function logChatMessage(message) {
  const text = message.gift
    ? `sent ${message.gift.name} x${message.gift.count} (${message.gift.coins} coins)`
    : message.parts.map((part) => (part.type === 'text' ? part.text : part.name)).join('');
  createLogger(message.platform)(`${message.user.name}: ${text}`);
}
