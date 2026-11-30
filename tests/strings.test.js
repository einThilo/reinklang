import { test } from "node:test";
import assert from "node:assert/strict";
import { StringBank, designString, designBowed, partialFrequency, MAX_VOICES } from "../js/string-worklet.js";
import { INSTRUMENTS } from "../js/instruments.js";

globalThis.window ??= {};
const { bodyCoefficients } = await import("../js/audio.js");

const SR = 48000;
const FLAT = { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0 };
const cents = (a, b) => 1200 * Math.log2(a / b);

function render(bank, seconds) {
  const out = new Float32Array(Math.round(seconds * SR));
  const block = new Float32Array(128);
  for (let i = 0; i < out.length; i += 128) {
    bank.process(block);
    out.set(block.subarray(0, Math.min(128, out.length - i)), i);
  }
  return out;
}

// Grundfrequenz über die Autokorrelation nahe der erwarteten Periode, parabolisch verfeinert.
function measure(x, from, freq) {
  const P = SR / freq;
  const L = 4096;
  const c = lag => { let s = 0; for (let i = 0; i < L; i++) s += x[from + i] * x[from + i + lag]; return s; };
  let best = -Infinity;
  let lag = 0;
  for (let l = Math.floor(P * 0.9); l <= Math.ceil(P * 1.1); l++) {
    const v = c(l);
    if (v > best) { best = v; lag = l; }
  }
  const a = c(lag - 1), b = c(lag), d = c(lag + 1);
  return SR / (lag + 0.5 * (a - d) / (a - 2 * b + d));
}

function pluck(bank, id, freq, options = {}) {
  bank.handle({ type: "on", id, kind: "pluck", design: designString(freq, SR, options), shelf: FLAT, level: 1,
    excite: { harmonics: 6, position: 0.2, amplitude: 0.5, seed: id } });
}

test("designString: Grundton genau, auch hoch; Teiltöne harmonisch (K7.5)", () => {
  for (const freq of [41.2, 110, 440, 1318.5, 3520]) {
    const d = designString(freq, SR, { brightness: 0.5 });
    assert.ok(Math.abs(cents(partialFrequency(d, 1, SR), freq)) < 0.01, `${freq} Hz`);
  }
  const d = designString(261.6, SR, { brightness: 0.6 });
  assert.ok(Math.abs(cents(partialFrequency(d, 8, SR) / partialFrequency(d, 1, SR), 8)) < 1);
});

test("designString: auch hohe Töne erreichen ihre Abklingzeit (Schleifentiefpass nicht stärker als erlaubt) (K7.5)", () => {
  for (const freq of [261.6, 1046.5, 2093, 4186]) {
    const t60 = 4;
    const d = designString(freq, SR, { brightness: 0.6, t60 });
    const w = 2 * Math.PI * freq / SR;
    const perPass = d.g * Math.hypot((1 - d.s) + d.s * Math.cos(w), d.s * Math.sin(w));
    const seconds = -3 / (freq * Math.log10(perPass));
    assert.ok(Math.abs(seconds - t60) < 0.05, `${freq} Hz: ${seconds} s`);
    assert.ok(d.g <= 1 && d.s >= 0);
  }
});

test("Rauschstoß: gleicher Effektivwert bei jeder Tonhöhe, kleineres harmonics ist dunkler (K7.5)", () => {
  const burst = (freq, harmonics) => {
    const bank = new StringBank(SR);
    bank.handle({ type: "on", id: 1, kind: "pluck", design: designString(freq, SR), shelf: FLAT, level: 1,
      excite: { harmonics, position: 0.2, amplitude: 0.5, seed: 9 } });
    const v = bank.find(1);
    const x = Array.from({ length: v.N }, (_, i) => v.buf[(v.w - v.N + i) & 8191]);
    const energy = x.reduce((e, a) => e + a * a, 0);
    const diff = x.reduce((e, a, i) => e + (a - x[(i + v.N - 1) % v.N]) ** 2, 0);
    return { rms: Math.sqrt(energy / v.N), brightness: Math.sqrt(diff / energy) };
  };
  for (const freq of [65.4, 440, 2093]) assert.ok(Math.abs(burst(freq, 5).rms - 0.5) < 1e-6, `${freq} Hz`);
  assert.ok(burst(220, 2.5).brightness < 0.7 * burst(220, 8).brightness);
});

