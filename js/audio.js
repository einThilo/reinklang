import { INSTRUMENTS } from "./instruments.js";
import { designString, designBowed, loopGain, bowReleaseLoss, fundamentalDecay } from "./string-worklet.js";

const STRING_WORKLET_URL = new URL("./string-worklet.js", import.meta.url);
const WORKLET_KINDS = { string: "pluck", bowed: "bow" };

const MAX_HARMONIC = 128;
const MIN_GAIN = 0.001;
// K7.5: Verläufe mit kürzerem Anschlag (Sekunden) springen direkt auf ihren Gipfel.
const SHORT_ATTACK = 0.01;
// K8: doppelter Pegel gegenüber früher (0,3), damit es am Handy lauter ist; der Kompressor fängt ihn ab.
const MASTER_GAIN = 0.6;

// Größter Ausschlag einer Welle aus Sinus-Teiltönen (Index = Nummer des Teiltons), über eine Periode abgetastet.
export function wavePeak(amplitudes, samples = 1024) {
  let peak = 0;
  for (let i = 0; i < samples; i++) {
    const phase = (2 * Math.PI * i) / samples;
    let v = 0;
    for (let k = 1; k < amplitudes.length; k++) if (amplitudes[k]) v += amplitudes[k] * Math.sin(k * phase);
    peak = Math.max(peak, Math.abs(v));
  }
  return peak;
}

// K7.1 Bass: Handylautsprecher geben unter etwa 200–300 Hz kaum etwas wieder, der Grundton tiefer Töne verbraucht
// dort aber den meisten Spielraum. Bei Tönen unter 300 Hz werden Teiltöne unter 200 Hz geschwächt (linear mit der
// Frequenz) und Teiltöne von 300 bis 2000 Hz verstärkt, bis Faktor BASS_MAX_BOOST bei 65 Hz Grundfrequenz; zwischen
// 200 und 300 Hz stufenlos. Danach wird die Welle auf ihre bisherige Spitze gebracht. Das Ohr ergänzt den Grundton.
// K13: Beim Saitenmodell je Instrument einstellbar: `boost` (Faktor bei 65 Hz) und `from` (ab diesem Grundton);
// die untere Grenze wandert mit `from` (zwei Drittel davon).
const BASS_FROM = 300;
const BASS_UNTIL = 2000;
const BASS_MAX_BOOST = 3;
export const BASS_DEFAULT = { boost: BASS_MAX_BOOST, from: BASS_FROM };

function bassWeight(freq, baseFreq, { boost: maxBoost = BASS_MAX_BOOST, from = BASS_FROM } = {}) {
  const low = from * 2 / 3;
  const boost = Math.max(1, Math.min(maxBoost,
    1 + (maxBoost - 1) * Math.log2(from / baseFreq) / Math.log2(from / 65)));
  if (freq < low) return freq / low;
  if (freq < from) return 1 + (boost - 1) * (freq - low) / (from - low);
  if (freq <= BASS_UNTIL) return boost;
  return 1;
}

export function applyBass(amplitudes, baseFreq) {
  if (baseFreq >= BASS_FROM) return amplitudes;
  const before = wavePeak(amplitudes);
  for (let k = 1; k < amplitudes.length; k++) amplitudes[k] *= bassWeight(k * baseFreq, baseFreq);
  const after = wavePeak(amplitudes);
  if (after > 0) for (let k = 1; k < amplitudes.length; k++) amplitudes[k] *= before / after;
  return amplitudes;
}

// K7.5: Für Verfahren ohne berechnete Wellenform (FM, Saitenmodell) wird die Bassgewichtung mit einem Kuhschwanzfilter
// (lowshelf, wie BiquadFilterNode) bei SHELF_FREQ genähert: Es senkt den Grundton gegenüber 300–2000 Hz um dasselbe
// Verhältnis wie `bassWeight`. `makeup` gleicht den Verlust aus, gemessen als Effektivwert an einem Spektrum
// (Stärke je Teilton k), sonst 1/k. Das Saitenmodell gibt das Spektrum seines Rauschstoßes an.
const SHELF_FREQ = 250;

export function bassShelf(baseFreq, sampleRate, spectrum = k => 1 / k, bass = BASS_DEFAULT) {
  if (baseFreq >= bass.from || bass.boost <= 1) return { gainDb: 0, makeup: 1 };
  const ratio = bassWeight(baseFreq, baseFreq, bass) / bassWeight(bass.from, baseFreq, bass);
  const gainDb = 20 * Math.log10(ratio);
  const c = lowShelfCoefficients(SHELF_FREQ, gainDb, sampleRate);
  let before = 0;
  let after = 0;
  for (let k = 1; k <= 40 && k * baseFreq < sampleRate / 2; k++) {
    const a = spectrum(k);
    before += a * a;
    after += (a * biquadMagnitude(c, k * baseFreq, sampleRate)) ** 2;
  }
  return { gainDb, makeup: Math.sqrt(before / after) };
}

