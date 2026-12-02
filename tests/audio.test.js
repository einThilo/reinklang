import { test } from "node:test";
import assert from "node:assert/strict";

// Attrappe für den AudioContext: Knoten merken sich ihre Aufrufe, die Zeit wird von Hand gestellt.
function param() {
  const calls = [];
  const record = name => (...args) => calls.push([name, ...args]);
  return {
    value: 0,
    calls,
    setValueAtTime: record("setValueAtTime"),
    linearRampToValueAtTime: record("linearRampToValueAtTime"),
    exponentialRampToValueAtTime: record("exponentialRampToValueAtTime"),
    setTargetAtTime: record("setTargetAtTime"),
    cancelScheduledValues: record("cancelScheduledValues")
  };
}

function node(extra = {}) {
  const self = { connectedTo: [], connect: target => self.connectedTo.push(target), disconnect: () => { self.connectedTo = []; }, ...extra };
  return self;
}

class FakeAudioContext {
  constructor() {
    this.currentTime = 0;
    this.sampleRate = 48000;
    this.state = "running";
    this.destination = node();
  }
  createGain() { return node({ gain: param() }); }
  createOscillator() {
    const osc = node({ frequency: param(), wave: null, started: null, stopped: null });
    osc.setPeriodicWave = wave => { osc.wave = wave; };
    osc.start = t => { osc.started = t; };
    osc.stop = t => { osc.stopped = t; };
    return osc;
  }
  createDynamicsCompressor() {
    return node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() });
  }
  createPeriodicWave() { return {}; }
  createBiquadFilter() { return node({ type: "lowpass", frequency: param(), Q: param(), gain: param() }); }
  suspend() { this.state = "suspended"; }
  resume() { this.state = "running"; }
}
globalThis.window = { AudioContext: FakeAudioContext };

const { AudioEngine, harmonicAmplitudes, preferPlayback, wavePeak, applyBass, bassShelf, lowShelfCoefficients,
  biquadMagnitude, bodyCoefficients, interpolateKeyframes, interpolateLogKeyframes, exciteSpectrum } = await import("../js/audio.js");
const { INSTRUMENTS } = await import("../js/instruments.js");

test("preferPlayback: setzt die Audio-Sitzung auf playback, wo es sie gibt (Z13)", () => {
  const nav = { audioSession: { type: "auto" } };
  preferPlayback(nav);
  assert.equal(nav.audioSession.type, "playback");
  assert.doesNotThrow(() => preferPlayback({}));
  assert.doesNotThrow(() => preferPlayback(undefined));
});

test("harmonicAmplitudes: Teiltöne über der halben Abtastrate entfallen", () => {
  const amplitudes = harmonicAmplitudes(INSTRUMENTS.piano, 5000, 24000);
  assert.ok(amplitudes[1] > 0);
  assert.ok(amplitudes[4] > 0);
  assert.equal(amplitudes[5], 0);
  assert.equal(amplitudes[6], 0);
});

// Engine mit von Hand ausgelösten Zeitgebern: `run()` führt alle fälligen aus.
function makeEngine(instrument = "piano") {
  const engine = new AudioEngine(instrument);
  const timers = [];
  engine.schedule = fn => timers.push(fn);
  engine.run = () => { for (const fn of timers.splice(0)) fn(); };
  return engine;
}

test("noteOn legt eine Stimme an; noteOff lässt sie ausklingen, danach wird sie beendet", () => {
  const engine = makeEngine();
  engine.noteOn(60, 261);
  const voice = engine.voiceAt(60);
  assert.notEqual(voice.osc.started, null);
  assert.equal(voice.osc.frequency.value, 261);

  engine.ctx.currentTime = 2;
  engine.noteOff(60);
  assert.deepEqual(voice.gain.gain.calls.at(-1), ["exponentialRampToValueAtTime", 0.001, 2 + INSTRUMENTS.piano.releaseTime]);
  assert.equal(engine.voiceAt(60), voice);       // bleibt während des Ausklangs auf seinem Platz
  assert.equal(voice.osc.stopped, null);

  engine.ctx.currentTime = 2 + INSTRUMENTS.piano.releaseTime + 0.05;
  engine.run();
  assert.notEqual(voice.osc.stopped, null);
  assert.equal(engine.voices.has(60), false);
});

