// Assistant session: links mic, assist and speaker into one talk flow.
// createAssistantSession({ assist, mic, speaker, handlers, timers })
//   -> { startTalking, stopTalking, startHandsFree, stopHandsFree, isHandsFree, sendText, forwardChunk, setPipeline }.
// Hands-free: the mic stays open and each run waits for the wake word; after the answer a new run waits again.
// While hands-free, an error or a lost connection reopens the listen on its own with a growing wait
// (2 s, 4 s… up to 30 s, back to 2 s after a run works); only stopHandsFree() (the user) turns it off.
// handlers: { onStatus(key), onHeard(text), onAnswer(text), onLevel(db), onError({ code, message }) }.
// timers: { setTimeout, clearTimeout } overridable for tests; defaults to the global ones.

const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 30000;

export function createAssistantSession({ assist, mic, speaker, handlers = {}, timers } = {}) {
  if (!assist || !mic || !speaker) {
    throw new TypeError('createAssistantSession: assist, mic y speaker son obligatorios');
  }
  const clock = timers || {
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id) => globalThis.clearTimeout(id),
  };
  let audio = null;
  let status = 'idle';
  let speaking = false;
  let pipelineId = null; // which AI answers; null = HA's preferred assistant
  let handsFree = false;
  let retryTimer = null;
  let retryDelay = RETRY_BASE_MS;
  const restStatus = () => (handsFree ? 'waiting' : 'idle');

  function setStatus(next) {
    status = next;
    handlers.onStatus?.(next);
  }

  function reportError(error) {
    const normalized = normalizeError(error);
    setStatus('idle');
    handlers.onError?.(normalized);
  }

  // A hands-free run failed (error or lost connection): tell the UI and reopen the listen after a wait.
  function handleHandsFreeError(error) {
    audio = null;
    if (!handsFree) { reportError(error); return; }
    reportError(error);
    scheduleReopen();
  }

  function scheduleReopen() {
    if (!handsFree || retryTimer != null) return;
    const wait = retryDelay;
    retryDelay = Math.min(retryDelay * 2, RETRY_MAX_MS);
    setStatus('reconnecting');
    retryTimer = clock.setTimeout(() => {
      retryTimer = null;
      if (handsFree) openWakeRun();
    }, wait);
  }

  function pipelineHandlers() {
    return {
      onHeard: (text) => {
        setStatus('thinking');
        handlers.onHeard?.(text);
      },
      onAnswer: (text) => handlers.onAnswer?.(text),
      onAudio: (url) => {
        speaking = true;
        setStatus('speaking');
        speaker.play(url).then(finishSpeaking, reportError);
      },
      onDone: () => {
        if (!speaking) setStatus(restStatus());
      },
      onError: reportError,
    };
  }

  function finishSpeaking() {
    speaking = false;
    setStatus(restStatus());
  }

  async function startTalking() {
    if (audio || handsFree) return; // hands-free already listens
    setStatus('listening');
    try {
      audio = assist.startAudio(pipelineHandlers(), pipelineId);
    } catch (error) {
      reportError(error);
      return;
    }
    try {
      await mic.start();
    } catch (error) {
      try { audio?.end?.(); } catch (endError) { console.warn('assistant-session: no se pudo cerrar el pipeline de audio', endError); }
      audio = null;
      reportError(error);
    }
  }

  function stopTalking() {
    if (handsFree) return;
    mic.stop();
    if (!audio) return;
    audio.end();
    audio = null;
    if (status === 'listening') setStatus('thinking');
  }

  function forwardChunk(int16) {
    audio?.sendChunk(int16);
  }

  function sendText(text) {
    const clean = String(text ?? '').trim();
    if (!clean) {
      handlers.onError?.({ code: 'E_EMPTY_INPUT', message: 'Escribe una orden primero.' });
      return;
    }
    setStatus('thinking');
    try {
      assist.runText(clean, pipelineHandlers(), pipelineId);
    } catch (error) {
      reportError(error);
    }
  }

  // HA ends each run itself (silence after the order); a timeout while waiting for the word just restarts it.
  function openWakeRun() {
    const base = pipelineHandlers();
    try {
      audio = assist.startAudio({
        ...base,
        onWake: () => { retryDelay = RETRY_BASE_MS; setStatus('listening'); },
        onDone: () => { audio = null; base.onDone(); if (handsFree) openWakeRun(); },
        onError: (error) => {
          if (WAKE_TIMEOUTS.has(error?.code)) return; // run-end follows and opens the next run
          handleHandsFreeError(error);
        },
      }, pipelineId, { wakeWord: true });
      if (!speaking) setStatus('waiting');
    } catch (error) {
      handleHandsFreeError(error);
    }
  }

  async function startHandsFree() {
    if (handsFree) return;
    handsFree = true;
    retryDelay = RETRY_BASE_MS;
    openWakeRun();
    try {
      await mic.start();
    } catch (error) {
      stopHandsFree();
      reportError(error);
    }
  }

  function stopHandsFree() {
    if (!handsFree) return;
    handsFree = false;
    if (retryTimer != null) { clock.clearTimeout(retryTimer); retryTimer = null; }
    retryDelay = RETRY_BASE_MS;
    mic.stop();
    const open = audio;
    audio = null;
    try { open?.end(); } catch (error) { console.warn('assistant-session: no se pudo cerrar la escucha', error); }
    setStatus('idle');
  }

  const setPipeline = (id) => { pipelineId = id || null; };

  const isHandsFree = () => handsFree;

  return { startTalking, stopTalking, startHandsFree, stopHandsFree, isHandsFree, sendText, forwardChunk, setPipeline };
}

const WAKE_TIMEOUTS = new Set(['wake-word-timeout', 'timeout']);

function normalizeError(error) {
  if (error && typeof error === 'object' && error.code) return error;
  return { code: 'E_ASSIST', message: error?.message || 'Falló el asistente. ¿Está arrancado el stack?' };
}