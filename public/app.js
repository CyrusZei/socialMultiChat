// The combined chat page. It receives chat events from the server over a
// WebSocket and draws them. Options are set in the URL, see README.md:
//   ?mode=overlay  &fade=30  &bg=0  &size=20  &max=100  &avatars=0  &platforms=twitch,kick  &demo

const params = new URLSearchParams(location.search);

const settings = {
  overlay: params.get('mode') === 'overlay',
  showAvatars: params.get('avatars') !== '0',
  onlyPlatforms: params.get('platforms')?.split(',').map((p) => p.trim().toLowerCase()).filter(Boolean) ?? null,
};
settings.fadeSeconds = Number(params.get('fade') ?? (settings.overlay ? 30 : 0));
settings.maxMessages = Number(params.get('max')) || (settings.overlay ? 30 : 200);

const PLATFORM_NAMES = { twitch: 'Twitch', youtube: 'YouTube', kick: 'Kick', tiktok: 'TikTok' };
const ROLE_LABELS = { owner: 'HOST', moderator: 'MOD', vip: 'VIP', member: 'SUB', verified: '✓' };
const STICK_TO_BOTTOM_PX = 40;
const FADE_OUT_MS = 700;

const chatList = document.getElementById('chat');
const statusBar = document.getElementById('statusbar');
const jumpButton = document.getElementById('jump');

document.body.classList.toggle('overlay', settings.overlay);
document.body.classList.toggle('no-bg', params.get('bg') === '0');
if (params.get('size')) document.documentElement.style.setProperty('--font-size', `${Number(params.get('size'))}px`);

// ---------------------------------------------------------------- events from the server

function handleEvent(event) {
  switch (event.type) {
    case 'hello':
      chatList.replaceChildren();
      statusBar.replaceChildren();
      for (const [platform, status] of Object.entries(event.statuses)) renderStatus(platform, status);
      // An overlay starts empty, so a reload doesn't flood the stream with old messages.
      if (!settings.overlay) event.history.forEach(renderMessage);
      break;
    case 'status':
      renderStatus(event.platform, event);
      break;
    case 'chat':
      renderMessage(event);
      break;
    case 'delete':
      removeRows((row) => row.dataset.platform === event.platform && row.dataset.id === String(event.id));
      break;
    case 'delete-user':
      removeRows((row) => row.dataset.platform === event.platform && row.dataset.user === String(event.userId));
      break;
    case 'clear':
      removeRows((row) => row.dataset.platform === event.platform);
      break;
  }
}

function connect() {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
  const socket = new WebSocket(`${protocol}://${location.host}/ws`);
  socket.onmessage = (message) => handleEvent(JSON.parse(message.data));
  socket.onclose = () => setTimeout(connect, 2000);
}

// ---------------------------------------------------------------- drawing messages

function isShown(platform) {
  return !settings.onlyPlatforms || settings.onlyPlatforms.includes(platform);
}

function renderMessage(message) {
  if (!isShown(message.platform)) return;

  const row = element('div', 'msg');
  row.dataset.platform = message.platform;
  row.dataset.id = message.id;
  if (message.user.id) row.dataset.user = message.user.id;
  row.classList.toggle('action', Boolean(message.action));

  row.append(platformLogo(message.platform));
  if (message.highlight) row.append(superChatBadge(row, message.highlight));
  for (const role of message.user.roles ?? []) {
    if (ROLE_LABELS[role]) row.append(element('span', `role ${role}`, ROLE_LABELS[role]));
  }
  if (settings.showAvatars && message.user.avatar) row.append(image(message.user.avatar, 'avatar'));

  const name = element('span', 'name', message.user.name);
  name.style.color = nameColor(message.user);
  row.append(name);

  if (message.gift) {
    row.classList.add('gift');
    row.append(...giftContent(message.gift));
  } else {
    row.append(message.action ? ' ' : ': ', messageText(message.parts));
  }

  addRow(row);
}