// Kuhschwanzfilter nach R. Bristow-Johnson (Audio EQ Cookbook) mit S = 1, wie in der Web-Audio-Norm.
// Ergebnis normiert auf a0 = 1: y = b0 x + b1 x1 + b2 x2 − a1 y1 − a2 y2.
export function lowShelfCoefficients(freq, gainDb, sampleRate) {
  const A = Math.pow(10, gainDb / 40);
  const w0 = 2 * Math.PI * freq / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / 2 * Math.SQRT2;
  const sq = 2 * Math.sqrt(A) * alpha;
  const a0 = (A + 1) + (A - 1) * cos + sq;
  return {
    b0: A * ((A + 1) - (A - 1) * cos + sq) / a0,
    b1: 2 * A * ((A - 1) - (A + 1) * cos) / a0,
    b2: A * ((A + 1) - (A - 1) * cos - sq) / a0,
    a1: -2 * ((A - 1) + (A + 1) * cos) / a0,
    a2: ((A + 1) + (A - 1) * cos - sq) / a0
  };
}

// Tiefpass und Glocke (peaking) nach demselben Kochbuch, für den Korpus des Streichmodells.
export function lowpassCoefficients(freq, q, sampleRate) {
  const w0 = 2 * Math.PI * freq / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return { b0: (1 - cos) / 2 / a0, b1: (1 - cos) / a0, b2: (1 - cos) / 2 / a0, a1: -2 * cos / a0, a2: (1 - alpha) / a0 };
}

export function peakingCoefficients(freq, q, gainDb, sampleRate) {
  const A = Math.pow(10, gainDb / 40);
  const w0 = 2 * Math.PI * freq / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha / A;
  return { b0: (1 + alpha * A) / a0, b1: -2 * cos / a0, b2: (1 - alpha * A) / a0, a1: -2 * cos / a0, a2: (1 - alpha / A) / a0 };
}

// K7.5 Korpus des Streichmodells: ein Tiefpass und eine Resonanz in festen Hz, als zehn Zahlen fürs Worklet.
// `body`: { lowpass, resonance, gainDb, q }.
export function bodyCoefficients(body, sampleRate) {
  const order = c => [c.b0, c.b1, c.b2, c.a1, c.a2];
  return [
    ...order(lowpassCoefficients(body.lowpass, Math.SQRT1_2, sampleRate)),
    ...order(peakingCoefficients(body.resonance, body.q, body.gainDb, sampleRate))
  ];
}

export function biquadMagnitude(c, freq, sampleRate) {
  const w = 2 * Math.PI * freq / sampleRate;
  const re = (z1, z2) => [Math.cos(w) * z1 + Math.cos(2 * w) * z2, -(Math.sin(w) * z1 + Math.sin(2 * w) * z2)];
  const [nr, ni] = re(c.b1, c.b2);
  const [dr, di] = re(c.a1, c.a2);
  return Math.hypot(c.b0 + nr, ni) / Math.hypot(1 + dr, di);
}

export function interpolateKeyframes(freq, keyframes) {
  const freqs = Object.keys(keyframes).map(Number).sort((a, b) => a - b);

  if (freqs.length === 0) return 0;
  if (freq <= freqs[0]) return keyframes[freqs[0]];
  if (freq >= freqs[freqs.length - 1]) return keyframes[freqs[freqs.length - 1]];

  for (let i = 0; i < freqs.length - 1; i++) {
    if (freq >= freqs[i] && freq <= freqs[i + 1]) {
      const low = freqs[i];
      const high = freqs[i + 1];
      const ratio = (freq - low) / (high - low);
      return keyframes[low] + (keyframes[high] - keyframes[low]) * ratio;
    }
  }

  return 0;
}

