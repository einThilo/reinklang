// K7.5 Prototyp: Saitenmodell (gezupft, Karplus-Strong mit Dispersion) und Streichmodell (Wellenleiter mit
// Bogenreibung) im AudioWorklet, alle Stimmen in einem Prozessor. `audio.js` berechnet die Schleife einer Stimme
// (`designString`) und steuert die Stimmen über Nachrichten (`StringBank.handle`).
//
// Gezupft: Eine Verzögerung von einer Schwingungsdauer wird mit einem kurzen Rauschstoß gefüllt. Das Signal läuft
// immer wieder durch die Schleife; ein sanfter Tiefpass dämpft hohe Teiltöne stärker. Allpassfilter in der Schleife
// lassen hohe Frequenzen schneller umlaufen und spreizen die Teiltöne wie bei einer steifen Saite:
// f_n ≈ n · f_0 · √(1 + B·n²). Ein weiteres Allpassfilter stimmt den Grundton genau (Bruchteile eines Samples).
//
// Gestrichen: zwei Verzögerungen (Bogen → Steg, Bogen → Sattel), an beiden Enden umgekehrt reflektiert, am Steg
// zusätzlich gedämpft. Am Bogen haftet oder rutscht die Saite je nach Geschwindigkeitsunterschied (Reibungskennlinie
// wie in STK „Bowed“, Cook und Scavone).

export const MAX_VOICES = 64;
const DELAY_SIZE = 8192;
const DELAY_MASK = DELAY_SIZE - 1;
const MAX_STAGES = 16;
const FADE_SAMPLES = 256;

// Phasenverzögerung in Samples bei der Kreisfrequenz w (Bogenmaß je Sample).
// Allpass erster Ordnung H = (c + z⁻¹) / (1 + c z⁻¹).
export function allpassDelay(c, w) {
  const re = c + Math.cos(w);
  const im = -Math.sin(w);
  const dre = 1 + c * Math.cos(w);
  const dim = -c * Math.sin(w);
  const phase = Math.atan2(im, re) - Math.atan2(dim, dre);
  return -phase / w;
}

// Tiefpass in der Zupfschleife: H = (1 − s) + s z⁻¹.
function lowpassDelay(s, w) {
  return Math.atan2(s * Math.sin(w), (1 - s) + s * Math.cos(w)) / w;
}
function lowpassMagnitude(s, w) {
  return Math.hypot((1 - s) + s * Math.cos(w), s * Math.sin(w));
}

// Einpoliger Tiefpass am Steg (Streichmodell): H = (1 − p) / (1 − p z⁻¹).
function onePoleDelay(p, w) {
  return Math.atan2(p * Math.sin(w), 1 - p * Math.cos(w)) / w;
}
function onePoleMagnitude(p, w) {
  return (1 - p) / Math.hypot(1 - p * Math.cos(w), p * Math.sin(w));
}

