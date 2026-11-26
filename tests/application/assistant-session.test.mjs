// Tests for the assistant session: sendText -> onAnswer + speaker.play; audio path states.
// Assist, mic and speaker are fakes; no network and no DOM.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAssistantSession } from '../../web/demos/voice/js/application/assistant-session.js';

// A controllable clock so the reconnect backoff can be tested without real waits.
function createFakeClock() {
  let now = 0;
  let seq = 1;
  const pending = new Map();
  return {
    setTimeout(fn, ms) { const id = seq; seq += 1; pending.set(id, { fn, at: now + ms }); return id; },
    clearTimeout(id) { pending.delete(id); },
    advance(ms) {
      now += ms;
      for (let guard = 0; guard < 1000; guard += 1) {
        const due = [...pending.entries()].filter(([, t]) => t.at <= now).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        pending.delete(due[0]);
        due[1].fn();
      }
    },
    pendingCount: () => pending.size,
  };
}

function createFakes() {
  const played = [];
  const statuses = [];
  const answers = [];
  const errors = [];
  let audioHandlers = null;
  let runHandlers = null;
  const assist = {
    connect: async () => {},
    startAudio(handlers) {
      audioHandlers = handlers;
      return { sendChunk() {}, end() {} };
    },
    runText(text, handlers) {
      runHandlers = handlers;
      return 1;
    },
    close() {},
  };
  const mic = { start: async () => {}, stop() {} };
  const speaker = {
    play: async (url) => { played.push(url); },
    setVolume() {},
    stop() {},
  };
  const handlers = {
    onStatus: (key) => statuses.push(key),
    onHeard: () => {},
    onAnswer: (text) => answers.push(text),
    onLevel: () => {},
    onError: (error) => errors.push(error),
  };
  return {
    assist, mic, speaker, handlers, played, statuses, answers, errors,
    getAudioHandlers: () => audioHandlers,
    getRunHandlers: () => runHandlers,
  };
}

test('sendText routes the answer to onAnswer and plays the TTS audio', async () => {
  const fakes = createFakes();
  const session = createAssistantSession(fakes);

  session.sendText('enciende el foco');
  assert.deepEqual(fakes.statuses, ['thinking']);

  fakes.getRunHandlers().onAnswer('Encendido.');
  fakes.getRunHandlers().onAudio('http://ha.local/api/tts/reply.mp3');
  fakes.getRunHandlers().onDone();
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(fakes.answers, ['Encendido.']);
  assert.deepEqual(fakes.played, ['http://ha.local/api/tts/reply.mp3']);
  assert.deepEqual(fakes.errors, []);
  assert.deepEqual(fakes.statuses, ['thinking', 'speaking', 'idle']);
});

test('sendText with empty text reports an error and does not call assist', () => {
  const fakes = createFakes();
  const session = createAssistantSession(fakes);

  session.sendText('   ');

  assert.equal(fakes.getRunHandlers(), null);
  assert.equal(fakes.errors[0]?.code, 'E_EMPTY_INPUT');
});

test('startTalking/stopTalking manage status listening -> thinking', async () => {
  const fakes = createFakes();
  const session = createAssistantSession(fakes);

  await session.startTalking();
  assert.deepEqual(fakes.statuses, ['listening']);
  session.stopTalking();
  assert.deepEqual(fakes.statuses, ['listening', 'thinking']);
});

test('hands-free waits for the wake word, answers and waits again', async () => {
  const fakes = createFakes();
  const runs = [];
  fakes.assist.startAudio = (handlers, pipelineId, options) => {
    runs.push({ handlers, options });
    return { sendChunk() {}, end() {} };
  };
  const session = createAssistantSession(fakes);

  await session.startHandsFree();
  assert.equal(runs.length, 1);
  assert.deepEqual(runs[0].options, { wakeWord: true });
  assert.equal(fakes.statuses.at(-1), 'waiting');

  runs[0].handlers.onWake();
  assert.equal(fakes.statuses.at(-1), 'listening');
  runs[0].handlers.onHeard('enciende el foco');
  runs[0].handlers.onDone();
  assert.equal(runs.length, 2, 'a new run waits for the next word');
  assert.equal(fakes.statuses.at(-1), 'waiting');

  session.startTalking(); // push-to-talk is ignored while hands-free listens
  assert.equal(runs.length, 2);
});

