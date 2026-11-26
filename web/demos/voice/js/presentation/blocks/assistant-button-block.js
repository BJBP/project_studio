// Button that opens the assistant screen: the page keeps the session, the layer draws on top.
// createAssistantButtonBlock({ live, session, t, storage, wakeWords }) -> block for the blocks engine.

import { createAssistantScreen } from '../assistant-screen.js';

// The block gets no storage: the screen reads and writes localStorage itself (private windows may block it).
export function createAssistantButtonBlock({ live, session, t, wakeWords }) {
  let screen = null;
  const wakeWord = () => wakeWords?.state?.currentName ?? 'okay nabu';

  function open() {
    if (!screen) screen = createAssistantScreen({ live, session, t, wakeWord, storage: globalThis.localStorage });
    screen.open();
  }

  return {
    id: 'assistantScreen',
    title: t('blockAssistantScreen'),
    icon: '🖥',
    defaultVisible: true,
    defaultColumn: 'side',
    optionsSchema: [],
    render(container) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'blocks-button assistant-open';
      button.textContent = `🖥 ${t('blockAssistantScreen')}`;
      button.addEventListener('click', open);
      container.append(button);
    },
    destroy() {
      screen?.close();
      screen = null;
    },
  };
}