// Stärken der harmonischen Teiltöne eines Tons (Index = Nummer des Teiltons, 0 bleibt leer).
// Sinus-Reihen tragen je Teilton einen Wert bei; Dreieck-Reihen werden in ihre eigenen
// ungeraden Teiltöne zerlegt (Stärke 8/π²/k², Vorzeichen wechselnd).
export function harmonicAmplitudes(instrument, baseFreq, nyquist) {
  const amplitudes = new Float32Array(MAX_HARMONIC + 1);
  const add = (harmonic, amplitude) => {
    if (harmonic <= MAX_HARMONIC && harmonic * baseFreq < nyquist) amplitudes[harmonic] += amplitude;
  };

  for (const series of instrument.partialSeries) {
    const maxGain = interpolateKeyframes(baseFreq, series.gainKeyframes);
    const falloff = interpolateKeyframes(baseFreq, series.falloffKeyframes);

    for (let p = series.fromPartial; p <= series.untilPartial; p++) {
      const partialGain = maxGain * Math.pow(1 - falloff, p - series.fromPartial);

      if (series.type === "triangle") {
        for (let k = 1; p * k <= MAX_HARMONIC; k += 2) {
          const sign = ((k - 1) / 2) % 2 === 0 ? 1 : -1;
          add(p * k, partialGain * sign * 8 / (Math.PI * Math.PI * k * k));
        }
      } else if (series.type === "sawtooth" || series.type === "square") {
        // K7.5: Sägezahn (alle Teiltöne) und Rechteck (ungerade), je mit Stärke 1/k, als Quelle für subtraktiv.
        const step = series.type === "square" ? 2 : 1;
        for (let k = 1; p * k <= MAX_HARMONIC; k += step) add(p * k, partialGain / k);
      } else {
        add(p, partialGain);
      }
    }
  }

  return applyBass(amplitudes, baseFreq);
}

// Lautstärke einer Stimme zum Zeitpunkt t, berechnet aus dem geplanten Verlauf:
// linearer Anschlag auf 1, dann exponentielles Abklingen auf die Haltelautstärke;
// nach dem Loslassen exponentieller Ausklang auf MIN_GAIN.
// Der Wert wird nicht aus dem Browser gelesen, weil der gelesene Wert der Klangberechnung nachläuft.
function gainAt(voice, t) {
  const env = voice.envelope;
  if (!env) return MIN_GAIN;

  if (env.release) {
    const r = env.release;
    if (t <= r.startTime) return r.startGain;
    if (t >= r.endTime) return MIN_GAIN;
    return r.startGain * Math.pow(MIN_GAIN / r.startGain, (t - r.startTime) / (r.endTime - r.startTime));
  }

  const sinceStart = t - env.startTime;
  if (sinceStart <= 0) return env.startGain;
  if (sinceStart < env.attackTime) {
    return env.startGain + (1 - env.startGain) * sinceStart / env.attackTime;
  }
  const sinceAttack = sinceStart - env.attackTime;
  if (sinceAttack < env.decayTime) return Math.pow(env.sustainGain, sinceAttack / env.decayTime);
  return env.sustainGain;
}

// Löscht die ab t geplanten Verläufe und legt die Lautstärke `current` als Startpunkt bei t fest.
// Das Löschen entfernt auch einen gerade laufenden Verlauf ganz; die Lautstärke fiele dann bis t auf
// den Wert davor zurück (hörbar als Knacken). Deshalb wird er bis t neu geplant: Ein Verlauf vom
// letzten Stützpunkt zum berechneten Wert bei t folgt genau der bisherigen Kurve.
function anchorGain(voice, current, t) {
  const g = voice.gain.gain;
  const env = voice.envelope;

  g.cancelScheduledValues(t);
  if (!env) {
    g.setValueAtTime(current, t);
  } else if (!env.release && t - env.startTime < env.attackTime) {
    g.linearRampToValueAtTime(current, t);
  } else {
    g.exponentialRampToValueAtTime(current, t);
  }
}

// K13: Wert einer Frequenzliste, zwischen den Punkten gleitend auf logarithmischer Skala (Frequenz und Wert), außerhalb
// der äußere Wert. Für Werte, die über die Tonhöhe auf das Vielfache wachsen oder schrumpfen (Abklingzeit, Kontaktzeit).
export function interpolateLogKeyframes(freq, keyframes) {
  const freqs = Object.keys(keyframes).map(Number).sort((a, b) => a - b);
  if (freqs.length === 0) return 0;
  if (freq <= freqs[0]) return keyframes[freqs[0]];
  if (freq >= freqs.at(-1)) return keyframes[freqs.at(-1)];
  const i = freqs.findIndex(f => f >= freq) - 1;
  const [low, high] = [freqs[i], freqs[i + 1]];
  const ratio = Math.log(freq / low) / Math.log(high / low);
  const [a, b] = [keyframes[low], keyframes[high]];
  if (a <= 0 || b <= 0) return a + (b - a) * ratio;
  return a * Math.pow(b / a, ratio);
}

// Anregung des Saitenmodells für eine Frequenz: eine Kontaktzeit als Frequenzliste wird zur Zahl (K13).
export function exciteFor(excite, freq) {
  const { contact, ...rest } = excite;
  if (contact && typeof contact === "object") return { ...rest, contact: interpolateLogKeyframes(freq, contact) };
  return contact === undefined ? rest : { ...rest, contact };
}

