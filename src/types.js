// Shared shapes, documented with JSDoc so editors can autocomplete them.
// Every platform connector turns its own data into these, so the rest of the
// app (and the page) never needs to know which platform a message came from.

/**
 * @typedef {'twitch' | 'youtube' | 'kick' | 'tiktok'} Platform
 * @typedef {'owner' | 'moderator' | 'vip' | 'member' | 'verified'} Role
 * @typedef {'connecting' | 'connected' | 'offline' | 'disconnected' | 'error'} ConnectionState
 */

/**
 * @typedef {{ type: 'text', text: string } | { type: 'emote', name: string, url: string }} MessagePart
 */

/**
 * @typedef {object} ChatUser
 * @property {string} [id]
 * @property {string} name
 * @property {string | null} color   Name color sent by the platform, if any.
 * @property {string | null} avatar  Profile picture URL, if any.
 * @property {Role[]} roles
 */

/**
 * @typedef {object} Gift
 * @property {string} name
 * @property {number} count
 * @property {number} coins          Total value: coins per gift × count.
 * @property {string | null} image
 */

/**
 * @typedef {object} ChatMessage
 * @property {'chat'} type
 * @property {Platform} platform
 * @property {string} id
 * @property {ChatUser} user
 * @property {MessagePart[]} parts
 * @property {boolean} [action]       Twitch "/me" message.
 * @property {{ label: string, color: string } | null} [highlight]  YouTube Super Chat.
 * @property {Gift | null} [gift]     TikTok gift.
 * @property {number} ts              Unix time in milliseconds.
 */

/**
 * @typedef {ChatMessage
 *   | { type: 'delete', platform: Platform, id: string }
 *   | { type: 'delete-user', platform: Platform, userId: string }
 *   | { type: 'clear', platform: Platform }} ChatEvent
 */

/**
 * What each platform connector receives from the app.
 * @typedef {object} PlatformContext
 * @property {(event: ChatEvent) => void} emit
 * @property {(state: ConnectionState, detail?: string) => void} setStatus
 * @property {(...args: unknown[]) => void} log
 */

/**
 * What each platform connector returns.
 * @typedef {{ stop(): void }} PlatformConnection
 */

export {};
