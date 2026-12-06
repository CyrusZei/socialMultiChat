# Social Multichat

One combined live chat from **Twitch, YouTube, Kick and TikTok**, ready for OBS.
It runs on your own computer (macOS, Windows or Linux) and needs **no API keys**.

```
Twitch  ─┐
YouTube ─┤                                       ┌─► OBS Browser Source (overlay on stream)
Kick    ─┼─► npm start ─► http://localhost:3000 ─┤
TikTok  ─┘                                       └─► OBS Custom Dock (chat for you)
```

## Features

- **Four platforms in one chat**, each message marked with its platform's logo
- **No API keys, no accounts, no developer apps**: just your channel names
- **TikTok gifts** in the chat, one line per gift streak, with the coin value
- **YouTube Super Chats** highlighted
- **Emotes** from Twitch, Kick and YouTube members shown as images
- **Word replacements** from a plain text file, applied live without a restart
- **Moderation follows along**: deleted messages and timed-out users disappear
- **Reconnects by itself**: start it before you go live and leave it running
- **Two views**: a transparent overlay for your stream and a scrollable dock for you

## Quick start

You need [Node.js](https://nodejs.org) 22.9 or newer.

```bash
git clone https://github.com/CyrusZei/socialMultiChat.git
cd socialMultiChat
npm install
cp .env.example .env
cp replacements.example.txt replacements.txt
```

Open `.env` and fill in the platforms you stream on. Leave the others empty.

| Setting | Example | Notes |
|---|---|---|
| `TWITCH_CHANNEL` | `swebliss` | A name, `@name` or the full profile URL all work |
| `YOUTUBE_HANDLE` | `@swebliss` | Finds your current live stream by itself |
| `KICK_CHATROOM_ID` | `59836` | Open `https://kick.com/api/v2/channels/YOURNAME` in your browser and copy the number from `"chatroom":{"id":59836` |
| `TIKTOK_USERNAME` | `swebliss` | |

Then start it:

```bash
npm start
```

Open http://localhost:3000 to check that each platform shows **connected** at the top. A platform that isn't live yet shows **offline** and keeps checking.

## Add it to OBS

**On stream:** add a **Browser Source** with this URL, sized to fit your layout (for example 450 × 800). The background is transparent.

```
http://localhost:3000/?mode=overlay
```

**For yourself:** choose **Docks → Custom Browser Docks** and add the URL below. This view keeps the history and can be scrolled.

```
http://localhost:3000/
```

### Page options

Add options to the URL, joined with `&`, for example `http://localhost:3000/?mode=overlay&size=22&fade=45`.

| Option | What it does |
|---|---|
| `mode=overlay` | Transparent background for a Browser Source |
| `fade=30` | Overlay: hide messages after 30 seconds (`fade=0` keeps them) |
| `bg=0` | Overlay: no dark box behind each message |
| `size=20` | Font size in pixels |
| `max=50` | How many messages stay on screen |
| `platforms=twitch,kick` | Only show some platforms |
| `avatars=0` | Hide profile pictures |
| `demo` | Example messages, to try the look without being live |

## Replace words in chat

Edit `replacements.txt`, one rule per line:

```
fuck=sweet         replaces the whole word in any case: fuck → sweet, Fuck → Sweet, FUCK → SWEET
fuck*=sweet        * also catches longer words: fucking, fucked → sweet
son of a=bunny     phrases work too
badword=           nothing after = removes the word
# a comment        lines starting with # are ignored
```

Changes apply to new messages right away. Without `*`, only whole words are replaced, so `ass=…` doesn't touch "class". Rules apply to the message text on every platform, not to usernames or emote images.

## TikTok gifts

Gifts show as a highlighted line with the gift's picture:

> **Groveofmetal** sent 🌹 **Rose ×10** · 10 coins

When someone sends a gift several times in a row (a streak), it shows **one line when the streak ends**, with the final count. To only show bigger gifts, set `TIKTOK_MIN_GIFT_COINS` in `.env`, for example `100`.

## How it works

Each platform is read the way that needs no keys:

| Platform | How it's read | Official? |
|---|---|---|
| Twitch | Twitch's IRC chat server, logged in anonymously (read-only) | Yes, long-standing |
| YouTube | [`youtube-chat`](https://github.com/LinaTsukusu/youtube-chat), reads the same data as the YouTube website | No |
| Kick | The public Pusher WebSocket that kick.com's own chat uses | No |
| TikTok | [`tiktok-live-connector`](https://github.com/zerodytrash/TikTok-Live-Connector), through the Euler Stream signing service | No (TikTok has no public chat API) |

The unofficial ones can stop working when a platform changes things on its side. If that happens, check for an update to this project or to the library.

## Troubleshooting

| Problem | Fix |
|---|---|
| `Port 3000 is already in use` | It's already running in another terminal. Stop that one (Ctrl+C) or set another `PORT`. |
| Kick: `App key … not in this cluster` | Kick changed its public chat key (it last did in October 2026). Set the new one as `KICK_PUSHER_KEY`. |
| TikTok: `rate limit` | The free signing service limits connections. Wait a minute, or get a key from [Euler Stream](https://www.eulerstream.com) and set `TIKTOK_SIGN_API_KEY`. |
| YouTube stays offline while you're live | Set `YOUTUBE_VIDEO_ID` to the part after `watch?v=` in your stream's URL. |
| Want to see every message in the terminal | Set `LOG_CHAT=1`. |
| OBS runs on another computer | Set `HOST=0.0.0.0` and use this computer's network address instead of `localhost`. |

## Development

```bash
npm run dev    # restarts on code changes
npm test       # runs the tests (Node's built-in test runner, nothing to install)
```

```
src/
  index.js          starts everything and connects the pieces
  config.js         reads settings from .env
  chat-hub.js       drops duplicates, applies word replacements, keeps recent history
  web-server.js     serves the page and streams chat to it over a WebSocket
  word-filter.js    reads and applies replacements.txt
  retry.js          reconnect timing
  logger.js         terminal output
  types.js          the shared message format (JSDoc)
  platforms/
    index.js        list of platforms
    twitch.js  youtube.js  kick.js  tiktok.js
public/
  index.html  style.css  app.js   the chat page
  demo.js                         example messages for ?demo
  icons/                          platform logos
test/                             tests for settings, word filter, hub and each platform
```

Every platform connector has the same shape: `start(settings, { emit, setStatus, log })` returns `{ stop() }`, and turns the platform's data into the shared message format in `src/types.js`. To add a platform, write a connector like the others and list it in `src/platforms/index.js`.

Contributions are welcome. Please run `npm test` before opening a pull request.

## Disclaimer

Social Multichat is not affiliated with or endorsed by Twitch, YouTube, Kick or TikTok. Their names and logos are trademarks of their owners. The logos come from [Simple Icons](https://simpleicons.org) (CC0).

## License

[MIT](LICENSE) © Cyrus Zei