// Allpass-Koeffizient mit der Phasenverzögerung d bei w (für d zwischen 0,3 und 1,7).
function tuningCoefficient(d, w) {
  let lo = -0.99;
  let hi = 0.99;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (allpassDelay(mid, w) > d) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// Ganzzahlige Verzögerung und Stimm-Allpass für eine Schleife der Gesamtlänge P, von der `rest` schon vergeben ist.
function splitDelay(P, rest, w) {
  const remaining = P - rest;
  const N = Math.max(1, Math.floor(remaining - 0.5));
  return { N, eta: tuningCoefficient(remaining - N, w) };
}

// Gesamte Phasenverzögerung der Zupfschleife bei w.
function loopDelay(d, w) {
  return d.N + allpassDelay(d.eta, w) + lowpassDelay(d.s, w) + d.stages * allpassDelay(d.a, w);
}

// Frequenz des n-ten Teiltons einer Zupfschleife: dort ist die Umlaufphase n · 2π.
export function partialFrequency(d, n, sampleRate) {
  let lo = 1e-6;
  let hi = Math.PI;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (mid * loopDelay(d, mid) < 2 * Math.PI * n) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2 * sampleRate / (2 * Math.PI);
}

function pluckDesign(freq, sampleRate, s, stages, a) {
  const w = 2 * Math.PI * freq / sampleRate;
  const rest = lowpassDelay(s, w) + stages * allpassDelay(a, w);
  return { ...splitDelay(sampleRate / freq, rest, w), s, stages, a };
}

// Schleife einer gezupften Saite: Grundton genau `freq`; Teilton `ref` liegt (falls B > 0) beim
// Verhältnis ref · √(1 + B·ref²) / √(1 + B) zum Grundton. `t60`: Abklingzeit des Grundtons auf −60 dB.
// `brightness` 0 … 1 (1 = hell): Tiefpass s = 0,5 · (1 − brightness).
export function designString(freq, sampleRate, { brightness = 0.5, t60 = 3, inharmonicity = 0 } = {}) {
  const s = 0.5 * (1 - brightness);
  const w = 2 * Math.PI * freq / sampleRate;
  const P = sampleRate / freq;
  let design = pluckDesign(freq, sampleRate, s, 0, 0);

  const ref = Math.min(8, Math.floor(0.4 * sampleRate / freq));
  // Kurze Schleifen (hohe Töne) haben Platz für weniger Allpässe; sie werden dann weniger gespreizt.
  let stages = MAX_STAGES;
  while (stages > 0 && lowpassDelay(s, w) + stages * allpassDelay(-0.05, w) > P - 3) stages--;
  if (inharmonicity > 0 && ref >= 2 && stages > 0) {
    const target = ref * Math.sqrt(1 + inharmonicity * ref * ref) / Math.sqrt(1 + inharmonicity);
    const ratio = a => {
      const d = pluckDesign(freq, sampleRate, s, stages, a);
      return partialFrequency(d, ref, sampleRate) / partialFrequency(d, 1, sampleRate);
    };
    // Grenze: die Allpässe dürfen die Schleife nicht ganz aufbrauchen.
    let lo = -0.98;
    while (lo < -0.05 && lowpassDelay(s, w) + stages * allpassDelay(lo, w) > P - 3) lo += 0.01;
    let hi = 0;
    if (ratio(lo) <= target) {
      hi = lo;
    } else {
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (ratio(mid) > target) lo = mid;
        else hi = mid;
      }
    }
    design = pluckDesign(freq, sampleRate, s, stages, hi);
  }

  const loss = Math.pow(10, -3 / (freq * t60));
  design.g = Math.min(0.99999, loss / lowpassMagnitude(s, w));
  return design;
}

// Schleifenverstärkung für eine andere Abklingzeit (Ausklang nach dem Loslassen).
export function loopGain(design, freq, sampleRate, t60) {
  const w = 2 * Math.PI * freq / sampleRate;
  return Math.min(0.99999, Math.pow(10, -3 / (freq * t60)) / lowpassMagnitude(design.s, w));
}

// Streichmodell: Bogen bei `position` (Anteil der Saite vom Steg), Stegfilter mit Pol `pole` und Verlust `loss`.
// Am Bogen klingt die Schleife um etwa 0,2 Samples kürzer als gerechnet (in node gemessen); `correction` gleicht das
// aus, damit der Ton auch hoch auf wenige Cent stimmt.
export function designBowed(freq, sampleRate, { position = 0.13, pole = 0.6, loss = 0.95, correction = 0.2 } = {}) {
  const w = 2 * Math.PI * freq / sampleRate;
  const P = sampleRate / freq;
  const rest = onePoleDelay(pole, w) - correction;
  const { N, eta } = splitDelay(P, rest, w);
  const bridge = Math.max(1, Math.round(N * position));
  return { N, eta, bridge, neck: Math.max(1, N - bridge), pole, loss, magnitude: onePoleMagnitude(pole, w) };
}