test("Drücken während des Ausklangs schlägt dieselbe Stimme neu an, ab ihrer aktuellen Lautstärke", () => {
  const engine = makeEngine();
  engine.noteOn(60, 261);
  const voice = engine.voiceAt(60);
  engine.ctx.currentTime = 1;
  engine.noteOff(60);

  engine.ctx.currentTime = 1.3;
  engine.noteOn(60, 261);
  assert.equal(engine.voiceAt(60), voice);
  const start = voice.envelope.startGain;
  assert.ok(start > 0.001 && start < INSTRUMENTS.piano.sustainGain);
  assert.deepEqual(voice.gain.gain.calls.slice(-3)[0], ["exponentialRampToValueAtTime", start, 1.3]);
  assert.deepEqual(voice.gain.gain.calls.at(-2), ["linearRampToValueAtTime", 1, 1.3 + INSTRUMENTS.piano.attackTime]);

  // Der Zeitgeber des ersten Loslassens beendet die neu angeschlagene Stimme nicht.
  engine.ctx.currentTime = 3;
  engine.run();
  assert.equal(voice.osc.stopped, null);
  assert.equal(engine.voiceAt(60), voice);
});

test("Erneut losgelassen nach Neu-Anschlag: beendet erst nach dem zweiten Ausklang", () => {
  const engine = makeEngine();
  engine.noteOn(60, 261);
  engine.ctx.currentTime = 1;
  engine.noteOff(60);
  engine.ctx.currentTime = 1.3;
  engine.noteOn(60, 261);
  engine.ctx.currentTime = 1.5;
  engine.noteOff(60);
  const voice = engine.voiceAt(60);

  engine.ctx.currentTime = 1.85;                 // nach dem ersten, vor dem zweiten Ausklangsende
  engine.run();
  assert.equal(voice.osc.stopped, null);
  engine.ctx.currentTime = 1.5 + INSTRUMENTS.piano.releaseTime;
  engine.run();
  assert.notEqual(voice.osc.stopped, null);
  assert.equal(engine.voices.has(60), false);
});

test("Instrument im Ausklang gewechselt: neue Stimme, der alte Ausklang läuft zu Ende", () => {
  const engine = makeEngine();
  engine.noteOn(60, 261);
  const old = engine.voiceAt(60);
  engine.ctx.currentTime = 1;
  engine.noteOff(60);
  engine.setInstrument("pad");

  engine.ctx.currentTime = 1.3;
  engine.noteOn(60, 261);
  const fresh = engine.voiceAt(60);
  assert.notEqual(fresh, old);
  assert.equal(fresh.instrumentKey, "pad");
  assert.equal(old.osc.stopped, null);

  engine.ctx.currentTime = 1 + INSTRUMENTS.piano.releaseTime + 0.05;
  engine.run();
  assert.notEqual(old.osc.stopped, null);
  assert.equal(fresh.osc.stopped, null);
  assert.equal(engine.voiceAt(60), fresh);
});

test("Instrumentwechsel lässt klingende Stimmen unverändert; Neu-Anschlag und Ausklang mit ihrem Instrument", () => {
  const engine = makeEngine();
  engine.noteOn(60, 261);
  const voice = engine.voiceAt(60);
  const callsBefore = voice.gain.gain.calls.length;

  engine.ctx.currentTime = 0.5;
  engine.setInstrument("pad");
  assert.equal(voice.gain.gain.calls.length, callsBefore);

  engine.noteOn(60, 261);
  assert.equal(engine.voiceAt(60), voice);
  assert.equal(voice.envelope.attackTime, INSTRUMENTS.piano.attackTime);

  engine.ctx.currentTime = 1;
  engine.noteOff(60);
  assert.equal(voice.releaseEnd, 1 + INSTRUMENTS.piano.releaseTime);
});

