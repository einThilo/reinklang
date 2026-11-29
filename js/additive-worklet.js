// K7.3 Prototyp: additive Klangerzeugung als Sinusbank im AudioWorklet, alle Stimmen in einem Prozessor.
// Die Stimmen steuert `audio.js` über Nachrichten (siehe `AdditiveBank.handle`); die Hüllkurve läuft hier.
// Eine Stimme ist eine Liste von Teiltönen (Verhältnis zur Grundfrequenz, Stärke) mit einer Hüllkurve.

const TABLE_SIZE = 4096;
const SINE = new Float32Array(TABLE_SIZE + 1);
for (let i = 0; i <= TABLE_SIZE; i++) SINE[i] = Math.sin((2 * Math.PI * i) / TABLE_SIZE);

const MIN_GAIN = 0.001;
// Gleiche Zeitkonstante wie `retuneVoice` in audio.js (setTargetAtTime 0,01 s).
const RETUNE_TIME = 0.01;

export class AdditiveBank {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.voices = new Map();
    this.sum = new Float32Array(128);
    this.env = new Float32Array(128);
  }

  // Nachrichten: create { id, frequency, ratios, amps }, on { id, attack, decay, sustain },
  // off { id, release }, frequency { id, frequency }, stop { id }. Zeiten in Sekunden.
  handle(msg) {
    const sr = this.sampleRate;
    if (msg.type === "create") {
      this.voices.set(msg.id, {
        frequency: msg.frequency,
        target: msg.frequency,
        ratios: Float32Array.from(msg.ratios),
        amps: Float32Array.from(msg.amps),
        phases: new Float64Array(msg.ratios.length),
        gain: 0,
        stage: "idle",
        step: 0,
        factor: 1,
        left: 0,
        sustain: 1,
        decay: 0
      });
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

  // Addiert alle Stimmen in `out` (ein Block, Länge höchstens 128).
  render(out) {
    const length = out.length;
    const sum = this.sum;
    const env = this.env;
    const sr = this.sampleRate;
    const glide = 1 - Math.exp(-length / (sr * RETUNE_TIME));

    for (const v of this.voices.values()) {
      if (!this.envelope(v, length)) continue;
      v.frequency += (v.target - v.frequency) * glide;
      const base = v.frequency / sr;
      sum.fill(0, 0, length);

      const { ratios, amps, phases } = v;
      for (let p = 0; p < ratios.length; p++) {
        const inc = ratios[p] * base;
        if (inc >= 0.5) continue;
        const amp = amps[p];
        let phase = phases[p];
        for (let i = 0; i < length; i++) {
          const x = phase * TABLE_SIZE;
          const k = x | 0;
          sum[i] += amp * (SINE[k] + (SINE[k + 1] - SINE[k]) * (x - k));
          phase += inc;
          if (phase >= 1) phase -= 1;
        }
        phases[p] = phase;
      }

      for (let i = 0; i < length; i++) out[i] += sum[i] * env[i];
    }
  }
}

if (typeof AudioWorkletProcessor !== "undefined") {
  class AdditiveProcessor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.bank = new AdditiveBank(sampleRate);
      this.port.onmessage = event => this.bank.handle(event.data);
    }

    process(inputs, outputs) {
      const channels = outputs[0];
      this.bank.render(channels[0]);
      for (let c = 1; c < channels.length; c++) channels[c].set(channels[0]);
      return true;
    }
  }
  registerProcessor("additive", AdditiveProcessor);
}