test('hands-free restarts after a wake word timeout and keeps listening after a real error', async () => {
  const fakes = createFakes();
  const clock = createFakeClock();
  const runs = [];
  let micStopped = 0;
  fakes.mic.stop = () => { micStopped += 1; };
  fakes.assist.startAudio = (handlers) => { runs.push(handlers); return { sendChunk() {}, end() {} }; };
  const session = createAssistantSession({ ...fakes, timers: clock });

  await session.startHandsFree();
  runs[0].onError({ code: 'wake-word-timeout', message: 'timeout' });
  runs[0].onDone();
  assert.equal(runs.length, 2);
  assert.equal(fakes.errors.length, 0);

  // A real error no longer stops the mic: it reports and schedules a reopen.
  runs[1].onError({ code: 'E_HA_DOWN', message: 'sin conexión' });
  assert.equal(fakes.errors[0].code, 'E_HA_DOWN');
  assert.equal(fakes.statuses.at(-1), 'reconnecting');
  assert.equal(micStopped, 0);
  assert.equal(runs.length, 2, 'the reopen waits for the backoff');

  clock.advance(2000); // first retry after 2 s
  assert.equal(runs.length, 3);
  assert.equal(fakes.statuses.at(-1), 'waiting');

  session.stopHandsFree(); // the user turns it off: mic stops once
  assert.equal(micStopped, 1);
  session.stopHandsFree(); // already stopped: no second mic stop
  assert.equal(micStopped, 1);
});

test('hands-free reconnect backoff grows 2s, 4s, 8s… and resets after a good run', async () => {
  const fakes = createFakes();
  const clock = createFakeClock();
  const runs = [];
  fakes.assist.startAudio = (handlers) => { runs.push(handlers); return { sendChunk() {}, end() {} }; };
  const session = createAssistantSession({ ...fakes, timers: clock });

  await session.startHandsFree();
  assert.equal(runs.length, 1);

  // Three failures in a row: the wait doubles each time (2, 4, 8).
  runs[0].onError({ code: 'E_HA_DOWN', message: 'x' });
  clock.advance(1999); assert.equal(runs.length, 1, 'not yet at 2 s');
  clock.advance(1); assert.equal(runs.length, 2, 'reopened at 2 s');

  runs[1].onError({ code: 'E_HA_DOWN', message: 'x' });
  clock.advance(3999); assert.equal(runs.length, 2, 'not yet at 4 s');
  clock.advance(1); assert.equal(runs.length, 3, 'reopened at 4 s');

  runs[2].onError({ code: 'E_HA_DOWN', message: 'x' });
  clock.advance(7999); assert.equal(runs.length, 3, 'not yet at 8 s');
  clock.advance(1); assert.equal(runs.length, 4, 'reopened at 8 s');

  // A run that reaches the wake word resets the backoff to 2 s.
  runs[3].onWake();
  runs[3].onError({ code: 'E_HA_DOWN', message: 'x' });
  clock.advance(1999); assert.equal(runs.length, 4, 'backoff reset: not yet at 2 s');
  clock.advance(1); assert.equal(runs.length, 5, 'reopened at 2 s again');

  session.stopHandsFree();
});

test('hands-free backoff caps at 30 s', async () => {
  const fakes = createFakes();
  const clock = createFakeClock();
  const runs = [];
  fakes.assist.startAudio = (handlers) => { runs.push(handlers); return { sendChunk() {}, end() {} }; };
  const session = createAssistantSession({ ...fakes, timers: clock });
  await session.startHandsFree();

  // Fail repeatedly; the wait grows 2,4,8,16,30,30…
  const waits = [];
  for (let i = 0; i < 8; i += 1) {
    const before = runs.length;
    runs[runs.length - 1].onError({ code: 'E_HA_DOWN', message: 'x' });
    // find the scheduled delay by advancing in 1 s steps until it reopens
    let elapsed = 0;
    while (runs.length === before && elapsed < 31000) { clock.advance(1000); elapsed += 1000; }
    waits.push(elapsed);
  }
  assert.deepEqual(waits.slice(0, 6), [2000, 4000, 8000, 16000, 30000, 30000]);
  session.stopHandsFree();
});

test('stopHandsFree cancels a pending reconnect', async () => {
  const fakes = createFakes();
  const clock = createFakeClock();
  const runs = [];
  fakes.assist.startAudio = (handlers) => { runs.push(handlers); return { sendChunk() {}, end() {} }; };
  const session = createAssistantSession({ ...fakes, timers: clock });

  await session.startHandsFree();
  runs[0].onError({ code: 'E_HA_DOWN', message: 'x' });
  assert.equal(clock.pendingCount(), 1, 'a reconnect is scheduled');

  session.stopHandsFree();
  assert.equal(clock.pendingCount(), 0, 'stopHandsFree cancels the timer');

  clock.advance(30000);
  assert.equal(runs.length, 1, 'no reopen after the user turned it off');
  assert.equal(fakes.statuses.at(-1), 'idle');
});