test("Haltestimme und Spielstimme einer Taste sind getrennt", () => {
  const engine = makeEngine();
  engine.noteOn(60, 261, "halte");
  engine.setInstrument("pad");
  engine.noteOn(60, 261, "spiel");
  const halte = engine.voiceAt(60, "halte");
  const spiel = engine.voiceAt(60, "spiel");
  assert.notEqual(halte, spiel);
  assert.equal(halte.instrumentKey, "piano");
  assert.equal(spiel.instrumentKey, "pad");

  engine.ctx.currentTime = 1;
  engine.noteOff(60, "spiel");
  assert.equal(halte.releaseEnd, null);
  engine.ctx.currentTime = 3;
  engine.run();
  assert.equal(engine.voiceAt(60, "spiel"), undefined);
  assert.equal(engine.voiceAt(60, "halte"), halte);
});

test("promoteSpiel: die Spielstimme wird Haltestimme, die bisherige Haltestimme klingt aus (K6 Regel 7)", () => {
  const engine = makeEngine();
  engine.noteOn(60, 261, "halte");
  engine.noteOn(60, 261, "spiel");
  const halte = engine.voiceAt(60, "halte");
  const spiel = engine.voiceAt(60, "spiel");

  engine.ctx.currentTime = 1;
  engine.promoteSpiel(60);
  assert.equal(engine.voiceAt(60, "halte"), spiel);
  assert.equal(engine.voiceAt(60, "spiel"), undefined);
  assert.equal(halte.releaseEnd, 1 + INSTRUMENTS.piano.releaseTime);

  engine.ctx.currentTime = 3;
  engine.run();
  assert.notEqual(halte.osc.stopped, null);
  assert.equal(spiel.osc.stopped, null);
  assert.equal(engine.voiceAt(60, "halte"), spiel);
});

test("Umstimmen erfasst klingende Stimmen beider Plätze", () => {
  const engine = makeEngine();
  engine.noteOn(60, 261, "halte");
  engine.noteOn(60, 261, "spiel");
  engine.retuneAllVoices(() => 264);
  assert.equal(engine.voiceAt(60, "halte").baseFrequency, 264);
  assert.equal(engine.voiceAt(60, "spiel").baseFrequency, 264);
});

test("Wellenform: innerhalb eines Halbtons wiederverwendet, bei anderer Tonhöhe derselben Taste neu berechnet (K5)", () => {
  const engine = makeEngine();
  const waveOf = frequency => {
    engine.noteOn(60, frequency);
    const wave = engine.voiceAt(60).osc.wave;
    engine.noteOff(60);
    engine.ctx.currentTime += 2;               // Ausklang vorbei: nächstes Drücken legt eine neue Stimme an
    engine.run();
    return wave;
  };

  const at261 = waveOf(261.63);
  assert.equal(waveOf(261.63), at261);
  assert.equal(waveOf(264), at261);          // rein gestimmt, wenige Cent daneben
  assert.notEqual(waveOf(130.81), at261);    // Stimmton 220 statt 440: eine Oktave tiefer
});

test("S19: silence blendet aus, beendet alle Stimmen und hält den Klang an; ensureStarted setzt fort", () => {
  const engine = makeEngine();
  engine.noteOn(60, 261);
  engine.noteOn(64, 329, "spiel");
  const voices = [engine.voiceAt(60), engine.voiceAt(64, "spiel")];

  engine.silence();
  assert.deepEqual(engine.master.gain.calls.at(-1), ["linearRampToValueAtTime", 0, 0.05]);
  engine.run();

  assert.ok(voices.every(voice => voice.finished && voice.osc.stopped !== null));
  assert.equal(engine.voiceAt(60), undefined);
  assert.equal(engine.ctx.state, "suspended");
  assert.equal(engine.master.gain.value, 0.6);

  engine.ensureStarted();
  assert.equal(engine.ctx.state, "running");
});

test("S19: ein Anschlag vor dem Anhalten bricht silence ab", () => {
  const engine = makeEngine();
  engine.noteOn(60, 261);
  engine.silence();
  engine.noteOn(62, 293);
  engine.run();
  assert.equal(engine.ctx.state, "running");
  assert.ok(engine.voiceAt(62));
  assert.deepEqual(engine.master.gain.calls.at(-1), ["setValueAtTime", 0.6, 0]);
});

