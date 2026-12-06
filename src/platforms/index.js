// The list of supported platforms. To add one: write a connector with the same
// shape as the others (start(settings, context) → { stop() }) and list it here.

import { startTwitch } from './twitch.js';
import { startYouTube } from './youtube.js';
import { startKick } from './kick.js';
import { startTikTok } from './tiktok.js';

/** @typedef {import('../types.js').PlatformContext} PlatformContext */
/** @typedef {import('../types.js').PlatformConnection} PlatformConnection */

const PLATFORMS = {
  twitch: startTwitch,
  youtube: startYouTube,
  kick: startKick,
  tiktok: startTikTok,
};

/**
 * Starts every platform that has settings in the config.
 * @param {import('../config.js').Config} config
 * @param {(platform: string) => PlatformContext} contextFor
 * @returns {PlatformConnection[]}
 */
export function startPlatforms(config, contextFor) {
  return Object.entries(PLATFORMS)
    .filter(([name]) => config[name])
    .map(([name, start]) => start(config[name], contextFor(name)));
}