// Stärke je Teilton k der Anregung, für den Bassausgleich. Buckel (Hann-Stoß der Breite T, höchstens `maxWidth`
// Schwingungsdauern): |sinc(x) / (1 − x²)|, x = k·f·T. Rauschen: flach. Gemischt wie im Worklet (beide auf denselben
// Effektivwert), dann der Tiefpass, je Durchgang etwa 1 / √(1 + (k / harmonics)²). Der Kammfilter fehlt.
// Ohne `noise` und `passes` wie im Worklet: Hammer bei `contact`, sonst Rauschstoß mit zwei Durchgängen.
export function exciteSpectrum(excite, freq, sampleRate = 48000) {
  const contact = excite.contact ?? 0;
  const mix = excite.noise ?? (contact > 0 ? 0 : 1);
  const passes = excite.passes ?? (contact > 0 ? 0 : 2);
  const h = excite.harmonics ?? 8;
  const T = Math.max(2 / sampleRate, Math.min(contact, (excite.maxWidth ?? 0.5) / freq));
  const bump = k => {
    const x = k * freq * T;
    if (Math.abs(x - 1) < 1e-6) return 0.5;
    return Math.abs(Math.sin(Math.PI * x) / (Math.PI * x) / (1 - x * x));
  };
  const lowpass = k => Math.pow(1 + (k / h) ** 2, -passes / 2);
  if (mix <= 0) return k => bump(k) * lowpass(k);
  if (mix >= 1) return lowpass;
  const count = Math.max(1, Math.floor(sampleRate / 2 / freq));
  let energy = 0;
  for (let k = 1; k <= count; k++) energy += bump(k) ** 2;
  const b = (1 - mix) / Math.sqrt(energy);
  const n = mix / Math.sqrt(count);
  return k => Math.hypot(b * bump(k), n) * lowpass(k);
}

// Plätze je Taste (K6): die Haltestimme und eine zusätzliche Spielstimme.
export const PLAETZE = ["halte", "spiel"];

// Z13: Unter iOS schaltet der Stummschalter Web Audio sonst stumm; „playback“ gilt wie bei Musik-Apps.
// Ab iOS 17; Browser ohne `navigator.audioSession` überspringen das. Vor dem AudioContext setzen.
export function preferPlayback(nav = globalThis.navigator) {
  if (nav?.audioSession) nav.audioSession.type = "playback";
}

export class AudioEngine {
  constructor(instrumentKey) {
    this.ctx = null;
    this.master = null;

    this.instruments = INSTRUMENTS;
    this.currentInstrument = instrumentKey;

    // Taste → { halte, spiel }. Eine Stimme bleibt auch während ihres Ausklangs auf ihrem Platz,
    // damit erneutes Drücken sie neu anschlagen kann.
    this.voices = new Map();
    this.waves = new Map();
    // Schleifen je Instrument-Objekt: Ein geändertes Instrument ist ein neues Objekt und rechnet neu (K13).
    this.designs = new WeakMap();

    // Zeitgeber zum Beenden ausgeklungener Stimmen; in Tests ersetzbar.
    this.schedule = (fn, ms) => setTimeout(fn, ms);
  }