// --- K8 ---
test("K8: doppelter Pegel mit hartem Begrenzer ab −12 dB", () => {
  const engine = new AudioEngine("piano");
  engine.ensureStarted();
  assert.equal(engine.master.gain.value, 0.6);
  assert.equal(engine.limiter.threshold.value, -12);
});

// --- K7.1 ---
// Gleich starke Teiltöne 1–20, damit die Gewichtung direkt ablesbar ist.
function flat() {
  const a = new Float32Array(21);
  for (let k = 1; k <= 20; k++) a[k] = 1 / k;
  return a;
}

test("K7.1 Bass: tiefer Ton mit schwächerem Grundton und stärkeren Obertönen, gleiche Spitze", () => {
  const plain = flat();
  const bass = applyBass(flat(), 65.4);
  assert.ok(bass[1] / bass[5] < plain[1] / plain[5] / 2);
  assert.ok(bass[10] / bass[1] > plain[10] / plain[1] * 5);
  assert.ok(Math.abs(wavePeak(bass) - wavePeak(plain)) < 1e-3);
});

test("K7.1 Bass: Töne ab 300 Hz bleiben unverändert", () => {
  const plain = flat();
  const bass = applyBass(flat(), 300);
  for (let k = 1; k < plain.length; k++) assert.equal(bass[k], plain[k]);
});

test("K7.1 Bass: gilt für alle Instrumente", () => {
  for (const instrument of Object.values(INSTRUMENTS).filter(i => i.partialSeries)) {
    const a = harmonicAmplitudes(instrument, 65.4, 24000);
    assert.ok(Math.abs(a[1]) < Math.max(...Array.from(a.slice(2)).map(Math.abs)));
  }
});

test("K7.1: Anschlag beginnt erst nach der Berechnung der Wellenform (sonst springt die Lautstärke)", () => {
  const engine = makeEngine("piano");
  engine.ensureStarted();
  const getWave = engine.getWave.bind(engine);
  // Nur eine neu berechnete Wellenform kostet Zeit.
  engine.getWave = (...args) => {
    const before = engine.waves.size;
    const wave = getWave(...args);
    if (engine.waves.size > before) engine.ctx.currentTime += 0.05;
    return wave;
  };

  engine.noteOn(36, 65.4);
  const voice = engine.voiceAt(36);
  assert.equal(voice.envelope.startTime, 0.05);
  assert.deepEqual(voice.gain.gain.calls.find(c => c[0] === "linearRampToValueAtTime").at(-1), 0.05 + INSTRUMENTS.piano.attackTime);
});

test("harmonicAmplitudes: Sägezahn hat alle Teiltöne mit 1/k, Rechteck nur ungerade (K7.5)", () => {
  const saw = { partialSeries: [{ type: "sawtooth", fromPartial: 1, untilPartial: 1, gainKeyframes: { 0: 1 }, falloffKeyframes: { 0: 0 } }] };
  const square = { partialSeries: [{ type: "square", fromPartial: 1, untilPartial: 1, gainKeyframes: { 0: 1 }, falloffKeyframes: { 0: 0 } }] };
  const a = harmonicAmplitudes(saw, 1000, 24000);
  assert.ok(Math.abs(a[2] - 0.5) < 1e-6 && Math.abs(a[3] - 1 / 3) < 1e-6);
  const b = harmonicAmplitudes(square, 1000, 24000);
  assert.equal(b[2], 0);
  assert.ok(Math.abs(b[3] - 1 / 3) < 1e-6);
});

test("bodyCoefficients: Resonanz um gainDb angehoben, weit über dem Tiefpass gedämpft (K7.5)", () => {
  const body = { lowpass: 2500, resonance: 220, gainDb: 6, q: 1.5 };
  const c = bodyCoefficients(body, 48000);
  const at = (o, f) => biquadMagnitude({ b0: c[o], b1: c[o + 1], b2: c[o + 2], a1: c[o + 3], a2: c[o + 4] }, f, 48000);
  assert.ok(Math.abs(20 * Math.log10(at(5, 220)) - 6) < 0.01);
  assert.ok(Math.abs(at(5, 8000) - 1) < 0.01);
  assert.ok(Math.abs(at(0, 50) - 1) < 0.01);
  assert.ok(at(0, 10000) < 0.1);
});

