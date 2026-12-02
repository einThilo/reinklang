import { test } from "node:test";
import assert from "node:assert/strict";
import { StringBank, designString, designBowed, bowReleaseLoss, partialFrequency, loopGain, fundamentalDecay, MAX_VOICES }
  from "../js/string-worklet.js";
import { INSTRUMENTS } from "../js/instruments.js";

globalThis.window ??= {};
const { bodyCoefficients, exciteFor, interpolateLogKeyframes } = await import("../js/audio.js");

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
    const d = designString(freq, SR, { s: 0.25 });
    assert.ok(Math.abs(cents(partialFrequency(d, 1, SR), freq)) < 0.01, `${freq} Hz`);
  }
  const d = designString(261.6, SR, { s: 0.2 });
  assert.ok(Math.abs(cents(partialFrequency(d, 8, SR) / partialFrequency(d, 1, SR), 8)) < 1);
});

test("designString: auch hohe Töne erreichen ihre Abklingzeit (Schleifentiefpass nicht stärker als erlaubt) (K7.5)", () => {
  for (const freq of [261.6, 1046.5, 2093, 4186]) {
    const t60 = 4;
    const d = designString(freq, SR, { s: 0.2, t60 });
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
        bank.handle({ type: "on", id: 1, kind: "pluck", shelf: FLAT, level: inst.level, excite: { ...exciteFor(inst.excite, freq), seed: 3 },
          design: designString(freq, SR, { s: inst.s, minDecay: inst.minDecay, t60: 3 }) });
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
    const bowed = INSTRUMENTS.akkordeon.bowed;
    bank.handle({ type: "on", id: 1, kind: "bow", design: designBowed(220, SR, bowed), shelf: FLAT, level: 1, body,
      bow: { slope: bowed.slope, velocity: bowed.velocity, attack: 0.1 } });
    const x = render(bank, 0.6).subarray(SR * 0.3);
    let e = 0, d = 0;
    for (let i = 1; i < x.length; i++) { e += x[i] * x[i]; d += (x[i] - x[i - 1]) ** 2; }
    return Math.sqrt(d / e);
  };
  assert.ok(brightness(bodyCoefficients(INSTRUMENTS.akkordeon.body, SR)) < 0.8 * brightness(undefined));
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

// K7.5 Halten: Nach `hold.after` Samples spielt die Stimme eine Periode als Wellenform weiter.
function holdPluck(bank, freq, after) {
  bank.handle({ type: "on", id: 1, kind: "pluck", shelf: FLAT, level: 1, hold: { after },
    design: designString(freq, SR, { s: 0.25, t60: 2 }),
    excite: { contact: 0.001, position: 0.12, amplitude: 0.5 } });
}
const rmsOf = (x, a, b) => Math.sqrt(x.subarray(a * SR, b * SR).reduce((s, v) => s + v * v, 0) / ((b - a) * SR));
// Anteil hoher Frequenzen: Effektivwert der zweiten Differenz im Verhältnis zum Effektivwert.
function roughness(x, a, b) {
  let e = 0, d = 0;
  for (let i = Math.round(a * SR) + 2; i < Math.round(b * SR); i++) {
    e += x[i] * x[i];
    d += (x[i] - 2 * x[i - 1] + x[i - 2]) ** 2;
  }
  return Math.sqrt(d / e);
}
// Größter Knacks: größte zweite Differenz.
function click(x, a, b) {
  let m = 0;
  for (let i = Math.round(a * SR) + 2; i < Math.round(b * SR); i++) m = Math.max(m, Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]));
  return m;
}

test("Halten: der Ton friert nach `after` ein und bleibt auf der Tonhöhe; ohne Halten klingt er ab (K7.5)", () => {
  const held = new StringBank(SR);
  holdPluck(held, 220, 0.4 * SR);
  const x = render(held, 3);
  assert.ok(Math.abs(rmsOf(x, 2.5, 3) / rmsOf(x, 1, 1.5) - 1) < 0.03);
  assert.ok(Math.abs(cents(measure(x, 2 * SR, 220), 220)) < 0.5);
  // Der Übergang ist stetig: Pegel davor und danach gleich, kein Knacks.
  const fiveP = 5 / 220;
  assert.ok(Math.abs(rmsOf(x, 0.4, 0.4 + fiveP) / rmsOf(x, 0.4 - fiveP, 0.4) - 1) < 0.03);
  assert.ok(click(x, 0.39, 0.42) < 1.2 * click(x, 0.3, 0.38));
  const free = new StringBank(SR);
  free.handle({ type: "on", id: 1, kind: "pluck", shelf: FLAT, level: 1, design: designString(220, SR, { s: 0.25, t60: 2 }),
    excite: { contact: 0.001, position: 0.12, amplitude: 0.5 } });
  const y = render(free, 3);
  assert.ok(rmsOf(y, 2.5, 3) < 0.5 * rmsOf(y, 1, 1.5));
});

