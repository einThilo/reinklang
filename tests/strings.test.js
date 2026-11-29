import { test } from "node:test";
import assert from "node:assert/strict";
import { StringBank, designString, designBowed, partialFrequency, MAX_VOICES } from "../js/string-worklet.js";
import { INSTRUMENTS } from "../js/instruments.js";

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
    excite: { softness: 0.3, position: 0.2, amplitude: 1, seed: id } });
}

test("designString: Grundton genau, auch hoch und gespreizt (K7.5)", () => {
  for (const freq of [41.2, 110, 440, 1318.5, 3520]) {
    for (const inharmonicity of [0, 0.002, 0.01]) {
      const d = designString(freq, SR, { brightness: 0.5, inharmonicity });
      assert.ok(Math.abs(cents(partialFrequency(d, 1, SR), freq)) < 0.01, `${freq} Hz, B ${inharmonicity}`);
    }
  }
});

test("designString: Teilton 8 liegt bei 8·√(1 + 64B)/√(1 + B) (K7.5)", () => {
  for (const freq of [65.4, 261.6, 523.3]) {
    for (const B of [0.002, 0.01]) {
      const d = designString(freq, SR, { brightness: 0.6, inharmonicity: B });
      const ratio = partialFrequency(d, 8, SR) / partialFrequency(d, 1, SR);
      const target = 8 * Math.sqrt(1 + 64 * B) / Math.sqrt(1 + B);
      assert.ok(Math.abs(cents(ratio, target)) < 1, `${freq} Hz, B ${B}: ${ratio}`);
    }
  }
  const harmonic = designString(261.6, SR, { brightness: 0.6 });
  assert.ok(Math.abs(cents(partialFrequency(harmonic, 8, SR) / partialFrequency(harmonic, 1, SR), 8)) < 1);
});

test("Gezupfte Stimme klingt auf der gerechneten Tonhöhe", () => {
  for (const freq of [110, 440, 1000]) {
    const bank = new StringBank(SR);
    pluck(bank, 1, freq);
    const x = render(bank, 0.4);
    assert.ok(Math.abs(cents(measure(x, 4800, freq), freq)) < 0.5, `${freq} Hz`);
  }
});

test("Streichmodell: Cello- und Geige-artig stimmen auf 2 Cent (K7.5)", () => {
  for (const key of ["streichCello", "streichGeige"]) {
    const bowed = INSTRUMENTS[key].bowed;
    for (const freq of [65.4, 220, 659.3, 1000]) {
      const bank = new StringBank(SR);
      bank.handle({ type: "on", id: 1, kind: "bow", design: designBowed(freq, SR, bowed), shelf: FLAT, level: 1,
        bow: { slope: bowed.slope, velocity: bowed.velocity, attack: 0.1 } });
      const x = render(bank, 1);
      assert.ok(Math.abs(cents(measure(x, 30000, freq), freq)) < 2, `${key} ${freq} Hz`);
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
          design: designString(freq, SR, { brightness: inst.brightness, t60: 3, inharmonicity: inst.inharmonicity ?? 0 }) });
      } else {
        bank.handle({ type: "on", id: 1, kind: "bow", shelf: FLAT, level: inst.level, design: designBowed(freq, SR, inst.bowed),
          bow: { slope: inst.bowed.slope, velocity: inst.bowed.velocity, attack: inst.attackTime } });
      }
      const x = render(bank, 0.6);
      const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      assert.ok(peak > 0.3 && peak < 2, `${key} ${freq} Hz: ${peak}`);
    }
  }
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
