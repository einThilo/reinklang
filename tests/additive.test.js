import { test } from "node:test";
import assert from "node:assert/strict";
import { AdditiveBank } from "../js/additive-worklet.js";

const SR = 48000;

// Rendert `blocks` Blöcke zu 128 Samples und gibt alle Samples zurück.
function render(bank, blocks) {
  const all = [];
  for (let b = 0; b < blocks; b++) {
    const out = new Float32Array(128);
    bank.render(out);
    all.push(...out);
  }
  return all;
}

function bankWithVoice({ frequency = 1000, ratios = [1], amps = [0.5] } = {}) {
  const bank = new AdditiveBank(SR);
  bank.handle({ type: "create", id: 1, frequency, ratios, amps });
  return bank;
}

const peak = samples => Math.max(...samples.map(Math.abs));

test("K7.3 Sinusbank: stumm vor dem Anschlag, danach ein Sinus mit der richtigen Frequenz und Stärke", () => {
  const bank = bankWithVoice();
  assert.equal(peak(render(bank, 4)), 0);

  bank.handle({ type: "on", id: 1, attack: 0.001, decay: 1, sustain: 1 });
  const samples = render(bank, 48);                     // 6144 Samples = 0,128 s
  let crossings = 0;
  for (let i = 1; i < samples.length; i++) if ((samples[i - 1] < 0) !== (samples[i] < 0)) crossings++;
  assert.ok(Math.abs(crossings - 2 * 1000 * 0.128) <= 2);
  assert.ok(Math.abs(peak(samples.slice(1000)) - 0.5) < 0.01);
});

test("K7.3 Sinusbank: Teiltöne addieren sich nach Verhältnis und Stärke", () => {
  const bank = bankWithVoice({ frequency: 100, ratios: [1, 3], amps: [1, 0.5] });
  bank.handle({ type: "on", id: 1, attack: 0.0001, decay: 1, sustain: 1 });
  const samples = render(bank, 10);
  // Bei einem Viertel der Periode: sin(π/2) + 0,5·sin(3π/2) = 0,5
  const quarter = SR / 100 / 4;
  assert.ok(Math.abs(samples[quarter] - 0.5) < 0.01);
});

test("K7.3 Sinusbank: Hüllkurve linear an, exponentiell ab, Ausklang bis Stille", () => {
  const bank = bankWithVoice();
  const v = bank.voices.get(1);
  bank.handle({ type: "on", id: 1, attack: 0.01, decay: 0.1, sustain: 0.1 });

  render(bank, 2);                                       // 256 von 480 Samples Anschlag
  assert.ok(Math.abs(v.gain - 256 / 480) < 1e-3);
  render(bank, 2);
  assert.equal(v.stage, "decay");
  render(bank, 40);
  assert.equal(v.stage, "sustain");
  assert.ok(Math.abs(v.gain - 0.1) < 1e-6);

  bank.handle({ type: "off", id: 1, release: 0.05 });   // 2400 Samples
  render(bank, 10);
  assert.ok(v.gain < 0.1 && v.gain > 0.001);
  render(bank, 10);
  assert.equal(v.stage, "idle");
  assert.equal(peak(render(bank, 2)), 0);
});

test("K7.3 Sinusbank: Neu-Anschlag im Ausklang beginnt bei der aktuellen Lautstärke", () => {
  const bank = bankWithVoice();
  const v = bank.voices.get(1);
  bank.handle({ type: "on", id: 1, attack: 0.001, decay: 0.1, sustain: 1 });
  render(bank, 4);
  bank.handle({ type: "off", id: 1, release: 0.5 });
  render(bank, 20);
  const before = v.gain;

  bank.handle({ type: "on", id: 1, attack: 0.01, decay: 0.1, sustain: 1 });
  render(bank, 1);
  assert.ok(v.gain > before);
  assert.ok(Math.abs(v.gain - (before + (1 - before) * 128 / 480)) < 1e-3);
});

test("K7.3 Sinusbank: Umstimmen gleitet zur neuen Frequenz; stop entfernt die Stimme", () => {
  const bank = bankWithVoice();
  bank.handle({ type: "on", id: 1, attack: 0.001, decay: 1, sustain: 1 });
  bank.handle({ type: "frequency", id: 1, frequency: 1100 });
  render(bank, 1);
  const v = bank.voices.get(1);
  assert.ok(v.frequency > 1000 && v.frequency < 1100);
  render(bank, 40);
  assert.ok(Math.abs(v.frequency - 1100) < 0.01);

  bank.handle({ type: "stop", id: 1 });
  assert.equal(bank.voices.size, 0);
  assert.equal(bank.list.length, 0);
  assert.equal(peak(render(bank, 1)), 0);
});

test("K7.3 Sinusbank: render zählt klingende Stimmen und berechnete Teiltöne", () => {
  const bank = bankWithVoice({ frequency: 1000, ratios: [1, 2, 30], amps: [1, 1, 1] });
  bank.handle({ type: "create", id: 2, frequency: 500, ratios: [1], amps: [1] });
  bank.render(new Float32Array(128));
  assert.deepEqual(bank.counted, { voices: 0, partials: 0 });
  bank.handle({ type: "on", id: 1, attack: 0.01, decay: 1, sustain: 1 });
  bank.render(new Float32Array(128));
  assert.deepEqual(bank.counted, { voices: 1, partials: 2 });   // 30 kHz entfällt
});

test("K7.3 Sinusbank: Teiltöne über der halben Abtastrate werden übersprungen", () => {
  const bank = bankWithVoice({ frequency: 10000, ratios: [1, 3], amps: [0, 1] });
  bank.handle({ type: "on", id: 1, attack: 0.0001, decay: 1, sustain: 1 });
  assert.equal(peak(render(bank, 4)), 0);
});