  ensureStarted() {
    if (!this.ctx) {
      preferPlayback();
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioContextCtor();

      this.master = this.ctx.createGain();
      this.master.gain.value = MASTER_GAIN;

      // K8: Der Kompressor greift erst bei −12 dB, dann aber hart, damit der höhere Pegel nicht übersteuert.
      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -12.0;
      this.limiter.knee.value = 6.0;
      this.limiter.ratio.value = 20.0;
      this.limiter.attack.value = 0.002;
      this.limiter.release.value = 0.1;

      this.master.connect(this.limiter);
      this.limiter.connect(this.ctx.destination);
      this.startWorklet();
    }

    // Ein Anschlag während `silence` bricht das Anhalten ab (S19).
    if (this.silencing) {
      this.silencing = null;
      this.restoreMaster();
    }

    if (this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  // K7.5: Das Worklet für Saiten- und Streichmodell lädt im Hintergrund; Nachrichten davor werden gesammelt.
  // Ohne `audioWorklet` (nur über https oder localhost) bleiben diese Instrumente stumm.
  startWorklet() {
    this.strings = null;
    this.stringQueue = [];
    this.nextVoiceId = 1;
    if (!this.ctx.audioWorklet) return;
    this.ctx.audioWorklet.addModule(STRING_WORKLET_URL).then(() => {
      this.strings = new AudioWorkletNode(this.ctx, "strings", { numberOfInputs: 0, outputChannelCount: [1] });
      this.strings.connect(this.master);
      for (const msg of this.stringQueue.splice(0)) this.strings.port.postMessage(msg);
    }).catch(error => console.warn("Saitenmodell nicht verfügbar", error));
  }

  post(msg) {
    if (this.strings) this.strings.port.postMessage(msg);
    else this.stringQueue.push(msg);
  }

  // Schleife einer Saiten- oder Streichstimme für die Frequenz.
  // Gemerkt je Instrument und genauer Frequenz, damit beim Spielen nichts neu gerechnet wird.
  stringDesign(instrument, freq) {
    let byFreq = this.designs.get(instrument);
    if (!byFreq) {
      byFreq = new Map();
      this.designs.set(instrument, byFreq);
    }
    let design = byFreq.get(freq);
    if (design) return design;
    const sr = this.ctx.sampleRate;
    design = instrument.synthesis === "bowed" ? designBowed(freq, sr, instrument.bowed) : designString(freq, sr, {
      s: instrument.s,
      minDecay: instrument.minDecay,
      t60: interpolateLogKeyframes(freq, instrument.decay)
    });
    byFreq.set(freq, design);
    return design;
  }

  // Kuhschwanzfilter und Pegel einer Saiten- oder Streichstimme. Das Spektrum für den Ausgleich kommt aus der
  // Anregung von `struck` (dem Instrument beim Anschlag); das Streichmodell hat keins, dort gilt 1/k (K17).
  workletLevel(instrument, struck, freq) {
    const sr = this.ctx.sampleRate;
    const excite = struck.excite && exciteFor(struck.excite, freq);
    const shelf = bassShelf(freq, sr, excite ? exciteSpectrum(excite, freq, sr) : undefined,
      instrument.bass ?? BASS_DEFAULT);
    return { shelf: lowShelfCoefficients(SHELF_FREQ, shelf.gainDb, sr), level: instrument.level * shelf.makeup };
  }

  // Anschlag einer Saiten- oder Streichstimme; eine klingende wird erneut gezupft bzw. weiter gestrichen.
  // `voice.loop` ist das Instrument, aus dem die Schleife gerechnet wird (K19, siehe updateWorkletVoice).
  startWorkletVoice(voice, instrument, freq) {
    const sr = this.ctx.sampleRate;
    const excite = instrument.excite && exciteFor(instrument.excite, freq);
    voice.loop = instrument;
    const msg = {
      type: "on", id: voice.id, kind: WORKLET_KINDS[instrument.synthesis],
      design: this.stringDesign(instrument, freq),
      ...this.workletLevel(instrument, instrument, freq)
    };
    if (instrument.synthesis === "bowed") {
      msg.bow = { slope: instrument.bowed.slope, velocity: instrument.bowed.velocity, attack: instrument.attackTime };
      if (instrument.body) msg.body = bodyCoefficients(instrument.body, sr);
    } else {
      msg.excite = { ...excite, seed: voice.id * 7919 };
      // Halten: Der Grundton klingt mit seiner Abklingzeit bis `holdDb` ab, dann friert der Ton als Wellenform ein.
      if (instrument.holdDb !== null && instrument.holdDb !== undefined) {
        const t60 = fundamentalDecay(msg.design, sr);
        msg.hold = { after: Math.round(t60 * -instrument.holdDb / 60 * sr) };
      }
      if (instrument.onsetTime) msg.onset = Math.round(instrument.onsetTime * sr);
    }
    this.post(msg);
  }

  restoreMaster() {
    const g = this.master.gain;
    g.cancelScheduledValues(0);
    g.value = MASTER_GAIN;
    g.setValueAtTime(MASTER_GAIN, this.ctx.currentTime);
  }

  // S19 (Seite verborgen): blendet in 50 ms aus, beendet danach alle Stimmen sofort und hält die
  // Klangerzeugung an, damit nichts weiterspielt und keine Mediensteuerung bleibt. Der nächste Anschlag
  // (`ensureStarted`) setzt sie fort.
  silence() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = this.master.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0, t + 0.05);

    const token = {};
    this.silencing = token;
    this.schedule(() => {
      if (this.silencing !== token) return;
      this.silencing = null;
      for (const slots of this.voices.values()) {
        for (const platz of PLAETZE) {
          const voice = slots[platz];
          if (!voice || voice.finished) continue;
          voice.finished = true;
          this.stopVoice(voice);
        }
      }
      this.voices.clear();
      this.restoreMaster();
      this.ctx.suspend();
    }, 80);
  }

  // K13: Geänderte Instrumente (Schlüssel → Instrument) ersetzen die fest hinterlegten. Gilt ab dem nächsten Anschlag.
  setInstrumentEdits(edits) {
    const before = this.instruments;
    this.instruments = { ...INSTRUMENTS, ...edits };
    if (!this.ctx) return;
    for (const slots of this.voices.values()) {
      for (const platz of PLAETZE) {
        const voice = slots[platz];
        if (!voice?.worklet || voice.releaseEnd !== null) continue;
        const instrument = this.instruments[voice.instrumentKey];
        if (instrument !== before[voice.instrumentKey]) this.updateWorkletVoice(voice, instrument);
      }
    }
  }