test("Gezupfte Stimme klingt auf der gerechneten Tonhöhe", () => {
  for (const freq of [110, 440, 1000]) {
    const bank = new StringBank(SR);
    pluck(bank, 1, freq);
    const x = render(bank, 0.4);
    assert.ok(Math.abs(cents(measure(x, 4800, freq), freq)) < 0.5, `${freq} Hz`);
  }
});

// Mehr Druck (kleinere slope) zieht den Ton je nach Höhe unterschiedlich; eine Korrektur trifft dann nur auf 3,5 Cent.
test("Streichmodell: alle Cello- und Geige-artigen stimmen auf 2 Cent, mit mehr Druck auf 3,5 Cent (K7.5)", () => {
  for (const key of Object.keys(INSTRUMENTS).filter(k => INSTRUMENTS[k].synthesis === "bowed")) {
    const tolerance = INSTRUMENTS[key].bowed.slope < 3 ? 3.5 : 2;
    const bowed = INSTRUMENTS[key].bowed;
    for (const freq of [65.4, 220, 659.3, 1000]) {
      const bank = new StringBank(SR);
      bank.handle({ type: "on", id: 1, kind: "bow", design: designBowed(freq, SR, bowed), shelf: FLAT, level: 1,
        bow: { slope: bowed.slope, velocity: bowed.velocity, attack: 0.1 } });
      const x = render(bank, 1);
      assert.ok(Math.abs(cents(measure(x, 30000, freq), freq)) < tolerance, `${key} ${freq} Hz`);
    }
  }
});

test("Saiten- und Streichinstrumente: Pegel je Ton wie bei den übrigen, Spitze unter 2 (vor Gesamtpegel 0,6 und Kompressor)", () => {
  for (const [key, inst] of Object.entries(INSTRUMENTS)) {
    if (inst.synthesis !== "string" && inst.synthesis !== "bowed") continue;
    for (const freq of [110, 440, 1500]) {
      const bank = new StringBank(SR);
      if (inst.synthesis === "string") {
        bank.handle({ type: "on", id: 1, kind: "pluck", shelf: FLAT, level: inst.level, excite: { ...inst.excite, seed: 3 },
          design: designString(freq, SR, { brightness: inst.brightness, t60: 3 }) });
      } else {
        bank.handle({ type: "on", id: 1, kind: "bow", shelf: FLAT, level: inst.level, design: designBowed(freq, SR, inst.bowed),
          bow: { slope: inst.bowed.slope, velocity: inst.bowed.velocity, attack: inst.attackTime } });
      }
      const x = render(bank, 0.6);
      const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      assert.ok(peak > 0.2 && peak < 2, `${key} ${freq} Hz: ${peak}`);
    }
  }
});

test("Streichmodell: der Korpus dämpft die Höhen (K7.5)", () => {
  const brightness = body => {
    const bank = new StringBank(SR);
    const bowed = INSTRUMENTS.streichCello.bowed;
    bank.handle({ type: "on", id: 1, kind: "bow", design: designBowed(220, SR, bowed), shelf: FLAT, level: 1, body,
      bow: { slope: bowed.slope, velocity: bowed.velocity, attack: 0.1 } });
    const x = render(bank, 0.6).subarray(SR * 0.3);
    let e = 0, d = 0;
    for (let i = 1; i < x.length; i++) { e += x[i] * x[i]; d += (x[i] - x[i - 1]) ** 2; }
    return Math.sqrt(d / e);
  };
  assert.ok(brightness(bodyCoefficients(INSTRUMENTS.streichCelloKorpus.body, SR)) < 0.8 * brightness(undefined));
});

test("StringBank: erneuter Anschlag derselben Nummer nimmt dieselbe Stimme; stop blendet aus und gibt sie frei", () => {
  const bank = new StringBank(SR);
  pluck(bank, 5, 220);
  pluck(bank, 5, 220);
  assert.equal(bank.voices.filter(v => v.active).length, 1);
  bank.handle({ type: "stop", id: 5 });
  render(bank, 0.02);
  assert.equal(bank.voices.filter(v => v.active).length, 0);
});

test("StringBank: sind alle Stimmen belegt, wird die älteste ausklingende ersetzt", () => {
  const bank = new StringBank(SR);
  for (let id = 1; id <= MAX_VOICES; id++) pluck(bank, id, 220);
  bank.handle({ type: "stop", id: 10 });
  pluck(bank, 999, 220);
  assert.equal(bank.find(10), null);
  assert.ok(bank.find(999));
  assert.ok(bank.find(1));
});