test("lowShelfCoefficients: tief um gainDb abgesenkt, hoch unverändert", () => {
  const c = lowShelfCoefficients(250, -12, 48000);
  assert.ok(Math.abs(20 * Math.log10(biquadMagnitude(c, 10, 48000)) + 12) < 0.1);
  assert.ok(Math.abs(20 * Math.log10(biquadMagnitude(c, 8000, 48000))) < 0.1);
});

test("bassShelf: ab 300 Hz nichts, darunter Absenkung wie bassWeight und Ausgleich > 1 (K7.5)", () => {
  assert.deepEqual(bassShelf(300, 48000), { gainDb: 0, makeup: 1 });
  const low = bassShelf(65, 48000);
  assert.ok(Math.abs(low.gainDb - 20 * Math.log10((65 / 200) / 3)) < 1e-9);
  assert.ok(low.makeup > 1);
  assert.ok(bassShelf(150, 48000).gainDb > low.gainDb);
  // Ein Spektrum mit weniger Obertönen verliert mehr durch die Absenkung und braucht mehr Ausgleich.
  const soft = bassShelf(65, 48000, k => 1 / (1 + (k / 3) ** 2));
  assert.equal(soft.gainDb, low.gainDb);
  assert.ok(soft.makeup > low.makeup);
});

test("Subtraktiv: Oszillator durch Tiefpass, Filterverlauf in Vielfachen der Grundfrequenz (K7.5)", () => {
  const engine = makeEngine("synth");
  engine.noteOn(60, 400);
  const voice = engine.voiceAt(60);
  const filter = voice.osc.connectedTo[0];
  assert.equal(filter.type, "lowpass");
  assert.equal(filter.connectedTo[0], voice.gain);
  const f = INSTRUMENTS.synth.filter;
  assert.deepEqual(filter.frequency.calls.find(c => c[0] === "setValueAtTime"), ["setValueAtTime", f.start * 400, 0]);
  assert.deepEqual(filter.frequency.calls.at(-1).slice(0, 3), ["setTargetAtTime", f.sustain * 400, f.attack]);
});

test("FM: je Paar Träger und Modulator; Umstimmen bewegt beide und die Auslenkung (K7.5)", () => {
  const engine = makeEngine("pianoFm");
  engine.noteOn(60, 400);
  const voice = engine.voiceAt(60);
  assert.equal(voice.oscs.length, 2 * INSTRUMENTS.pianoFm.pairs.length);
  engine.ctx.currentTime = 1;
  engine.retuneAllVoices(() => 500);
  const targets = voice.followers.map(({ param }) => param.calls.at(-1));
  assert.ok(targets.every(c => c[0] === "setTargetAtTime" && c[2] === 1));
  assert.deepEqual(voice.followers.map(f => f.param.calls.at(-1)[1]), voice.followers.map(f => 500 * f.ratio));
  // Neu-Anschlag: die Modulationsstärke beginnt beim aktuellen Wert (kein setValueAtTime).
  const index = voice.curves[0].param;
  const before = index.calls.filter(c => c[0] === "setValueAtTime").length;
  engine.noteOn(60, 500);
  assert.equal(index.calls.filter(c => c[0] === "setValueAtTime").length, before);
  engine.ctx.currentTime = 2;
  engine.noteOff(60);
  engine.ctx.currentTime = 5;
  engine.run();
  assert.ok(voice.oscs.every(o => o.stopped !== null));
});

test("FM: tiefe Töne bekommen das Kuhschwanzfilter, hohe nicht (K7.5)", () => {
  const engine = makeEngine("glocke");
  engine.noteOn(40, 82);
  engine.noteOn(70, 466);
  const low = engine.voiceAt(40).oscs[0].connectedTo[0].connectedTo[0];
  assert.equal(low.type, "lowshelf");
  assert.equal(engine.voiceAt(70).oscs[0].connectedTo[0].connectedTo[0], engine.voiceAt(70).gain);
});

