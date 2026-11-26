// Speech recognition block: this computer's Whisper model and lending it to an edge (SSH tunnel), with the tunnel's
// live state. Reads and saves through /api/voice-link (serve_voice_link.py); polls the state every few seconds.
import { fill, h } from '../../../shared/dom.js';

const POLL_MS = 5000;
const STATE_ICON = { on: '●', connecting: '◌', error: '⚠', off: '○' };

export function createSpeechBlock({ t }) {
  let timer = null;

  async function load() {
    const reply = await fetch('/api/voice-link');
    if (!reply.ok) throw new Error(t('speechLoadError'));
    return reply.json();
  }

  function modelLabel(m) {
    return t('speechModelOption', { id: m.id, memory: (m.memory_mb / 1000).toLocaleString('es', { maximumFractionDigits: 1 }), seconds: m.seconds });
  }

  function statusLine(status) {
    return h('p', { class: `speech-status speech-${status.state}`, role: 'status' },
      `${STATE_ICON[status.state] ?? '○'} ${t(`speechState.${status.state}`)}${status.message ? ` · ${status.message}` : ''}`);
  }

  function render(container, link) {
    const edge = h('input', { type: 'radio', name: 'speech-where', value: 'edge', checked: !link.tunnel.enabled });
    const lend = h('input', { type: 'radio', name: 'speech-where', value: 'laptop', checked: link.tunnel.enabled });
    const host = h('input', { type: 'text', value: link.tunnel.host, placeholder: '192.168.1.20', 'aria-label': t('speechHost') });
    const model = h('select', { 'aria-label': t('speechModel') },
      link.models.map((m) => h('option', { value: m.id, selected: m.id === link.model }, modelLabel(m))));
    const message = h('p', { class: 'brain-note', role: 'alert' });
    const status = h('div', {}, statusLine(link.status));
    const save = h('button', { type: 'button', class: 'blocks-button' }, t('speechSave'));
    const showHost = () => { host.closest('p').hidden = !lend.checked; };
    edge.onchange = showHost;
    lend.onchange = showHost;
    save.onclick = async () => {
      save.disabled = true;
      message.textContent = t('speechSaving');
      const body = { model: model.value, tunnel: { ...link.tunnel, enabled: lend.checked, host: host.value.trim() } };
      try {
        const reply = await fetch('/api/voice-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        message.textContent = (await reply.json()).message;
      } catch {
        message.textContent = t('speechLoadError');
      }
      save.disabled = false;
    };
    fill(container,
      h('p', { class: 'brain-note' }, t('speechIntro')),
      h('fieldset', {}, h('legend', {}, t('speechWhere')),
        h('label', {}, lend, ` ${t('speechWhereLaptop')}`), h('br'),
        h('label', {}, edge, ` ${t('speechWhereEdge')}`)),
      h('p', { hidden: !link.tunnel.enabled }, h('label', {}, `${t('speechHost')} `, host)),
      h('p', {}, h('label', {}, `${t('speechModel')} `, model)),
      h('p', { class: 'brain-note' }, t('speechModelNote')),
      status, h('div', { class: 'shop-actions' }, save), message);
    clearInterval(timer);
    timer = setInterval(async () => {
      try { fill(status, statusLine((await load()).status)); } catch { /* the next poll retries */ }
    }, POLL_MS);
  }

  return {
    id: 'speech', title: t('blockSpeech'), icon: '🎙', defaultVisible: true, defaultColumn: 'side', optionsSchema: [],
    async render(container) {
      try {
        render(container, await load());
      } catch (error) {
        fill(container, h('p', { class: 'studio-error', role: 'alert' }, error.message));
      }
    },
    destroy() { clearInterval(timer); timer = null; },
  };
}