test("Halten: mehrfaches Umstimmen fügt keine Höhen hinzu, Loslassen knackt nicht (K7.5)", () => {
  for (const freq of [65.4, 261.6, 1046.5]) {
    const bank = new StringBank(SR);
    holdPluck(bank, freq, 0.2 * SR);
    const before = render(bank, 0.5);
    const other = freq * 2 ** (15 / 1200);
    for (let k = 0; k < 10; k++) {
      bank.handle({ type: "tune", id: 1, design: designString(k % 2 ? freq : other, SR, { s: 0.25, t60: 2 }) });
      render(bank, 0.05);
    }
    const after = render(bank, 0.5);
    assert.ok(roughness(after, 0.2, 0.5) < 1.1 * roughness(before, 0.3, 0.5), `${freq} Hz`);
    assert.ok(Math.abs(cents(measure(after, 0.1 * SR, freq), freq)) < 0.5, `${freq} Hz Tonhöhe`);
    bank.handle({ type: "off", id: 1, g: 0.95, release: 0.4 });
    const y = render(bank, 0.6);
    assert.ok(click(y, 0, 0.05) < 1.2 * click(after, 0.3, 0.5), `${freq} Hz Loslassen`);
    assert.ok(rmsOf(y, 0.5, 0.6) < 0.01 * rmsOf(after, 0.3, 0.5), `${freq} Hz Ausklang`);
  }
});

test("Halten: Neu-Anschlag startet die Saite neu, ohne Knacks, und hält wieder (K7.5)", () => {
  const bank = new StringBank(SR);
  holdPluck(bank, 220, 0.2 * SR);
  const held = render(bank, 0.5);
  holdPluck(bank, 220, 0.2 * SR);
  const x = render(bank, 0.6);
  assert.ok(click(x, 0, 0.01) < 3 * click(held, 0.3, 0.5));
  assert.ok(Math.abs(cents(measure(x, 0.05 * SR, 220), 220)) < 0.5);
  assert.ok(rmsOf(x, 0.45, 0.6) / rmsOf(x, 0.3, 0.4) > 0.9);   // wieder gehalten
});

test("Weicher Einsatz: eine neue Stimme wird über `onset` Samples eingeblendet (K7.5)", () => {
  const start = onset => {
    const bank = new StringBank(SR);
    bank.handle({ type: "on", id: 1, kind: "pluck", shelf: FLAT, level: 1, onset, design: designString(220, SR),
      excite: { contact: 0.001, position: 0.12, amplitude: 0.5 } });
    const x = render(bank, 0.05);
    return { early: rmsOf(x, 0, 0.002), late: rmsOf(x, 0.03, 0.05) };
  };
  const soft = start(0.008 * SR);
  const hard = start(0);
  assert.ok(soft.early < 0.3 * hard.early);
  assert.ok(Math.abs(soft.late / hard.late - 1) < 0.01);
});

test("Hammer: jeder Anschlag gleich, dunkler als ein Rauschstoß, gleicher Effektivwert (K7.5)", () => {
  const loop = excite => {
    const bank = new StringBank(SR);
    bank.handle({ type: "on", id: 1, kind: "pluck", design: designString(220, SR), shelf: FLAT, level: 1, excite });
    const v = bank.find(1);
    return Array.from({ length: v.N }, (_, i) => v.buf[(v.w - v.N + i) & 8191]);
  };
  const a = loop({ contact: 0.0015, position: 0.12, amplitude: 0.5, seed: 1 });
  const b = loop({ contact: 0.0015, position: 0.12, amplitude: 0.5, seed: 2 });
  assert.deepEqual(a, b);
  const bright = x => Math.sqrt(x.reduce((e, v, i) => e + (v - x[(i + x.length - 1) % x.length]) ** 2, 0) / x.reduce((e, v) => e + v * v, 0));
  assert.ok(bright(a) < 0.5 * bright(loop({ harmonics: 8, position: 0.12, amplitude: 0.5, seed: 1 })));
  assert.ok(Math.abs(Math.sqrt(a.reduce((e, v) => e + v * v, 0) / a.length) - 0.5) < 1e-6);
});