// Alle Stimmen. Speicher wird einmal angelegt, damit im Audio-Thread nichts angelegt wird.
export class StringBank {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.voices = [];
    for (let i = 0; i < MAX_VOICES; i++) {
      this.voices.push({
        id: 0, active: false, kind: "pluck", age: 0,
        buf: new Float32Array(DELAY_SIZE), buf2: new Float32Array(DELAY_SIZE), w: 0,
        N: 1, eta: 0, apX: 0, apY: 0, s: 0, g: 0, prev: 0,
        stages: 0, a: 0, stX: new Float64Array(MAX_STAGES), stY: new Float64Array(MAX_STAGES),
        bridge: 1, neck: 1, pole: 0, loss: 1, lp: 0, bow: 0, bowTarget: 0, bowStep: 0, slope: 3,
        b0: 1, b1: 0, b2: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0, dc: 0, dcPrev: 0,
        level: 1, fade: 1, fading: false
      });
    }
    this.counter = 0;
  }

  find(id) {
    for (const v of this.voices) if (v.active && v.id === id) return v;
    return null;
  }

  // Freie Stimme, sonst die älteste ausklingende, sonst die älteste.
  claim() {
    let best = null;
    for (const v of this.voices) {
      if (!v.active) return v;
      if (!best || (v.fading && !best.fading) || (v.fading === best.fading && v.age < best.age)) best = v;
    }
    return best;
  }

  // Nachrichten: on { id, kind, design, shelf, level, excite | bow }, tune { id, design }, off { id, g | bowRelease },
  // stop { id }. `design` aus designString/designBowed, `shelf` Koeffizienten des Kuhschwanzfilters.
  handle(msg) {
    if (msg.type === "on") {
      let v = this.find(msg.id);
      const fresh = !v;
      if (fresh) {
        v = this.claim();
        v.active = true;
        v.id = msg.id;
        v.kind = msg.kind;
        v.buf.fill(0);
        v.buf2.fill(0);
        v.apX = v.apY = v.prev = v.lp = v.bow = 0;
        v.stX.fill(0);
        v.stY.fill(0);
        v.x1 = v.x2 = v.y1 = v.y2 = v.dc = v.dcPrev = 0;
      }
      v.age = ++this.counter;
      v.fade = 1;
      v.fading = false;
      v.level = msg.level;
      Object.assign(v, msg.shelf);
      this.applyDesign(v, msg.design);
      if (v.kind === "pluck") this.excite(v, msg.excite);
      else {
        v.slope = msg.bow.slope;
        v.bowTarget = msg.bow.velocity;
        v.bowStep = (msg.bow.velocity - v.bow) / Math.max(1, Math.round(msg.bow.attack * this.sampleRate));
      }
      return;
    }
    const v = this.find(msg.id);
    if (!v) return;
    if (msg.type === "tune") {
      this.applyDesign(v, msg.design);
    } else if (msg.type === "off") {
      if (v.kind === "pluck") v.g = msg.g;
      else {
        v.bowTarget = 0;
        v.bowStep = -v.bow / Math.max(1, Math.round(msg.bowRelease * this.sampleRate));
        v.loss = msg.loss;
      }
    } else if (msg.type === "stop") {
      v.fading = true;
    }
  }

  applyDesign(v, d) {
    v.N = d.N;
    v.eta = d.eta;
    if (v.kind === "pluck") {
      v.s = d.s;
      v.g = d.g;
      v.stages = d.stages;
      v.a = d.a;
    } else {
      v.bridge = d.bridge;
      v.neck = d.neck;
      v.pole = d.pole;
      v.loss = d.loss;
    }
  }

  // Rauschstoß, durch einen Tiefpass weicher (`softness` 0 … 0,99) und mit einem Kammfilter für den Zupfort
  // (`position`, Anteil der Saite). Er wird zum Inhalt der Schleife addiert, ein erneuter Anschlag klingt weiter.
  excite(v, { softness = 0.5, position = 0.2, amplitude = 1, seed = 1 }) {
    let state = seed >>> 0 || 1;
    let lp = 0;
    const len = v.N;
    const shift = Math.max(1, Math.round(position * len));
    const noise = v.buf2;
    for (let i = 0; i < len; i++) {
      state = (state * 1664525 + 1013904223) >>> 0;
      lp = (1 - softness) * (state / 2147483648 - 1) + softness * lp;
      noise[i] = lp;
    }
    let mean = 0;
    for (let i = 0; i < len; i++) mean += noise[i];
    mean /= len;
    for (let i = 0; i < len; i++) {
      const e = (noise[i] - mean) - (i >= shift ? noise[i - shift] - mean : 0);
      v.buf[(v.w - len + i) & DELAY_MASK] += amplitude * e;
    }
  }

  process(out) {
    out.fill(0);
    for (const v of this.voices) {
      if (!v.active) continue;
      if (v.kind === "pluck") this.pluck(v, out);
      else this.bowed(v, out);
    }
  }

  // Ausgang einer Stimme: Gleichanteil weg, Kuhschwanzfilter, Pegel, Ausblenden nach `stop`.
  emit(v, x, out, i) {
    const dc = x - v.dcPrev + 0.995 * v.dc;
    v.dcPrev = x;
    v.dc = dc;
    const y = v.b0 * dc + v.b1 * v.x1 + v.b2 * v.x2 - v.a1 * v.y1 - v.a2 * v.y2;
    v.x2 = v.x1;
    v.x1 = dc;
    v.y2 = v.y1;
    v.y1 = y;
    if (v.fading) {
      v.fade -= 1 / FADE_SAMPLES;
      if (v.fade <= 0) {
        v.active = false;
        return;
      }
    }
    out[i] += v.level * v.fade * y;
  }

  pluck(v, out) {
    const buf = v.buf;
    for (let i = 0; i < out.length && v.active; i++) {
      const x = buf[(v.w - v.N) & DELAY_MASK];
      // Stimm-Allpass: y = η x + x₁ − η y₁.
      const t = v.eta * x + v.apX - v.eta * v.apY;
      v.apX = x;
      v.apY = t;
      let z = v.g * ((1 - v.s) * t + v.s * v.prev);
      v.prev = t;
      for (let k = 0; k < v.stages; k++) {
        const y = v.a * z + v.stX[k] - v.a * v.stY[k];
        v.stX[k] = z;
        v.stY[k] = y;
        z = y;
      }
      buf[v.w & DELAY_MASK] = z;
      v.w = (v.w + 1) & DELAY_MASK;
      this.emit(v, z, out, i);
    }
  }

  bowed(v, out) {
    const neck = v.buf;
    const bridge = v.buf2;
    for (let i = 0; i < out.length && v.active; i++) {
      if (v.bowStep !== 0) {
        v.bow += v.bowStep;
        if ((v.bowStep > 0 && v.bow >= v.bowTarget) || (v.bowStep < 0 && v.bow <= v.bowTarget)) {
          v.bow = v.bowTarget;
          v.bowStep = 0;
        }
      }
      const fromBridge = bridge[(v.w - v.bridge) & DELAY_MASK];
      // Stimm-Allpass und Stegfilter, umgekehrt reflektiert.
      const t = v.eta * fromBridge + v.apX - v.eta * v.apY;
      v.apX = fromBridge;
      v.apY = t;
      v.lp = (1 - v.pole) * t + v.pole * v.lp;
      const bridgeRefl = -v.loss * v.lp;
      const nutRefl = -neck[(v.w - v.neck) & DELAY_MASK];
      const dv = v.bow - (bridgeRefl + nutRefl);
      // Reibung: haftet bei kleinem Unterschied (Faktor 1), rutscht bei großem.
      let f = Math.pow(Math.abs(dv * v.slope) + 0.75, -4);
      if (f > 1) f = 1;
      const force = dv * f;
      neck[v.w & DELAY_MASK] = bridgeRefl + force;
      bridge[v.w & DELAY_MASK] = nutRefl + force;
      v.w = (v.w + 1) & DELAY_MASK;
      this.emit(v, fromBridge, out, i);
    }
  }
}

if (typeof registerProcessor === "function") {
  registerProcessor("strings", class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.bank = new StringBank(sampleRate);
      this.port.onmessage = event => this.bank.handle(event.data);
    }
    process(inputs, outputs) {
      this.bank.process(outputs[0][0]);
      return true;
    }
  });
}