  // K19: Regler wirken auf klingende, nicht losgelassene Stimmen. Streichmodell: Schleife, Pegel, Bass, Korpus, Bogen.
  // Saitenmodell: Schleifen-Tiefpass, Pegel, Bass; die Abklingzeit und die Anregung bleiben die vom Anschlag.
  updateWorkletVoice(voice, instrument) {
    const freq = voice.baseFrequency;
    const msg = { type: "update", id: voice.id };
    if (instrument.synthesis === "bowed") {
      voice.loop = instrument;
      msg.bow = { slope: instrument.bowed.slope, velocity: instrument.bowed.velocity };
      msg.body = instrument.body ? bodyCoefficients(instrument.body, this.ctx.sampleRate) : null;
    } else if (voice.loop.s !== instrument.s) {
      voice.loop = { ...voice.loop, s: instrument.s };
    }
    msg.design = this.stringDesign(voice.loop, freq);
    Object.assign(msg, this.workletLevel(instrument, voice.loop, freq));
    this.post(msg);
  }

  // Wirkt nur auf neue Stimmen; klingende behalten ihr Instrument (K6).
  setInstrument(instrumentKey) {
    if (!this.instruments[instrumentKey]) return;
    this.currentInstrument = instrumentKey;
  }

  // Die Stimme auf einem Platz einer Taste, auch während ihres Ausklangs; sonst undefined.
  voiceAt(midi, platz = "halte") {
    return this.voices.get(midi)?.[platz];
  }

  // Wellenform für Instrument und Tonhöhe; einmal berechnet und dann wiederverwendet.
  // Gemerkt wird auf den Halbton genau (bezogen auf 440 Hz): Die Teilton-Stärken hängen von der
  // Frequenz ab, und die Frequenz einer Taste ändert sich mit Stimmton und Grundton.
  getWave(instrumentKey, baseFreq) {
    const key = `${instrumentKey}:${Math.round(12 * Math.log2(baseFreq / 440))}`;
    let wave = this.waves.get(key);
    if (!wave) {
      const instrument = this.instruments[instrumentKey];
      const sines = harmonicAmplitudes(instrument, baseFreq, this.ctx.sampleRate / 2);
      const cosines = new Float32Array(sines.length);
      wave = this.ctx.createPeriodicWave(cosines, sines, { disableNormalization: true });
      this.waves.set(key, wave);
    }
    return wave;
  }

  // Eine Stimme ist ein Oszillator mit der Wellenform ihres Instruments und ein Lautstärkeregler.
  // K7.5: Subtraktiv kommt ein Tiefpass dazu, FM besteht aus Träger-Modulator-Paaren. `oscs` sind alle
  // Oszillatoren, `followers` alle Werte, die beim Umstimmen mit der Grundfrequenz mitgehen ({ param, ratio }),
  // `curves` die Verläufe, die bei jedem Anschlag neu beginnen (Filter, Modulationsstärke).
  // `releaseEnd`: Ende des laufenden Ausklangs, null solange die Stimme nicht ausklingt.
  // Die Knoten starten sofort und ohne geplante Zeit: Das Anlegen vieler Knoten dauert, eine vorher gelesene
  // Startzeit läge danach schon in der Vergangenheit (K7.5). Der Anschlag wird erst danach geplant.
  createVoice(midi, baseFreq) {
    const instrumentKey = this.currentInstrument;
    const instrument = this.instruments[instrumentKey];
    // K7.5: Saiten- und Streichstimmen laufen im Worklet und sind hier nur eine Nummer.
    if (WORKLET_KINDS[instrument.synthesis]) {
      return { midi, instrumentKey, baseFrequency: baseFreq, worklet: true, id: this.nextVoiceId++, releaseEnd: null };
    }
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    gain.connect(this.master);

    const voice = {
      midi, instrumentKey, baseFrequency: baseFreq, gain, oscs: [], followers: [], curves: [],
      envelope: null, releaseEnd: null
    };
    const addOsc = (ratio, target) => {
      const osc = this.ctx.createOscillator();
      osc.frequency.value = baseFreq * ratio;
      osc.connect(target);
      osc.start();
      voice.oscs.push(osc);
      voice.followers.push({ param: osc.frequency, ratio });
      return osc;
    };

    if (instrument.synthesis === "fm") {
      this.buildFm(voice, instrument, baseFreq, addOsc);
    } else {
      let target = gain;
      if (instrument.synthesis === "subtractive") {
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.Q.value = instrument.filter.q;
        filter.connect(gain);
        voice.curves.push({ param: filter.frequency, curve: instrument.filter, unit: "cutoff" });
        target = filter;
      }
      const osc = addOsc(1, target);
      osc.setPeriodicWave(this.getWave(instrumentKey, baseFreq));
      voice.osc = osc;
    }
    return voice;
  }