test("Loslassen und Neu-Anschlag ändern die Schleifenverstärkung gleitend, ohne wiederkehrenden Sprung (K7.5)", () => {
  for (const freq of [65.4, 130.8, 261.6]) {
    const bank = new StringBank(SR);
    const design = designString(freq, SR, { s: 0.25, t60: 10 });
    bank.handle({ type: "on", id: 1, kind: "pluck", shelf: FLAT, level: 1, design,
      excite: { contact: 0.002, position: 0.12, amplitude: 0.5 } });
    const before = render(bank, 0.5);
    bank.handle({ type: "off", id: 1, g: loopGain(design, freq, SR, 0.4), release: 0.4 });
    const after = render(bank, 0.1);
    // Bezug: Knacks im Klingen davor; nach dem Loslassen wird es nur leiser, also darf er nicht größer werden.
    assert.ok(click(after, 0, 0.1) < 1.1 * click(before, 0.4, 0.5), `${freq} Hz Loslassen`);
  }
});

// Hohe Töne (ab etwa 500 Hz) verklingen schneller, weil das Stegfilter dort je Periode mehr dämpft.
test("Streichmodell: Loslassen hebt den Bogen ab, tiefe und mittlere Töne klingen in releaseTime aus (K7.5)", () => {
  const inst = INSTRUMENTS.akkordeon;
  for (const freq of [65.4, 261.6, 1046.5]) {
    const bank = new StringBank(SR);
    const design = designBowed(freq, SR, inst.bowed);
    bank.handle({ type: "on", id: 1, kind: "bow", design, shelf: FLAT, level: 1,
      bow: { slope: inst.bowed.slope, velocity: inst.bowed.velocity, attack: 0.1 } });
    const held = render(bank, 1);
    bank.handle({ type: "off", id: 1, bowRelease: 0.05, loss: bowReleaseLoss(design, freq, inst.releaseTime) });
    const x = render(bank, inst.releaseTime + 0.2);
    const level = rmsOf(held, 0.8, 1);
    // Nach einem Viertel noch hörbar (über −40 dB), am Ende verklungen.
    if (freq < 300) assert.ok(rmsOf(x, inst.releaseTime / 4 - 0.05, inst.releaseTime / 4) > 0.01 * level, `${freq} Hz klingt nach`);
    assert.ok(rmsOf(x, inst.releaseTime, inst.releaseTime + 0.2) < 0.005 * level, `${freq} Hz verklungen`);
  }
});


// K13: Inhalt der Schleife nach dem Anschlag (eine Schwingungsdauer) und seine Helligkeit.
function excited(excite, freq = 220) {
  const bank = new StringBank(SR);
  bank.handle({ type: "on", id: 1, kind: "pluck", design: designString(freq, SR), shelf: FLAT, level: 1, excite });
  const v = bank.find(1);
  return Array.from({ length: v.N }, (_, i) => v.buf[(v.w - v.N + i) & 8191]);
}
const brightOf = x => Math.sqrt(x.reduce((e, v, i) => e + (v - x[(i + x.length - 1) % x.length]) ** 2, 0) /
  x.reduce((e, v) => e + v * v, 0));

test("Anregung: Hammer und Rauschstoß sind Eckpunkte der neuen Form, genau wie vorher (K13)", () => {
  const hammer = { contact: 0.0015, position: 0.12, amplitude: 0.5, seed: 1 };
  assert.deepEqual(excited({ ...hammer, noise: 0, passes: 0, harmonics: 3, maxWidth: 0.5 }), excited(hammer));
  const burst = { harmonics: 4, position: 0.3, amplitude: 0.5, seed: 5 };
  const a = excited({ ...burst, contact: 0.003, noise: 1, passes: 2 });
  const b = excited(burst);
  assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 1e-6));
});

