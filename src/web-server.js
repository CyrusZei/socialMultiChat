// Serves the chat page (public/) and streams chat events to it over a WebSocket at /ws.

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { WebSocketServer } from 'ws';

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * @param {object} options
 * @param {string} options.publicDir
 * @param {ReturnType<import('./chat-hub.js').createChatHub>} options.hub
 */
export function createWebServer({ publicDir, hub }) {
  const server = http.createServer((req, res) => serveFile(publicDir, req, res));
  const sockets = new WebSocketServer({ server, path: '/ws' });

  sockets.on('connection', (socket) => {
    socket.send(JSON.stringify({ type: 'hello', ...hub.snapshot() }));
  });
  // The WebSocket server repeats the HTTP server's errors; those are reported by listen().
  sockets.on('error', () => {});

  const unsubscribe = hub.subscribe((event) => {
    const json = JSON.stringify(event);
    for (const socket of sockets.clients) {
      if (socket.readyState === socket.OPEN) socket.send(json);
    }
  });

  return {
    /** Resolves once listening; rejects with e.g. EADDRINUSE. */
    listen(port, host) {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          resolve();
        });
      });
    },
    close() {
      unsubscribe();
      for (const socket of sockets.clients) socket.terminate();
      sockets.close();
      server.close();
    },
  };
}

async function serveFile(publicDir, req, res) {
  try {
    const { pathname } = new URL(req.url, 'http://localhost');
    let file = path.join(publicDir, decodeURIComponent(pathname));

    // Never serve anything outside public/ (e.g. "/../.env").
    if (file !== publicDir && !file.startsWith(publicDir + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    if (pathname.endsWith('/')) file = path.join(file, 'index.html');

    const body = await fs.readFile(file);
    res.writeHead(200, {
      'Content-Type': CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
  }
}