test("Saitenmodell: Stimmen laufen über Nachrichten ans Worklet, gesammelt bis es geladen ist (K7.5)", () => {
  const engine = makeEngine("harfe");
  engine.noteOn(60, 261.6);
  const voice = engine.voiceAt(60);
  assert.equal(voice.worklet, true);
  const on = engine.stringQueue.at(-1);
  assert.equal(on.type, "on");
  assert.equal(on.kind, "pluck");
  assert.equal(on.id, voice.id);
  assert.ok(on.design.N > 100 && on.excite.harmonics === INSTRUMENTS.harfe.excite.harmonics);

  engine.retuneAllVoices(() => 262);
  assert.deepEqual([engine.stringQueue.at(-1).type, engine.stringQueue.at(-1).id], ["tune", voice.id]);

  engine.ctx.currentTime = 1;
  engine.noteOff(60);
  const off = engine.stringQueue.at(-1);
  assert.equal(off.type, "off");
  assert.ok(off.g < on.design.g);
  assert.equal(voice.releaseEnd, 1 + INSTRUMENTS.harfe.releaseTime);

  engine.ctx.currentTime = 1 + INSTRUMENTS.harfe.releaseTime + 0.1;
  engine.run();
  assert.deepEqual(engine.stringQueue.at(-1), { type: "stop", id: voice.id });
  assert.equal(engine.voices.has(60), false);
});

test("Streichmodell: Anschlag mit Bogen, Loslassen hebt den Bogen ab (K7.5)", () => {
  const engine = makeEngine("akkordeon");
  engine.noteOn(48, 130.8);
  const on = engine.stringQueue.at(-1);
  assert.equal(on.kind, "bow");
  assert.equal(on.bow.attack, INSTRUMENTS.akkordeon.attackTime);
  engine.noteOff(48);
  const off = engine.stringQueue.at(-1);
  assert.ok(off.loss > INSTRUMENTS.akkordeon.bowed.loss && off.loss < 1);   // Ausklang länger als der Klang dämpft
  assert.equal(on.body.length, 10);
});

test("Streichmodell: Bassgewichtung aus dem Instrument, 1 schaltet aus (K17)", () => {
  const engine = makeEngine("akkordeon");
  engine.noteOn(36, 65.4);
  const usual = engine.stringQueue.at(-1);
  assert.deepEqual(usual.shelf, lowShelfCoefficients(250, bassShelf(65.4, 48000).gainDb, 48000));
  engine.instruments = { ...INSTRUMENTS, test: { ...INSTRUMENTS.akkordeon, bass: { boost: 1, from: 300 } } };
  engine.setInstrument("test");
  engine.noteOn(38, 73.4);
  const off = engine.stringQueue.at(-1);
  assert.deepEqual(off.shelf, lowShelfCoefficients(250, 0, 48000));
  assert.equal(off.level, INSTRUMENTS.akkordeon.level);
});

test("FM: Startzeit erst nach dem Anlegen der Knoten, Modulationsstärke bei kurzem Anschlag sofort auf dem Gipfel (K7.5)", () => {
  const engine = makeEngine("pianoFm");
  engine.ensureStarted();
  // Das Anlegen der Knoten kostet Zeit: Jeder Oszillator rückt die Uhr um 4 ms vor.
  const create = engine.ctx.createOscillator.bind(engine.ctx);
  engine.ctx.createOscillator = () => { engine.ctx.currentTime += 0.004; return create(); };
  engine.noteOn(60, 400);
  const voice = engine.voiceAt(60);
  const t = engine.ctx.currentTime;
  assert.equal(voice.envelope.startTime, t);
  const gainTimes = voice.gain.gain.calls.filter(c => c[0] !== "cancelScheduledValues").map(c => c.at(-1));
  assert.ok(gainTimes.every(time => time >= t), `Lautstärke vor ${t} geplant: ${gainTimes}`);
  const pair = INSTRUMENTS.pianoFm.pairs[0];
  const index = voice.curves[0];
  const set = index.param.calls.filter(c => c[0] === "setValueAtTime");
  assert.deepEqual(set.at(-1), ["setValueAtTime", pair.index.peak * index.scale, t]);
});