test("Anregung: Rauschanteil, Steilheit, Tiefpass und Höchstbreite wirken stufenlos (K13)", () => {
  const base = { contact: 0.0015, position: 0.12, amplitude: 0.5, seed: 1, noise: 0, passes: 0, harmonics: 4 };
  const mixes = [0, 0.3, 0.7, 1].map(noise => brightOf(excited({ ...base, noise })));
  for (let i = 1; i < mixes.length; i++) assert.ok(mixes[i] > mixes[i - 1], `Rauschanteil: ${mixes}`);
  const passes = [0, 1, 2, 4].map(p => brightOf(excited({ ...base, noise: 1, passes: p })));
  for (let i = 1; i < passes.length; i++) assert.ok(passes[i] < passes[i - 1], `Steilheit: ${passes}`);
  assert.ok(brightOf(excited({ ...base, noise: 1, passes: 2, harmonics: 2 })) <
    brightOf(excited({ ...base, noise: 1, passes: 2, harmonics: 16 })));
  // Lange Kontaktzeit: erst eine größere Höchstbreite lässt den Buckel breiter und damit dunkler werden.
  const wide = { ...base, contact: 0.01 };
  assert.ok(brightOf(excited({ ...wide, maxWidth: 1 })) < brightOf(excited({ ...wide, maxWidth: 0.25 })));
  for (const noise of [0, 0.5, 1]) {
    const x = excited({ ...base, noise, passes: 2 });
    assert.ok(Math.abs(Math.sqrt(x.reduce((e, v) => e + v * v, 0) / x.length) - 0.5) < 1e-6);
  }
});

test("designString: Mindestabklingzeit begrenzt den Schleifen-Tiefpass bei hohen Tönen (K13)", () => {
  const freq = 3000;
  const t60 = 4;
  const full = designString(freq, SR, { s: 0.5, t60, minDecay: 1 });
  assert.ok(full.s < 0.5);
  assert.ok(Math.abs(fundamentalDecay(full, SR) - t60) < 0.05);
  const free = designString(freq, SR, { s: 0.5, t60, minDecay: 0 });
  assert.equal(free.s, 0.5);
  assert.ok(fundamentalDecay(free, SR) < 0.5 * t60);
  const half = designString(freq, SR, { s: 0.5, t60, minDecay: 0.5 });
  assert.ok(half.s > full.s && half.s < 0.5);
  assert.ok(Math.abs(fundamentalDecay(half, SR) - 0.5 * t60) < 0.05);
  // Tief greift die Grenze nicht.
  assert.equal(designString(110, SR, { s: 0.5, t60, minDecay: 1 }).s, 0.5);
});

test("Karplus-Instrumente: Abklingzeit und Kontaktzeit mit zwei Punkten ähnlich wie vorher (K13)", () => {
  const near = (a, b) => Math.abs(Math.log(a / b)) < Math.log(1.35);
  const old = {
    klavier: { 100: 12, 1000: 7, 3000: 4 },
    harfe: { 100: 12, 1000: 6, 3000: 3 }
  };
  const lin = (f, k) => {
    const fs = Object.keys(k).map(Number);
    if (f <= fs[0]) return k[fs[0]];
    if (f >= fs.at(-1)) return k[fs.at(-1)];
    const i = fs.findIndex(x => x >= f) - 1;
    return k[fs[i]] + (k[fs[i + 1]] - k[fs[i]]) * (f - fs[i]) / (fs[i + 1] - fs[i]);
  };
  for (const [key, keyframes] of Object.entries(old)) {
    for (const f of [65, 130, 260, 520, 1000, 2000, 3000]) {
      assert.ok(near(interpolateLogKeyframes(f, INSTRUMENTS[key].decay), lin(f, keyframes)), `${key} ${f} Hz`);
    }
  }
  const contact = { 65: 0.003, 260: 0.0012, 1000: 0.0004, 4000: 0.00012 };
  for (const f of [65, 130, 260, 520, 1000, 2000, 4000]) {
    assert.ok(near(interpolateLogKeyframes(f, INSTRUMENTS.klavier.excite.contact), lin(f, contact)), `Kontakt ${f} Hz`);
  }
});

test("interpolateLogKeyframes: gleitet logarithmisch, außen der äußere Wert (K13)", () => {
  const k = { 100: 10, 400: 2.5 };
  assert.ok(Math.abs(interpolateLogKeyframes(200, k) - 5) < 1e-9);
  assert.equal(interpolateLogKeyframes(50, k), 10);
  assert.equal(interpolateLogKeyframes(1000, k), 2.5);
  assert.equal(exciteFor({ contact: k, noise: 0.5 }, 200).contact, interpolateLogKeyframes(200, k));
});