  // K7.5 FM: je Paar moduliert ein Sinus-Modulator die Frequenz eines Sinus-Trägers. Die Auslenkung in Hz ist
  // Modulatorfrequenz × Modulationsstärke (Index); der erste Faktor geht beim Umstimmen mit, der zweite hat einen
  // eigenen Verlauf. Teiltöne entstehen bei Träger ± k · Modulator. Bassgewichtung über ein Kuhschwanzfilter.
  buildFm(voice, instrument, baseFreq, addOsc) {
    const shelf = bassShelf(baseFreq, this.ctx.sampleRate);
    let sum = voice.gain;
    if (shelf.gainDb < -0.1) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowshelf";
      filter.frequency.value = SHELF_FREQ;
      filter.gain.value = shelf.gainDb;
      filter.connect(voice.gain);
      sum = filter;
    }
    for (const pair of instrument.pairs) {
      const level = this.ctx.createGain();
      level.gain.value = pair.level * shelf.makeup;
      level.connect(sum);
      const carrier = addOsc(pair.carrier, level);

      const depth = this.ctx.createGain();
      depth.gain.value = baseFreq * pair.modulator;
      voice.followers.push({ param: depth.gain, ratio: pair.modulator });
      const index = this.ctx.createGain();
      index.gain.value = 0;
      depth.connect(index);
      index.connect(carrier.frequency);
      addOsc(pair.modulator, depth);

      const scale = interpolateKeyframes(baseFreq, pair.indexKeyframes ?? { 0: 1 });
      voice.curves.push({ param: index.gain, curve: pair.index, unit: "index", scale });
    }
  }

  retuneVoice(voice, baseFreq, t) {
    voice.baseFrequency = baseFreq;
    if (voice.worklet) {
      this.post({ type: "tune", id: voice.id, design: this.stringDesign(voice.loop, baseFreq) });
      return;
    }
    for (const { param, ratio } of voice.followers) param.setTargetAtTime(baseFreq * ratio, t, 0.01);
  }

  // K7.5: Verläufe von Filter und Modulationsstärke beim Anschlag: in `attack` Sekunden auf `peak`, dann in etwa
  // `decay` Sekunden auf `sustain`. Filterwerte sind Vielfache der Grundfrequenz (mindestens `minHz`). Eine neue
  // Stimme beginnt bei `start`; setTargetAtTime geht vom aktuellen Wert aus, deshalb springt beim Neu-Anschlag nichts.
  // Eine neue Stimme mit kurzem Anschlag (bis SHORT_ATTACK) springt direkt auf den Gipfel, damit er nicht übersprungen
  // wird (K7.5).
  startCurves(voice, t, fresh) {
    const nyquist = this.ctx.sampleRate / 2;
    for (const { param, curve, unit, scale = 1 } of voice.curves) {
      const value = v => unit === "cutoff"
        ? Math.min(Math.max(v * voice.baseFrequency, curve.minHz ?? 20), 0.9 * nyquist)
        : v * scale;
      param.cancelScheduledValues(t);
      if (fresh && curve.attack <= SHORT_ATTACK) {
        param.setValueAtTime(value(curve.peak), t);
      } else {
        if (fresh) param.setValueAtTime(value(curve.start ?? 0), t);
        param.setTargetAtTime(value(curve.peak), t, Math.max(curve.attack, 0.001) / 3);
      }
      param.setTargetAtTime(value(curve.sustain), t + curve.attack, Math.max(curve.decay, 0.001) / 3);
    }
  }

  stopVoice(voice) {
    if (voice.worklet) {
      this.post({ type: "stop", id: voice.id });
      return;
    }
    for (const osc of voice.oscs) osc.stop();
    voice.gain.disconnect();
  }

  // Stimmt die klingenden Stimmen um; ausklingende behalten ihre Tonhöhe.
  retuneAllVoices(frequencyOf) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const [midi, slots] of this.voices) {
      for (const platz of PLAETZE) {
        const voice = slots[platz];
        if (voice && voice.releaseEnd === null) this.retuneVoice(voice, frequencyOf(midi), t);
      }
    }
  }

  // Schlägt die Stimme auf dem Platz an. Eine klingende Stimme wird neu angeschlagen (behält ihr
  // Instrument), eine ausklingende ebenso, falls ihr Instrument noch das aktuelle ist. Sonst beginnt
  // eine neue Stimme; ein alter Ausklang läuft darunter zu Ende.
  noteOn(midi, frequency, platz = "halte") {
    this.ensureStarted();

    // Eine neue Wellenform vor dem Lesen der Zeit berechnen: Das kann beim ersten Ton dauern, und ein
    // Anschlag, der dann schon in der Vergangenheit läge, springt sofort auf volle Lautstärke (Knacken, K7.1).
    if (this.instruments[this.currentInstrument].partialSeries) this.getWave(this.currentInstrument, frequency);
    const now = this.ctx.currentTime;
    let slots = this.voices.get(midi);
    if (!slots) {
      slots = { halte: undefined, spiel: undefined };
      this.voices.set(midi, slots);
    }

    let voice = slots[platz];
    const reusable = voice && (voice.releaseEnd === null ||
      (now < voice.releaseEnd && voice.instrumentKey === this.currentInstrument));

    if (!reusable) {
      voice = this.createVoice(midi, frequency);
      slots[platz] = voice;
    }
    // Die Startzeit erst nach dem Anlegen der Knoten lesen, sonst springt die Lautstärke (Knacken, K7.5).
    const t = this.ctx.currentTime;
    if (reusable) {
      voice.releaseEnd = null;
      this.retuneVoice(voice, frequency, t);
    }
    const instrument = this.instruments[voice.instrumentKey];
    if (voice.worklet) {
      this.startWorkletVoice(voice, instrument, frequency);
      return;
    }
    this.startCurves(voice, t, !reusable);

    const g = voice.gain.gain;
    const current = gainAt(voice, t);
    const sustainGain = Math.max(instrument.sustainGain, MIN_GAIN);

    anchorGain(voice, current, t);
    g.linearRampToValueAtTime(1, t + instrument.attackTime);
    g.exponentialRampToValueAtTime(sustainGain, t + instrument.attackTime + instrument.decayTime);

    voice.envelope = {
      startTime: t,
      startGain: current,
      attackTime: instrument.attackTime,
      decayTime: instrument.decayTime,
      sustainGain
    };
  }

  // Lässt die Stimme auf dem Platz mit dem Ausklang ihres Instruments ausklingen. Sie bleibt bis zum
  // Ende des Ausklangs auf ihrem Platz und wird danach beendet, falls sie nicht neu angeschlagen wurde.
  noteOff(midi, platz = "halte") {
    const voice = this.voiceAt(midi, platz);
    if (!voice || voice.releaseEnd !== null) return;

    const t = this.ctx.currentTime;
    const instrument = this.instruments[voice.instrumentKey];
    const releaseEnd = t + instrument.releaseTime;

    if (voice.worklet) {
      // Gezupft: die Schleife dämpft stärker (Abklingzeit = Ausklang); gestrichen: der Bogen hebt ab.
      const msg = { type: "off", id: voice.id };
      if (instrument.synthesis === "bowed") {
        const design = this.stringDesign(voice.loop, voice.baseFrequency);
        Object.assign(msg, { bowRelease: 0.05, loss: bowReleaseLoss(design, voice.baseFrequency, instrument.releaseTime) });
      }
      else {
        msg.g = loopGain(this.stringDesign(voice.loop, voice.baseFrequency), voice.baseFrequency, this.ctx.sampleRate, instrument.releaseTime);
        msg.release = instrument.releaseTime;
      }
      this.post(msg);
      voice.releaseEnd = releaseEnd;
      this.scheduleFinish(voice);
      return;
    }

    const current = gainAt(voice, t);
    anchorGain(voice, current, t);
    voice.gain.gain.exponentialRampToValueAtTime(MIN_GAIN, releaseEnd);
    voice.releaseEnd = releaseEnd;
    voice.envelope = { ...voice.envelope, release: { startTime: t, startGain: current, endTime: releaseEnd } };

    this.scheduleFinish(voice);
  }

  scheduleFinish(voice) {
    const remaining = Math.max(voice.releaseEnd - this.ctx.currentTime, 0);
    this.schedule(() => this.finishVoice(voice), (remaining + 0.05) * 1000);
  }

  // Regel 7 (K6): Die Spielstimme wird die Haltestimme; die bisherige Haltestimme klingt aus.
  promoteSpiel(midi) {
    const slots = this.voices.get(midi);
    if (!slots?.spiel) return;
    this.noteOff(midi, "halte");
    slots.halte = slots.spiel;
    slots.spiel = undefined;
  }

  // Beendet eine ausgeklungene Stimme. Wurde sie inzwischen neu angeschlagen, bleibt sie. Ist der
  // Ausklang noch nicht vorbei (erneut losgelassen, oder die Klangzeit läuft nach), wird später geprüft.
  finishVoice(voice) {
    if (voice.releaseEnd === null || voice.finished) return;
    if (this.ctx.currentTime < voice.releaseEnd) {
      this.scheduleFinish(voice);
      return;
    }
    voice.finished = true;
    this.stopVoice(voice);

    const slots = this.voices.get(voice.midi);
    if (!slots) return;
    for (const platz of PLAETZE) {
      if (slots[platz] === voice) slots[platz] = undefined;
    }
    if (!slots.halte && !slots.spiel) this.voices.delete(voice.midi);
  }
}
