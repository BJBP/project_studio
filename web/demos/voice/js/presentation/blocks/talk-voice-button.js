// Hands-free toggle for the Talk block: shows the real state, remembers the user's choice and
// reopens the listen on the next visit. When the browser blocks the mic/audio until a gesture,
// it shows a short hint and starts on the first tap.
// createTalkVoiceButton({ t, session, live, wakeWords, storage }) -> { button, hint, sync, startAuto, destroy }.
import { createHandsFreeMemory } from '../../application/hands-free-memory.js';

export function createTalkVoiceButton({ t, session, live, wakeWords, storage }) {
  const memory = createHandsFreeMemory({ storage });
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'blocks-button talk-voice';

  const hint = document.createElement('p');
  hint.className = 'talk-error';
  hint.setAttribute('role', 'status');
  hint.textContent = t('handsFreeTap');
  hint.hidden = true;

  let armed = false;
  let tapStart = null;
  const on = () => Boolean(session?.isHandsFree?.());

  const label = () => {
    if (!on()) return t('handsFreeOn');
    if (live.status === 'reconnecting') return t('handsFreeReconnecting');
    return t('handsFreeListening').replace('{word}', wakeWords?.state.currentName ?? 'okay nabu');
  };

  const sync = () => {
    button.setAttribute('aria-pressed', String(on()));
    button.textContent = label();
    return on();
  };

  async function tryStart() {
    await session?.startHandsFree?.();
    const started = on();
    if (started) hint.hidden = true;
    return started;
  }

  function armFirstTap() {
    if (armed) return;
    armed = true;
    hint.hidden = false;
    tapStart = async () => {
      document.removeEventListener('pointerdown', tapStart, true);
      document.removeEventListener('keydown', tapStart, true);
      armed = false;
      tapStart = null;
      await tryStart();
      sync();
    };
    document.addEventListener('pointerdown', tapStart, true);
    document.addEventListener('keydown', tapStart, true);
  }

  button.addEventListener('click', async () => {
    if (on()) {
      memory.save(false);
      session?.stopHandsFree?.();
      hint.hidden = true;
    } else {
      memory.save(true);
      if (!(await tryStart())) armFirstTap();
    }
    sync();
  });

  // On load the saved choice reopens the listen; if the browser blocks it, wait for the first tap.
  async function startAuto() {
    if (!memory.load()) return;
    if (!(await tryStart())) armFirstTap();
    sync();
  }

  function destroy() {
    if (tapStart) {
      document.removeEventListener('pointerdown', tapStart, true);
      document.removeEventListener('keydown', tapStart, true);
      tapStart = null;
    }
  }

  sync();
  return { button, hint, sync, startAuto, destroy };
}