test("update: Streichstimme übernimmt Schleife, Pegel, Korpus, Reibung; Geschwindigkeit gleitet (K19)", () => {
  const bank = new StringBank(SR);
  const bowed = INSTRUMENTS.akkordeon.bowed;
  bank.handle({ type: "on", id: 1, kind: "bow", design: designBowed(220, SR, bowed), shelf: FLAT, level: 1,
    bow: { slope: bowed.slope, velocity: bowed.velocity, attack: 0.1 } });
  render(bank, 0.3);
  const v = bank.find(1);
  // Nicht alles auf einmal: Springen Stegdämpfung, Verlust und Bogen zugleich weit, kann die Saite am Bogen haften
  // bleiben und verstummen; im Overlay ändert sich immer nur ein Wert in kleinen Schritten.
  const changed = { ...bowed, position: 0.3, pole: 0.8, loss: 0.9 };
  const body = bodyCoefficients(INSTRUMENTS.akkordeon.body, SR);
  const shelf = { b0: 0.5, b1: 0, b2: 0, a1: 0, a2: 0 };
  bank.handle({ type: "update", id: 1, design: designBowed(220, SR, changed), level: 0.7, shelf, body,
    bow: { slope: 4, velocity: 0.3 } });
  assert.deepEqual([v.pole, v.loss, v.slope, v.level, v.b0, v.hasBody], [0.8, 0.9, 4, 0.7, 0.5, true]);
  assert.equal(v.bridgeTarget, designBowed(220, SR, changed).bridge);
  assert.deepEqual(Array.from(v.body), body);
  assert.ok(v.bow < 0.3);
  const x = render(bank, 0.3);
  assert.equal(v.bow, 0.3);
  assert.equal(v.bridge, designBowed(220, SR, changed).bridge);
  assert.ok(x.subarray(SR * 0.2).some(s => Math.abs(s) > 0.01), "klingt weiter");
  bank.handle({ type: "update", id: 99, level: 0 });   // unbekannte Stimme: nichts passiert
});

test("update: Geschwindigkeit im Einschwingen wird neues Ziel, Einschwingen endet zur selben Zeit (K19)", () => {
  const bank = new StringBank(SR);
  const bowed = INSTRUMENTS.akkordeon.bowed;
  bank.handle({ type: "on", id: 1, kind: "bow", design: designBowed(220, SR, bowed), shelf: FLAT, level: 1,
    bow: { slope: bowed.slope, velocity: 0.4, attack: 0.2 } });
  render(bank, 0.1);
  const v = bank.find(1);
  bank.handle({ type: "update", id: 1, bow: { slope: bowed.slope, velocity: 0.3 } });
  render(bank, 0.09);
  assert.ok(v.bow > 0.25 && v.bow < 0.3, String(v.bow));
  render(bank, 0.02);
  assert.equal(v.bow, 0.3);
});

test("update: gezupfte Stimme übernimmt neues s gleitend und den Pegel; eingefroren bleibt die Schleife ruhig (K19)", () => {
  const bank = new StringBank(SR);
  pluck(bank, 1, 220, { s: 0.25, t60: 4 });
  render(bank, 0.1);
  const v = bank.find(1);
  const next = designString(220, SR, { s: 0.1, t60: 4 });
  bank.handle({ type: "update", id: 1, design: next, level: 0.5 });
  assert.deepEqual([v.s, v.gTarget, v.level], [0.1, next.g, 0.5]);
  render(bank, 0.05);
  assert.equal(v.g, next.g);
  v.loopOn = false;
  bank.handle({ type: "update", id: 1, design: designString(220, SR, { s: 0.4, t60: 4 }) });
  assert.equal(v.s, 0.1);
  assert.equal(v.design.s, 0.4);
});

test("Streichmodell: neuer Bogenort gleitet über 50 ms statt zu springen, ohne Knacks (K19)", () => {
  const bowed = INSTRUMENTS.akkordeon.bowed;
  const run = glide => {
    const bank = new StringBank(SR);
    bank.handle({ type: "on", id: 1, kind: "bow", design: designBowed(220, SR, bowed), shelf: FLAT, level: 1,
      bow: { slope: bowed.slope, velocity: bowed.velocity, attack: 0.05 } });
    render(bank, 0.3);
    const v = bank.find(1);
    const next = designBowed(220, SR, { ...bowed, position: 0.3 });
    bank.handle({ type: "update", id: 1, design: next });
    if (!glide) v.bridgePos = v.bridgeTarget;
    const before = v.bridgePos;
    const x = render(bank, 0.1);
    // Größter Sprung der zweiten Differenz in den ersten 20 ms nach dem Wechsel.
    let jump = 0;
    for (let i = 2; i < SR * 0.02; i++) jump = Math.max(jump, Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]));
    return { before, after: v.bridgePos, target: next.bridge, jump };
  };
  const glide = run(true);
  assert.notEqual(glide.before, glide.target);
  assert.equal(glide.after, glide.target);
  assert.ok(glide.jump < 0.5 * run(false).jump, `${glide.jump} / ${run(false).jump}`);
});