test("Saitenmodell mit Haltepegel: Anschlag schickt Haltezeitpunkt, Loslassen die Ausklangzeit (K7.5)", () => {
  const engine = makeEngine("harfe");
  engine.instruments = { ...INSTRUMENTS, test: { ...INSTRUMENTS.harfe, holdDb: -12, onsetTime: 0.008,
    excite: { contact: { 100: 0.002, 1000: 0.0004 }, position: 0.12, amplitude: 0.5 } } };
  engine.setInstrument("test");
  engine.noteOn(60, 261.6);
  const on = engine.stringQueue.at(-1);
  const t60 = interpolateLogKeyframes(261.6, INSTRUMENTS.harfe.decay);
  assert.ok(Math.abs(on.hold.after - t60 * 12 / 60 * 48000) < 2);
  assert.equal(on.onset, Math.round(0.008 * 48000));
  assert.ok(Math.abs(on.excite.contact - interpolateLogKeyframes(261.6, { 100: 0.002, 1000: 0.0004 })) < 1e-12);
  engine.retuneAllVoices(() => 270);
  assert.equal(engine.stringQueue.at(-1).design.freq, 270);
  engine.noteOff(60);
  assert.equal(engine.stringQueue.at(-1).release, INSTRUMENTS.harfe.releaseTime);
  // Ohne Haltepegel bleibt alles wie bisher.
  engine.instruments.ohneHalten = { ...INSTRUMENTS.harfe, holdDb: undefined };
  engine.setInstrument("ohneHalten");
  engine.noteOn(62, 293.7);
  assert.equal(engine.stringQueue.at(-1).hold, undefined);
});

test("bassShelf: Stärke 1 schaltet aus, „ab Grundton“ verschiebt die Grenze (K13)", () => {
  assert.deepEqual(bassShelf(65, 48000, undefined, { boost: 1, from: 300 }), { gainDb: 0, makeup: 1 });
  assert.equal(bassShelf(400, 48000).gainDb, 0);
  assert.ok(bassShelf(400, 48000, undefined, { boost: 3, from: 600 }).gainDb < 0);
  assert.ok(bassShelf(65, 48000, undefined, { boost: 6, from: 300 }).gainDb < bassShelf(65, 48000).gainDb);
});

test("exciteSpectrum: Mischung liegt zwischen Buckel und Rauschen, Durchgänge machen dunkler (K13)", () => {
  const f = 220;
  const hammer = { contact: 0.0015, noise: 0, passes: 0 };
  const tilt = s => s(10) / s(1);
  const mixed = tilt(exciteSpectrum({ ...hammer, noise: 0.5 }, f));
  assert.ok(mixed > tilt(exciteSpectrum(hammer, f)) && mixed < tilt(exciteSpectrum({ ...hammer, noise: 1 }, f)));
  assert.ok(tilt(exciteSpectrum({ ...hammer, noise: 1, passes: 4, harmonics: 4 }, f)) <
    tilt(exciteSpectrum({ ...hammer, noise: 1, passes: 1, harmonics: 4 }, f)));
});

test("exciteSpectrum: Hammer als Hann-Stoß, flach bei kleinen x, Nullstelle bei x = 2 (K7.5)", () => {
  const f = 100;
  const s = exciteSpectrum({ contact: 0.002 }, f);   // x = k · 0,2
  assert.ok(Math.abs(s(0.001) - 1) < 1e-3);
  assert.ok(Math.abs(s(5) - 0.5) < 1e-9);            // x = 1
  assert.ok(s(10) < 1e-9);                           // x = 2
});

