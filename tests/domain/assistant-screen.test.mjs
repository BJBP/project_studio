import test from "node:test";
import assert from "node:assert/strict";
import {
  clockText, dateText, statusIcon, normalizeBackground, loadBackground, saveBackground,
} from "../../web/demos/voice/js/domain/assistant-screen.js";

test("clock shows 24h time without a leading zero", () => {
  assert.equal(clockText(new Date(2026, 10, 26, 19, 42)), "19:42");
  assert.equal(clockText(new Date(2026, 10, 26, 7, 5)), "7:05");
  assert.equal(clockText(new Date(2026, 10, 26, 0, 0)), "0:00");
});

test("date is written out in Spanish, lowercase and without dots", () => {
  const text = dateText(new Date(2026, 10, 26, 19, 42));
  assert.equal(text, "jueves, 26 de noviembre");
});

test("each session status has its own icon", () => {
  assert.equal(statusIcon("idle"), "👂");
  assert.equal(statusIcon("waiting"), "👂");
  assert.equal(statusIcon("listening"), "🔴");
  assert.equal(statusIcon("thinking"), "⏳");
  assert.equal(statusIcon("speaking"), "🔊");
  assert.equal(statusIcon("reconnecting"), "🔄");
  assert.equal(statusIcon("anything-else"), "👂");
});

test("background: empty clears, text is kept trimmed", () => {
  assert.equal(normalizeBackground(undefined), "");
  assert.equal(normalizeBackground("   "), "");
  assert.equal(normalizeBackground("  https://x/y.png  "), "https://x/y.png");
});

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); },
    removeItem: (key) => { delete data[key]; },
  };
}

test("background is saved and read back", () => {
  const storage = fakeStorage();
  assert.equal(saveBackground(storage, "https://x/y.png"), true);
  assert.equal(loadBackground(storage), "https://x/y.png");
  assert.equal(saveBackground(storage, ""), true);
  assert.equal(loadBackground(storage), "");
});

test("background survives a browser that blocks storage", () => {
  const blocked = {
    getItem() { throw new Error("SecurityError"); },
    setItem() { throw new Error("QuotaExceededError"); },
  };
  assert.equal(loadBackground(blocked), "");
  assert.equal(saveBackground(blocked, "https://x/y.png"), false);
  assert.equal(loadBackground(undefined), "");
  assert.equal(saveBackground(undefined, "https://x/y.png"), false);
});