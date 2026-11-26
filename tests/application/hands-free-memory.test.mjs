// Tests for the hands-free memory: the user's choice is saved and read back.
// A fake storage stands in for localStorage; no DOM.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandsFreeMemory } from '../../web/demos/voice/js/application/hands-free-memory.js';

function createFakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
    _data: data,
  };
}

test('save(true) then load() returns true; save(false) returns false', () => {
  const storage = createFakeStorage();
  const memory = createHandsFreeMemory({ storage });

  assert.equal(memory.load(), false, 'nothing saved yet');
  memory.save(true);
  assert.equal(memory.load(), true);
  memory.save(false);
  assert.equal(memory.load(), false);
});

test('a stored «1» is read as on, anything else as off', () => {
  const on = createHandsFreeMemory({ storage: createFakeStorage({ 'studio.voice.handsFree': '1' }) });
  const off = createHandsFreeMemory({ storage: createFakeStorage({ 'studio.voice.handsFree': '0' }) });
  assert.equal(on.load(), true);
  assert.equal(off.load(), false);
});

test('a custom key is honoured', () => {
  const storage = createFakeStorage();
  const memory = createHandsFreeMemory({ storage, key: 'custom.key' });
  memory.save(true);
  assert.equal(storage.getItem('custom.key'), '1');
  assert.equal(memory.load(), true);
});

test('a storage that throws does not break load or save', () => {
  const broken = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
  };
  const memory = createHandsFreeMemory({ storage: broken });
  assert.equal(memory.load(), false);
  assert.doesNotThrow(() => memory.save(true));
});

test('missing storage is tolerated', () => {
  const memory = createHandsFreeMemory({});
  assert.equal(memory.load(), false);
  assert.doesNotThrow(() => memory.save(true));
});