test("Geänderte Instrumente: neue Werte ab dem nächsten Anschlag, Schleife neu gerechnet (K13)", () => {
  const engine = makeEngine("klavier");
  engine.noteOn(60, 261.6);
  const before = engine.stringQueue.at(-1);
  engine.noteOff(60);
  engine.setInstrumentEdits({ klavier: { ...INSTRUMENTS.klavier, s: 0.1, level: 0.5, holdDb: 0 } });
  engine.noteOn(62, 261.6);
  const after = engine.stringQueue.at(-1);
  assert.equal(after.design.s, 0.1);
  assert.notEqual(after.design.s, before.design.s);
  assert.ok(after.level < before.level);
  assert.equal(Math.abs(after.hold.after), 0);
  engine.setInstrumentEdits({ klavier: { ...INSTRUMENTS.klavier, holdDb: null } });
  engine.noteOn(64, 329.6);
  assert.equal(engine.stringQueue.at(-1).hold, undefined);
  engine.setInstrumentEdits({});
  assert.equal(engine.instruments.klavier, INSTRUMENTS.klavier);
});

const { designString } = await import("../js/string-worklet.js");

test("K19: Regler wirken auf klingende Streichstimmen, nicht auf losgelassene und nicht auf andere Instrumente", () => {
  const engine = makeEngine("akkordeon");
  const akk = INSTRUMENTS.akkordeon;
  engine.noteOn(48, 130.8);
  engine.noteOn(50, 146.8);
  engine.noteOff(50);
  const id = engine.voiceAt(48).id;
  const before = engine.stringQueue.length;
  engine.setInstrumentEdits({ klavier: { ...INSTRUMENTS.klavier, s: 0.1 } });
  assert.equal(engine.stringQueue.length, before);
  const edited = { ...akk, level: 0.4, bowed: { ...akk.bowed, pole: 0.8, slope: 5, velocity: 0.5 },
    body: { ...akk.body, lowpass: 1000 } };
  engine.setInstrumentEdits({ akkordeon: edited });
  const sent = engine.stringQueue.slice(before);
  assert.equal(sent.length, 1);
  const msg = sent[0];
  assert.deepEqual([msg.type, msg.id, msg.design.pole, msg.bow.slope, msg.bow.velocity],
    ["update", id, 0.8, 5, 0.5]);
  assert.deepEqual(msg.body, bodyCoefficients(edited.body, 48000));
  assert.ok(Math.abs(msg.level - 0.4 * bassShelf(130.8, 48000).makeup) < 1e-12);
  // Umstimmen nutzt danach die neue Schleife.
  engine.retuneAllVoices(() => 131);
  assert.equal(engine.stringQueue.at(-1).design.pole, 0.8);
});

test("K19: beim Saitenmodell wirken s, Pegel und Bass sofort, die Abklingzeit bleibt die vom Anschlag", () => {
  const engine = makeEngine("klavier");
  const kl = INSTRUMENTS.klavier;
  const f = 261.6;
  engine.noteOn(60, f);
  engine.setInstrumentEdits({ klavier: { ...kl, s: 0.1, level: 0.5, decay: { 65: 1, 4000: 0.5 },
    bass: { boost: 1, from: 300 } } });
  const msg = engine.stringQueue.at(-1);
  const expected = designString(f, 48000, { s: 0.1, minDecay: kl.minDecay, t60: interpolateLogKeyframes(f, kl.decay) });
  assert.equal(msg.type, "update");
  assert.equal(msg.design.s, expected.s);
  assert.equal(msg.design.g, expected.g);
  assert.equal(msg.level, 0.5);
  assert.deepEqual(msg.shelf, lowShelfCoefficients(250, 0, 48000));
  engine.retuneAllVoices(() => 262);
  assert.equal(engine.stringQueue.at(-1).design.g,
    designString(262, 48000, { s: 0.1, minDecay: kl.minDecay, t60: interpolateLogKeyframes(262, kl.decay) }).g);
  // Ein neuer Anschlag nimmt alles aus dem geänderten Instrument.
  engine.noteOn(60, 262);
  assert.equal(engine.stringQueue.at(-1).design.g,
    designString(262, 48000, { s: 0.1, minDecay: kl.minDecay, t60: interpolateLogKeyframes(262, { 65: 1, 4000: 0.5 }) }).g);
});
