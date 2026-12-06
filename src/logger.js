/**
 * Returns a console logger that prefixes each line with the time and a scope,
 * e.g. "[1:20:01 AM] [twitch] connected: #swebliss".
 * @param {string} scope
 */
export function createLogger(scope) {
  return (...args) => console.log(`[${new Date().toLocaleTimeString()}] [${scope}]`, ...args);
}
