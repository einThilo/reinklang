// K7.3 Prototyp: additive Klangerzeugung als Sinusbank im AudioWorklet, alle Stimmen in einem Prozessor.
// Die Stimmen steuert `audio.js` über Nachrichten (siehe `AdditiveBank.handle`); die Hüllkurve läuft hier.
// Eine Stimme ist eine Liste von Teiltönen (Verhältnis zur Grundfrequenz, Stärke) mit einer Hüllkurve.

// Jeder Teilton ist ein Zeiger (re, im), der je Sample um seinen Winkel gedreht wird; der Sinus ist `im`.
// Das ist schneller als eine Sinustabelle und bleibt bei jeder Frequenz genau. Rundungsfehler in der Länge des
// Zeigers werden je Block korrigiert.
const MIN_GAIN = 0.001;
// Gleiche Zeitkonstante wie `retuneVoice` in audio.js (setTargetAtTime 0,01 s).
const RETUNE_TIME = 0.01;

export class AdditiveBank {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.voices = new Map();
    // Dieselben Stimmen als Liste: Die Schleife im Block soll nichts anlegen (Müllsammlung im Audio-Thread).
    this.list = [];
    this.counted = { voices: 0, partials: 0 };
    this.sum = new Float32Array(128);
    this.env = new Float32Array(128);
  }

  // Nachrichten: create { id, frequency, ratios, amps }, on { id, attack, decay, sustain },
  // off { id, release }, frequency { id, frequency }, stop { id }. Zeiten in Sekunden.
  handle(msg) {
    const sr = this.sampleRate;
    if (msg.type === "create") {
      this.handle({ type: "stop", id: msg.id });
      const voice = {
        frequency: msg.frequency,
        target: msg.frequency,
        ratios: Float32Array.from(msg.ratios),
        amps: Float32Array.from(msg.amps),
        re: new Float64Array(msg.ratios.length).fill(1),
        im: new Float64Array(msg.ratios.length),
        gain: 0,
        stage: "idle",
        step: 0,
        factor: 1,
        left: 0,
        sustain: 1,
        decay: 0
      };
      this.voices.set(msg.id, voice);
      this.list.push(voice);
      return;
    }
    const v = this.voices.get(msg.id);
    if (!v) return;
    if (msg.type === "on") {
      // Linearer Anschlag von der aktuellen Lautstärke auf 1, dann exponentiell auf die Haltelautstärke.
      v.sustain = Math.max(msg.sustain, MIN_GAIN);
      v.decay = Math.max(1, Math.round(msg.decay * sr));
      const n = Math.max(1, Math.round(msg.attack * sr));
      v.stage = "attack";
      v.step = (1 - v.gain) / n;
      v.left = n;
    } else if (msg.type === "off") {
      // Exponentieller Ausklang von der aktuellen Lautstärke auf MIN_GAIN.
      const n = Math.max(1, Math.round(msg.release * sr));
      const from = Math.max(v.gain, MIN_GAIN);
      v.stage = "release";
      v.factor = Math.pow(MIN_GAIN / from, 1 / n);
      v.gain = from;
      v.left = n;
    } else if (msg.type === "frequency") {
      v.target = msg.frequency;
    } else if (msg.type === "stop") {
      this.voices.delete(msg.id);
      this.list.splice(this.list.indexOf(v), 1);
    }
  }

  // Hüllkurve einer Stimme für einen Block in `env`; false, wenn sie stumm ist.
  envelope(v, length) {
    const env = this.env;
    for (let i = 0; i < length; i++) {
      if (v.stage === "attack") {
        v.gain += v.step;
        if (--v.left <= 0) {
          v.gain = 1;
          v.stage = "decay";
          v.factor = Math.pow(v.sustain, 1 / v.decay);
          v.left = v.decay;
        }
      } else if (v.stage === "decay") {
        v.gain *= v.factor;
        if (--v.left <= 0) {
          v.gain = v.sustain;
          v.stage = "sustain";
        }
      } else if (v.stage === "release") {
        v.gain *= v.factor;
        if (--v.left <= 0) {
          v.gain = 0;
          v.stage = "idle";
        }
      }
      env[i] = v.gain;
    }
    return v.stage !== "idle" || env[0] > 0;
  }

  // Addiert alle Stimmen in `out` (ein Block, Länge höchstens 128). Die Zahl der klingenden Stimmen und der
  // berechneten Teiltöne steht danach in `counted` (für die Lastanzeige).
  render(out) {
    let voices = 0;
    let partials = 0;
    const length = out.length;
    const sum = this.sum;
    const env = this.env;
    const sr = this.sampleRate;
    const glide = 1 - Math.exp(-length / (sr * RETUNE_TIME));

    for (let n = 0; n < this.list.length; n++) {
      const v = this.list[n];
      if (!this.envelope(v, length)) continue;
      voices++;
      v.frequency += (v.target - v.frequency) * glide;
      const base = v.frequency / sr;
      sum.fill(0, 0, length);

      const { ratios, amps, re, im } = v;
      for (let p = 0; p < ratios.length; p++) {
        const inc = ratios[p] * base;
        if (inc >= 0.5) continue;
        partials++;
        const amp = amps[p];
        const c = Math.cos(2 * Math.PI * inc);
        const d = Math.sin(2 * Math.PI * inc);
        let x = re[p];
        let y = im[p];
        for (let i = 0; i < length; i++) {
          sum[i] += amp * y;
          const x2 = x * c - y * d;
          y = x * d + y * c;
          x = x2;
        }
        const norm = 1 / Math.sqrt(x * x + y * y);
        re[p] = x * norm;
        im[p] = y * norm;
      }

      for (let i = 0; i < length; i++) out[i] += sum[i] * env[i];
    }
    this.counted.voices = voices;
    this.counted.partials = partials;
  }
}

// Lastanzeige (`?diagnose=1`): Anteil der Rechenzeit an der Klangdauer, alle halbe Sekunde an audio.js.
// `performance.now` gibt es im Worklet nicht überall; `Date.now` zählt nur ganze Millisekunden, über viele
// Blöcke gemittelt ergibt das trotzdem einen brauchbaren Wert.
const now = globalThis.performance?.now ? () => globalThis.performance.now() : () => Date.now();
const REPORT_SECONDS = 0.5;

if (typeof AudioWorkletProcessor !== "undefined") {
  class AdditiveProcessor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.bank = new AdditiveBank(sampleRate);
      this.port.onmessage = event => this.bank.handle(event.data);
      this.busy = 0;
      this.rendered = 0;
      this.peak = { voices: 0, partials: 0 };
    }

    process(inputs, outputs) {
      const start = now();
      const channels = outputs[0];
      this.bank.render(channels[0]);
      const count = this.bank.counted;
      for (let c = 1; c < channels.length; c++) channels[c].set(channels[0]);

      this.busy += now() - start;
      this.rendered += channels[0].length;
      this.peak.voices = Math.max(this.peak.voices, count.voices);
      this.peak.partials = Math.max(this.peak.partials, count.partials);
      if (this.rendered >= REPORT_SECONDS * sampleRate) {
        const load = this.busy / (1000 * this.rendered / sampleRate);
        this.port.postMessage({ type: "load", load, ...this.peak });
        this.busy = 0;
        this.rendered = 0;
        this.peak = { voices: 0, partials: 0 };
      }
      return true;
    }
  }
  registerProcessor("additive", AdditiveProcessor);
}