function messageText(parts) {
  const text = element('span', 'text');
  for (const part of parts) {
    if (part.type === 'emote' && part.url) {
      const emote = image(part.url, 'emote', part.name);
      emote.title = part.name;
      emote.onerror = () => emote.replaceWith(part.name);
      text.append(emote);
    } else {
      text.append(part.text ?? part.name ?? '');
    }
  }
  return text;
}

function giftContent(gift) {
  const content = [' sent '];
  if (gift.image) content.push(image(gift.image, 'gift-image'));
  content.push(element('strong', 'gift-name', gift.count > 1 ? `${gift.name} ×${gift.count}` : gift.name));
  if (gift.coins > 0) {
    content.push(element('span', 'gift-coins', ` · ${gift.coins} ${gift.coins === 1 ? 'coin' : 'coins'}`));
  }
  return content;
}

function superChatBadge(row, { label, color }) {
  row.classList.add('has-highlight');
  row.style.setProperty('--hl', color);
  const badge = element('span', 'highlight', label);
  badge.style.background = color;
  return badge;
}

function addRow(row) {
  chatList.append(row);
  while (chatList.children.length > settings.maxMessages) chatList.firstElementChild.remove();

  if (settings.overlay || stickToBottom) chatList.scrollTop = chatList.scrollHeight;
  else jumpButton.hidden = false;

  if (settings.fadeSeconds > 0) {
    setTimeout(() => {
      row.classList.add('fading');
      setTimeout(() => row.remove(), FADE_OUT_MS);
    }, settings.fadeSeconds * 1000);
  }
}

function removeRows(shouldRemove) {
  for (const row of [...chatList.children]) {
    if (shouldRemove(row)) row.remove();
  }
}

// ---------------------------------------------------------------- connection status bar

function renderStatus(platform, { state, detail }) {
  if (!isShown(platform)) return;

  let pill = statusBar.querySelector(`[data-platform="${platform}"]`);
  if (!pill) {
    pill = element('span', 'status');
    pill.dataset.platform = platform;
    statusBar.append(pill);
  }
  pill.dataset.state = state;
  pill.title = `${PLATFORM_NAMES[platform] ?? platform}: ${detail || state}`;
  pill.replaceChildren(platformLogo(platform), state);
}

// ---------------------------------------------------------------- scrolling (dock view)

let stickToBottom = true;

chatList.addEventListener('scroll', () => {
  stickToBottom = chatList.scrollHeight - chatList.scrollTop - chatList.clientHeight < STICK_TO_BOTTOM_PX;
  if (stickToBottom) jumpButton.hidden = true;
});

jumpButton.addEventListener('click', () => {
  stickToBottom = true;
  jumpButton.hidden = true;
  chatList.scrollTop = chatList.scrollHeight;
});

// ---------------------------------------------------------------- small helpers

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function image(src, className, alt = '') {
  const img = element('img', className);
  img.src = src;
  img.alt = alt;
  img.loading = 'lazy';
  img.referrerPolicy = 'no-referrer';
  img.onerror = () => img.remove();
  return img;
}

function platformLogo(platform) {
  const name = PLATFORM_NAMES[platform];
  if (!name) return element('span', 'platform-text', platform);
  const logo = image(`icons/${platform}.svg`, `platform-logo ${platform}`, name);
  logo.title = name;
  return logo;
}

/** The platform's own name color, or a stable, readable color made from the name. */
function nameColor(user) {
  if (user.color) return user.color;
  let hash = 0;
  for (const char of user.name) hash = (hash * 31 + char.codePointAt(0)) | 0;
  return `hsl(${Math.abs(hash) % 360} 75% 68%)`;
}

// ---------------------------------------------------------------- start

if (params.has('demo')) {
  const { startDemo } = await import('./demo.js');
  startDemo(handleEvent, Object.keys(PLATFORM_NAMES));
} else {
  connect();
}
