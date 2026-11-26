// Full-screen «assistant» panel: clock, date, subtitles and the status circle.
// createAssistantScreen({ live, session, t, storage }) -> { open, close, destroy }.
// It is a layer inside the same page: ✕ or Esc closes it, ⤢ asks the browser for fullscreen.

import { clockText, dateText, statusIcon, loadBackground, saveBackground } from '../domain/assistant-screen.js';

const SUBTITLE_MS = 8000;
const TICK_MS = 1000;
const ICONS = { settings: '⚙', expand: '⤢', close: '✕' };
const STATUS_KEYS = {
  idle: 'statusIdle', waiting: 'statusWaiting', listening: 'statusListening',
  thinking: 'statusThinking', speaking: 'statusSpeaking', reconnecting: 'statusReconnecting',
};

export function createAssistantScreen({ live, session, t, storage, wakeWord } = {}) {
  let root = null;
  let tickTimer = null;
  let subtitleTimer = null;
  let wakeLock = null;
  let unsubscribe = null;
  let lastHeard = '';
  let lastAnswer = '';
  const word = () => wakeWord?.() ?? live.wakeWord ?? 'okay nabu';

  function build() {
    const layer = document.createElement('div');
    layer.className = 'assistant-screen';
    layer.hidden = true;
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.setAttribute('aria-label', t('assistantScreenTitle'));

    const backdrop = document.createElement('img');
    backdrop.className = 'assistant-backdrop';
    backdrop.alt = '';
    backdrop.hidden = true;

    const bar = document.createElement('div');
    bar.className = 'assistant-bar';
    const settings = iconButton(ICONS.settings, t('assistantBackground'), () => settingsDialog(layer));
    const expand = iconButton(ICONS.expand, t('assistantExpand'), () => toggleFullscreen(layer));
    const closeButton = iconButton(ICONS.close, t('assistantClose'), () => close());
    bar.append(settings, expand, closeButton);

    const clock = document.createElement('p');
    clock.className = 'assistant-clock';
    const date = document.createElement('p');
    date.className = 'assistant-date';
    const heard = document.createElement('p');
    heard.className = 'assistant-subtitle assistant-subtitle-heard';
    const answer = document.createElement('p');
    answer.className = 'assistant-subtitle assistant-subtitle-answer';
    const circle = document.createElement('div');
    circle.className = 'assistant-circle';
    circle.dataset.state = 'idle';
    const icon = document.createElement('span');
    icon.className = 'assistant-circle-icon';
    icon.setAttribute('aria-hidden', 'true');
    circle.append(icon);
    const hint = document.createElement('p');
    hint.className = 'assistant-hint';
    const error = document.createElement('p');
    error.className = 'assistant-error';
    error.setAttribute('role', 'alert');
    error.hidden = true;

    layer.append(backdrop, bar, clock, date, heard, answer, circle, hint, error);
    return { layer, backdrop, clock, date, heard, answer, circle, icon, hint, error };
  }

  function iconButton(icon, label, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'assistant-icon-button';
    button.textContent = icon;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.addEventListener('click', onClick);
    return button;
  }

  function paintClock(parts) {
    const now = new Date();
    parts.clock.textContent = clockText(now);
    parts.date.textContent = dateText(now);
  }

  function paintStatus(parts) {
    const status = live.status ?? 'idle';
    parts.circle.dataset.state = status;
    parts.icon.textContent = statusIcon(status);
    // The status text may itself carry {word} (e.g. "Esperando «{word}»…"): fill it too.
    const state = t(STATUS_KEYS[status] ?? 'statusIdle').replace('{word}', word());
    parts.hint.textContent = t('assistantHint')
      .replace('{word}', word())
      .replace('{status}', state);
  }

  function paintSubtitles(parts) {
    const messages = live.messages ?? [];
    const last = (role) => [...messages].reverse().find((message) => message.role === role)?.text ?? '';
    const heard = last('user');
    const answer = last('assistant');
    if (heard && heard !== lastHeard) { lastHeard = heard; restartSubtitleTimer(parts); }
    if (answer && answer !== lastAnswer) { lastAnswer = answer; restartSubtitleTimer(parts); }
    parts.heard.textContent = heard ? `«${heard}»` : '';
    parts.answer.textContent = answer;
    parts.error.hidden = !live.error;
    parts.error.textContent = live.error ?? '';
  }

  function restartSubtitleTimer(parts) {
    if (subtitleTimer != null) clearTimeout(subtitleTimer);
    parts.layer.classList.add('has-subtitles');
    subtitleTimer = setTimeout(() => {
      parts.layer.classList.remove('has-subtitles');
      subtitleTimer = null;
    }, SUBTITLE_MS);
  }

  function render() {
    if (!root) return;
    paintClock(root);
    paintStatus(root);
    paintSubtitles(root);
  }

  function open() {
    if (root) return;
    root = build();
    document.body.append(root.layer);
    root.layer.hidden = false;
    applyBackground(root.layer, loadBackground(storage));
    render();
    unsubscribe = live.subscribe(render);
    tickTimer = setInterval(render, TICK_MS);
    document.addEventListener('keydown', onKey);
    requestWakeLock();
    session?.startHandsFree?.();
  }

  function close() {
    if (!root) return;
    unsubscribe?.();
    unsubscribe = null;
    clearInterval(tickTimer);
    tickTimer = null;
    if (subtitleTimer != null) clearTimeout(subtitleTimer);
    subtitleTimer = null;
    document.removeEventListener('keydown', onKey);
    releaseWakeLock();
    exitFullscreen();
    root.layer.remove();
    root = null;
  }

  function onKey(event) {
    if (event.key === 'Escape') close();
  }

  async function toggleFullscreen(layer) {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await layer.requestFullscreen?.();
    } catch (error) {
      console.warn('assistant-screen: sin pantalla completa', error);
    }
  }

  function exitFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  // Keeps the screen on while it is open; browsers without the API just do nothing.
  async function requestWakeLock() {
    try {
      wakeLock = await navigator.wakeLock?.request?.('screen') ?? null;
    } catch (error) {
      console.warn('assistant-screen: sin bloqueo de pantalla', error);
    }
  }

  function releaseWakeLock() {
    try { wakeLock?.release?.(); } catch (error) { console.warn('assistant-screen: no se pudo soltar el bloqueo', error); }
    wakeLock = null;
  }

  function settingsDialog(layer) {
    const dialog = document.createElement('div');
    dialog.className = 'assistant-settings';
    const title = document.createElement('h2');
    title.textContent = t('assistantBackground');
    const label = document.createElement('label');
    label.className = 'assistant-settings-label';
    label.textContent = t('assistantBackgroundHelp');
    const input = document.createElement('input');
    input.type = 'url';
    input.className = 'assistant-settings-input';
    input.placeholder = 'https://…';
    input.value = loadBackground(storage);
    const row = document.createElement('div');
    row.className = 'assistant-settings-row';
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'blocks-button';
    save.textContent = t('assistantSave');
    save.addEventListener('click', () => {
      saveBackground(storage, input.value);
      applyBackground(layer, loadBackground(storage));
      dialog.remove();
    });
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'blocks-button';
    cancel.textContent = t('assistantCancel');
    cancel.addEventListener('click', () => dialog.remove());
    row.append(save, cancel);
    label.append(input);
    dialog.append(title, label, row);
    layer.append(dialog);
    input.focus();
  }

  function applyBackground(layer, url) {
    const backdrop = layer.querySelector('.assistant-backdrop');
    if (!backdrop) return;
    backdrop.hidden = !url;
    backdrop.src = url || '';
  }

  function destroy() {
    close();
  }

  return { open, close, destroy };
}