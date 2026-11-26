// Pure rules of the assistant screen: clock text, status icon, background storage.
// No DOM here so node --test can run it; assistant-screen.js draws with these results.

const STORAGE_KEY = 'studio.voice.assistant.background';
const DEFAULT_BACKGROUND = '';

// 'es' formats 19:42 with a leading zero; the screen shows 19:42, not 07:42.
function clockText(date, locale = 'es') {
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false })
    .format(date)
    .replace(/^0(\d)/, '$1');
}

// Wednesday 26 November, no leading zero and no trailing dot, in lowercase.
function dateText(date, locale = 'es') {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long', day: 'numeric', month: 'long',
  }).format(date).replace(/\./g, '').replace(/^./, (letter) => letter.toLocaleLowerCase(locale));
}

// Which face the circle shows for each session status.
const STATUS_ICONS = {
  idle: '👂',
  waiting: '👂',
  listening: '🔴',
  thinking: '⏳',
  speaking: '🔊',
  reconnecting: '🔄',
};

function statusIcon(status) {
  return STATUS_ICONS[status] ?? STATUS_ICONS.idle;
}

// Only an empty string clears the background; anything else is a URL (checked by the <img>).
function normalizeBackground(value) {
  const text = String(value ?? '').trim();
  return text || DEFAULT_BACKGROUND;
}

// localStorage only: anything without getItem/setItem (a private window, another store) counts as blocked.
function usable(storage) {
  return storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function';
}

function loadBackground(storage, key = STORAGE_KEY) {
  if (!usable(storage)) return DEFAULT_BACKGROUND;
  try {
    return normalizeBackground(storage.getItem(key));
  } catch (error) {
    console.warn('assistant-screen: no se pudo leer el fondo', error);
    return DEFAULT_BACKGROUND;
  }
}

// Returns false when the browser blocks storage; the screen still works without it.
function saveBackground(storage, value, key = STORAGE_KEY) {
  const background = normalizeBackground(value);
  if (!usable(storage)) return false;
  try {
    if (!background) storage.removeItem(key);
    else storage.setItem(key, background);
    return true;
  } catch (error) {
    console.warn('assistant-screen: no se pudo guardar el fondo', error);
    return false;
  }
}

export { STORAGE_KEY, DEFAULT_BACKGROUND, clockText, dateText, statusIcon, normalizeBackground, loadBackground, saveBackground };