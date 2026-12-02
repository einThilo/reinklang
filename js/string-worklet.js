// Saitenmodell (gezupft, Karplus-Strong) und Streichmodell (Wellenleiter mit Bogenreibung) im AudioWorklet, alle
// Stimmen in einem Prozessor. `audio.js` berechnet die Schleife einer Stimme (`designString`, `designBowed`) und
// steuert die Stimmen über Nachrichten (`StringBank.handle`).
//
// Gezupft: Eine Verzögerung von einer Schwingungsdauer wird mit der Anregung gefüllt (Buckel und Rauschen, siehe
// `excite`). Das Signal läuft immer wieder durch die Schleife; ein sanfter Tiefpass dämpft hohe Teiltöne stärker. Ein
// Allpassfilter stimmt den Grundton genau (Bruchteile eines Samples), nach Jaffe und Smith (1983). Ist der Ton auf den
// Haltepegel abgeklungen, friert er als Wellenform ein, bis man loslässt. Die Teiltöne sind harmonisch; Spreizung
// wurde verworfen (K7.5).
//
// Gestrichen: zwei Verzögerungen (Bogen → Steg, Bogen → Sattel), an beiden Enden umgekehrt reflektiert, am Steg
// zusätzlich gedämpft (digitaler Wellenleiter nach J. O. Smith). Am Bogen haftet oder rutscht die Saite je nach
// Geschwindigkeitsunterschied (Reibungskennlinie wie in STK „Bowed“, Cook und Scavone).

export const MAX_VOICES = 64;
const DELAY_SIZE = 8192;
const DELAY_MASK = DELAY_SIZE - 1;
const FADE_SAMPLES = 256;
const MAX_LOOP_GAIN = 0.99999;
// K7.5 Halten: eine Periode als Wellenform mit so vielen Punkten; frischer Neu-Anschlag blendet sie so schnell aus.
const TABLE_SIZE = 1024;
const TABLE_MASK = TABLE_SIZE - 1;
const RESTART_FADE = 0.005;
// K19: Ein neuer Bogenort gleitet über diese Zeit (Sekunden); ein Sprung der Teilung knackt.
const BRIDGE_GLIDE = 0.05;


// Kubische Hermite-Interpolation zwischen b und c (a und d sind die Nachbarn), t von 0 bis 1.
function hermite(a, b, c, d, t) {
  const c1 = 0.5 * (c - a);
  const c2 = a - 2.5 * b + 2 * c - 0.5 * d;
  const c3 = 0.5 * (d - a) + 1.5 * (b - c);
  return ((c3 * t + c2) * t + c1) * t + b;
}

// Zwischen den Samples eines Ringpuffers lesen, `at` mit Bruchteil, mindestens zwei Samples hinter dem Schreibkopf.
// Kubisch, weil linear in der Schleife die Höhen so dämpft, dass eine gestrichene Saite verstummen kann (K19).
function readBetween(buf, at) {
  const i = Math.floor(at);
  return hermite(buf[(i - 1) & DELAY_MASK], buf[i & DELAY_MASK], buf[(i + 1) & DELAY_MASK], buf[(i + 2) & DELAY_MASK],
    at - i);
}

// Phasenverzögerung in Samples bei der Kreisfrequenz w (Bogenmaß je Sample).
// Allpass erster Ordnung H = (c + z⁻¹) / (1 + c z⁻¹).
function allpassDelay(c, w) {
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
  return d.N + allpassDelay(d.eta, w) + lowpassDelay(d.s, w);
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

// Schleife einer gezupften Saite: Grundton genau `freq`. `t60`: Abklingzeit des Grundtons auf −60 dB.
// `s` 0 … 0,5: Tiefpass in der Schleife (0 = keiner, 0,5 = stärkster); er dämpft je Umlauf die hohen Teiltöne stärker.
// `minDecay` k: Hohe Töne laufen öfter um; `s` wird höchstens so groß, dass der Grundton nicht schneller als in
// k · `t60` abklingt (1 = genau `t60`, 0 = keine Grenze; sonst verklänge der Ton dort in Bruchteilen einer Sekunde).
export function designString(freq, sampleRate, { s: wanted = 0.25, t60 = 3, minDecay = 1 } = {}) {
  const w = 2 * Math.PI * freq / sampleRate;
  const loss = Math.pow(10, -3 / (freq * t60));
  const lossLimit = minDecay > 0 ? Math.pow(10, -3 / (freq * minDecay * t60)) : 0;
  // |H|² = 1 − 2 s (1 − s)(1 − cos w) darf nicht unter (lossLimit / MAX_LOOP_GAIN)² fallen.
  const limit = (1 - (lossLimit / MAX_LOOP_GAIN) ** 2) / (2 * (1 - Math.cos(w)));
  const s = Math.max(0, Math.min(wanted, 0.5, limit < 0.25 ? (1 - Math.sqrt(Math.max(0, 1 - 4 * limit))) / 2 : 0.5));
  const design = { ...splitDelay(sampleRate / freq, lowpassDelay(s, w), w), s, freq };
  design.g = Math.min(MAX_LOOP_GAIN, loss / lowpassMagnitude(s, w));
  return design;
}

// Tatsächliche Abklingzeit des Grundtons auf −60 dB; kürzer als gewünscht, wenn `minDecay` < 1 die Schleife lässt.
export function fundamentalDecay(design, sampleRate) {
  const w = 2 * Math.PI * design.freq / sampleRate;
  const perPeriod = design.g * lowpassMagnitude(design.s, w);
  return perPeriod < 1 ? -3 / (design.freq * Math.log10(perPeriod)) : Infinity;
}

// Schleifenverstärkung für eine andere Abklingzeit (Ausklang nach dem Loslassen).
export function loopGain(design, freq, sampleRate, t60) {
  const w = 2 * Math.PI * freq / sampleRate;
  return Math.min(MAX_LOOP_GAIN, Math.pow(10, -3 / (freq * t60)) / lowpassMagnitude(design.s, w));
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

// Verlust am Steg nach dem Loslassen: Je Periode wird einmal am Steg reflektiert (Verlust und Stegfilter), damit
// klingt der Ton in `t60` Sekunden um 60 dB ab, tief wie hoch.
export function bowReleaseLoss(design, freq, t60) {
  return Math.min(0.9999, Math.pow(10, -3 / (freq * t60)) / design.magnitude);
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
        // Bogenort gleitend (K19): `bridgePos` Länge Bogen → Steg mit Bruchteil, Schritt je Sample `bridgeStep`.
        bridgePos: 1, bridgeTarget: 1, neckTarget: 1, bridgeStep: 0,
        bridge: 1, neck: 1, pole: 0, loss: 1, lp: 0, bow: 0, bowTarget: 0, bowStep: 0, slope: 3,
        // Kopplung des Bogens an die Saite (1 = aufgelegt); beim Loslassen auf 0, sonst dämpfte der ruhende Bogen.
        couple: 1, coupleStep: 0,
        b0: 1, b1: 0, b2: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0, dc: 0, dcPrev: 0,
        // Korpus (nur Streichmodell): zwei Biquads hintereinander, je b0 b1 b2 a1 a2 und x1 x2 y1 y2.
        hasBody: false, body: new Float64Array(10), bodyState: new Float64Array(8),
        // Halten (K7.5): `holdLeft` Samples bis zum Einfrieren. Dann ruht die Schleife (`loopOn` false), und die Stimme
        // spielt eine Periode aus `table` ab (`phase`, Schritt `inc`), mit Lautstärke `tableAmp`, je Sample mal
        // `tableDecay`. `design` ist das zuletzt geschickte, für die Frequenz und das Zurückschalten.
        holdLeft: 0, loopOn: true, design: null,
        table: new Float32Array(TABLE_SIZE), phase: 0, inc: 0, tableAmp: 0, tableDecay: 1,
        // Weicher Einsatz einer neuen Stimme: `rise` steigt um `riseStep` je Sample auf 1.
        rise: 1, riseStep: 0,
        // Schleifenverstärkung gleitet zu `gTarget` (um `gStep` je Sample), sonst wiederholte sich ein Sprung je Periode.
        gTarget: 0, gStep: 0,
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

  // Nachrichten: on { id, kind, design, shelf, body?, hold?, onset?, level, excite | bow }, tune { id, design },
  // update { id, design?, level?, shelf?, body?, bow? { slope, velocity } } (K19: Regler wirken auf klingende Töne),
  // off { id, g, release | bowRelease, loss }, stop { id }. `design` aus designString/designBowed, `shelf` Koeffizienten
  // des Kuhschwanzfilters, `body` zehn Koeffizienten der beiden Korpusfilter (b0 b1 b2 a1 a2 je Filter) oder nichts.
  // `hold` { after }: nach `after` Samples friert der Ton als Wellenform ein. `onset`: eine neue Stimme wird über so
  // viele Samples eingeblendet. Ein Neu-Anschlag aus dem Halten startet die Saite neu. `release`: Ausklangzeit in
  // Sekunden für eine eingefrorene Stimme.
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
        v.x1 = v.x2 = v.y1 = v.y2 = v.dc = v.dcPrev = 0;
        v.bodyState.fill(0);
        v.rise = msg.onset > 0 ? 0 : 1;
        v.riseStep = msg.onset > 0 ? 1 / msg.onset : 0;
        v.loopOn = true;
        v.tableAmp = 0;
      } else if (!v.loopOn) {
        this.unfreeze(v);
      }
      v.age = ++this.counter;
      v.fade = 1;
      v.fading = false;
      v.level = msg.level;
      Object.assign(v, msg.shelf);
      v.hasBody = Boolean(msg.body);
      if (msg.body) v.body.set(msg.body);
      v.design = msg.design;
      v.holdLeft = msg.hold ? Math.max(1, msg.hold.after) : 0;
      this.applyDesign(v, msg.design, fresh);
      if (fresh && v.kind === "pluck") {
        v.g = v.gTarget;
        v.gStep = 0;
      }
      if (v.kind === "pluck") this.excite(v, msg.excite);
      else {
        v.slope = msg.bow.slope;
        v.bowTarget = msg.bow.velocity;
        v.bowStep = (msg.bow.velocity - v.bow) / Math.max(1, Math.round(msg.bow.attack * this.sampleRate));
        v.couple = 1;
        v.coupleStep = 0;
      }
      return;
    }
    const v = this.find(msg.id);
    if (!v) return;
    if (msg.type === "tune" || msg.type === "update") {
      if (msg.design) {
        v.design = msg.design;
        if (v.loopOn) this.applyDesign(v, v.design);
        if (v.kind === "pluck") v.inc = TABLE_SIZE * v.design.freq / this.sampleRate;
      }
      if (msg.type === "update") this.update(v, msg);
    } else if (msg.type === "off") {
      if (v.kind === "pluck") {
        v.holdLeft = 0;
        this.glideGain(v, msg.g);
        if (v.tableAmp > 0 && msg.release > 0) {
          v.tableDecay = Math.min(v.tableDecay, Math.pow(10, -3 / (msg.release * this.sampleRate)));
        }
      }
      else {
        v.bowTarget = 0;
        v.bowStep = -v.bow / Math.max(1, Math.round(msg.bowRelease * this.sampleRate));
        v.coupleStep = -1 / Math.max(1, Math.round(msg.bowRelease * this.sampleRate));
        v.loss = msg.loss;
      }
    } else if (msg.type === "stop") {
      v.fading = true;
    }
  }

  // K19: neue Werte für eine klingende Stimme. Die Bogengeschwindigkeit gleitet: im Einschwingen zum neuen Ziel bis
  // zum selben Ende, sonst über 10 ms.
  update(v, msg) {
    if (msg.level !== undefined) v.level = msg.level;
    if (msg.shelf) Object.assign(v, msg.shelf);
    if ("body" in msg) {
      v.hasBody = Boolean(msg.body);
      if (msg.body) v.body.set(msg.body);
    }
    if (msg.bow && v.kind === "bow") {
      v.slope = msg.bow.slope;
      if (v.bowTarget > 0 || v.bowStep > 0) {
        const left = v.bowStep !== 0 ? (v.bowTarget - v.bow) / v.bowStep : 0;
        const samples = Math.max(left, Math.round(0.01 * this.sampleRate));
        v.bowTarget = msg.bow.velocity;
        v.bowStep = (msg.bow.velocity - v.bow) / samples;
      }
    }
  }

  // Über mindestens zwei Perioden und 10 ms.
  glideGain(v, g) {
    v.gTarget = g;
    v.gStep = (g - v.g) / Math.max(2 * v.N, Math.round(0.01 * this.sampleRate));
  }

  // `snap`: eine neue Streichstimme übernimmt den Bogenort sofort, eine klingende lässt ihn gleiten (K19).
  applyDesign(v, d, snap = false) {
    v.N = d.N;
    v.eta = d.eta;
    if (v.kind === "pluck") {
      v.s = d.s;
      this.glideGain(v, d.g);
    } else {
      v.bridgeTarget = d.bridge;
      v.neckTarget = d.neck;
      if (snap || d.bridge === v.bridgePos) this.endBridgeGlide(v);
      else v.bridgeStep = (d.bridge - v.bridgePos) / Math.round(BRIDGE_GLIDE * this.sampleRate);
      v.pole = d.pole;
      v.loss = d.loss;
    }
  }

  endBridgeGlide(v) {
    v.bridgePos = v.bridge = v.bridgeTarget;
    v.neck = v.neckTarget;
    v.bridgeStep = 0;
  }

  // Anregung (K13): ein glatter Buckel (Hann-Fenster) der Breite `contact` (Sekunden, höchstens `maxWidth` ×
  // Schwingungsdauer) und Rauschen über eine Schwingungsdauer, beide auf denselben Effektivwert gebracht und mit dem
  // Rauschanteil `noise` (0 … 1) gemischt. Darauf `passes`-mal ein einpoliger Tiefpass mit der Grenze `harmonics` ×
  // Grundfrequenz (2 Durchgänge: darüber fallen die Teiltöne etwa mit 1/n² ab wie bei einer gezupften Saite). Dann
  // ein Kammfilter für den Anschlagort (`position`, Anteil der Saite) und der Effektivwert `amplitude`, damit jede
  // Tonhöhe gleich laut beginnt. Sie wird zum Inhalt der Schleife addiert, ein erneuter Anschlag klingt weiter.
  // Ohne `noise` und `passes` wie in K7.5: mit `contact` nur Buckel ohne Tiefpass (Hammer), sonst Rauschstoß.
  excite(v, { harmonics = 8, position = 0.2, amplitude = 0.5, seed = 1, contact = 0, maxWidth = 0.5,
    noise: mix = contact > 0 ? 0 : 1, passes = contact > 0 ? 0 : 2 }) {
    const len = v.N;
    const noise = v.buf2;
    const rms = (from) => {
      let e = 0;
      for (let i = 0; i < len; i++) e += noise[from + i] * noise[from + i];
      return Math.sqrt(e / len);
    };
    // Buckel hinter der Schwingungsdauer, Rauschen davor; gemischt nach vorn.
    const width = Math.max(2, Math.min(Math.round(contact * this.sampleRate), Math.floor(len * maxWidth)));
    for (let i = 0; i < len; i++) noise[len + i] = i < width ? 0.5 - 0.5 * Math.cos(2 * Math.PI * i / width) : 0;
    let state = seed >>> 0 || 1;
    for (let i = 0; i < len; i++) {
      state = (state * 1664525 + 1013904223) >>> 0;
      noise[i] = state / 2147483648 - 1;
    }
    const bump = mix < 1 ? (1 - mix) / (rms(len) || 1) : 0;
    const rand = mix > 0 ? mix / (rms(0) || 1) : 0;
    for (let i = 0; i < len; i++) noise[i] = bump * noise[len + i] + rand * noise[i];
    // Einpolig, im Kreis über die Schwingungsdauer: der erste Durchgang wärmt das Filter an.
    const cutoff = Math.min(harmonics * this.sampleRate / len, 0.45 * this.sampleRate);
    const p = Math.exp(-2 * Math.PI * cutoff / this.sampleRate);
    for (let pass = 0; pass < passes; pass++) {
      let lp = 0;
      for (let i = 0; i < 2 * len; i++) {
        lp = (1 - p) * noise[i % len] + p * lp;
        if (i >= len) noise[i - len] = lp;
      }
    }
    let mean = 0;
    for (let i = 0; i < len; i++) mean += noise[i];
    mean /= len;
    const shift = Math.max(1, Math.round(position * len));
    // Kammfilter im Kreis; buf2 dient als Zwischenspeicher hinter der Schwingungsdauer.
    for (let i = 0; i < len; i++) noise[len + i] = (noise[i] - mean) - (noise[(i - shift + len) % len] - mean);
    let energy = 0;
    for (let i = 0; i < len; i++) energy += noise[len + i] * noise[len + i];
    const scale = energy > 0 ? amplitude / Math.sqrt(energy / len) : 0;
    for (let i = 0; i < len; i++) v.buf[(v.w - len + i) & DELAY_MASK] += scale * noise[len + i];
  }

  process(out) {
    out.fill(0);
    for (const v of this.voices) {
      if (!v.active) continue;
      if (v.kind === "pluck") this.pluck(v, out);
      else this.bowed(v, out);
    }
  }

  // Ausgang einer Stimme: Gleichanteil weg, Kuhschwanzfilter, Korpus, Pegel, Ausblenden nach `stop`.
  emit(v, x, out, i) {
    const dc = x - v.dcPrev + 0.995 * v.dc;
    v.dcPrev = x;
    v.dc = dc;
    let y = v.b0 * dc + v.b1 * v.x1 + v.b2 * v.x2 - v.a1 * v.y1 - v.a2 * v.y2;
    v.x2 = v.x1;
    v.x1 = dc;
    v.y2 = v.y1;
    v.y1 = y;
    if (v.hasBody) {
      const c = v.body;
      const st = v.bodyState;
      for (let k = 0; k < 2; k++) {
        const o = 5 * k;
        const s = 4 * k;
        const z = c[o] * y + c[o + 1] * st[s] + c[o + 2] * st[s + 1] - c[o + 3] * st[s + 2] - c[o + 4] * st[s + 3];
        st[s + 1] = st[s];
        st[s] = y;
        st[s + 3] = st[s + 2];
        st[s + 2] = z;
        y = z;
      }
    }
    if (v.fading) {
      v.fade -= 1 / FADE_SAMPLES;
      if (v.fade <= 0) {
        v.active = false;
        return;
      }
    }
    if (v.rise < 1) v.rise = Math.min(1, v.rise + v.riseStep);
    out[i] += v.level * v.fade * v.rise * y;
  }

  // Einfrieren: Die Schleife ist periodisch mit P = Abtastrate / Frequenz. Eine Periode wird mit Zwischenwerten
  // abgegriffen, und zwar die vorletzte (die letzte reichte für die Interpolation bis in Ungeschriebenes). Ihr Anfang
  // entspricht dem nächsten Sample, deshalb geht der Ton ohne Sprung weiter.
  freeze(v) {
    const P = this.sampleRate / v.design.freq;
    const start = v.w - 2 * P;
    const buf = v.buf;
    for (let j = 0; j < TABLE_SIZE; j++) {
      const pos = start + j * P / TABLE_SIZE;
      const i = Math.floor(pos);
      v.table[j] = hermite(buf[(i - 1) & DELAY_MASK], buf[i & DELAY_MASK], buf[(i + 1) & DELAY_MASK],
        buf[(i + 2) & DELAY_MASK], pos - i);
    }
    v.phase = 0;
    v.inc = TABLE_SIZE / P;
    v.tableAmp = 1;
    v.tableDecay = 1;
    v.loopOn = false;
  }

  // Neu-Anschlag einer eingefrorenen Stimme: Die Schleife beginnt leer, die Wellenform wird in RESTART_FADE
  // ausgeblendet. (Die gehaltene Schwingung zurückzuschreiben klang gleich und entfiel.)
  unfreeze(v) {
    v.buf.fill(0);
    v.apX = v.apY = v.prev = 0;
    v.tableDecay = Math.pow(10, -3 / (RESTART_FADE * this.sampleRate));
    v.loopOn = true;
  }

  pluck(v, out) {
    if (v.holdLeft > 0) {
      v.holdLeft -= out.length;
      if (v.holdLeft <= 0) {
        v.holdLeft = 0;
        this.freeze(v);
      }
    }
    const buf = v.buf;
    for (let i = 0; i < out.length && v.active; i++) {
      let z = 0;
      if (v.loopOn) {
        const x = buf[(v.w - v.N) & DELAY_MASK];
        // Stimm-Allpass: y = η x + x₁ − η y₁.
        const t = v.eta * x + v.apX - v.eta * v.apY;
        v.apX = x;
        v.apY = t;
        z = v.g * ((1 - v.s) * t + v.s * v.prev);
        v.prev = t;
        buf[v.w & DELAY_MASK] = z;
        v.w = (v.w + 1) & DELAY_MASK;
        if (v.gStep !== 0) {
          v.g += v.gStep;
          if ((v.gStep > 0) === (v.g >= v.gTarget)) {
            v.g = v.gTarget;
            v.gStep = 0;
          }
        }
      }
      if (v.tableAmp > 0) {
        const tb = v.table;
        const k = v.phase | 0;
        z += v.tableAmp * hermite(tb[(k - 1) & TABLE_MASK], tb[k], tb[(k + 1) & TABLE_MASK], tb[(k + 2) & TABLE_MASK], v.phase - k);
        v.phase += v.inc;
        if (v.phase >= TABLE_SIZE) v.phase -= TABLE_SIZE;
        v.tableAmp *= v.tableDecay;
        if (v.tableAmp < 1e-6) v.tableAmp = 0;
      }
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
      let fromBridge;
      let fromNeck;
      if (v.bridgeStep !== 0) {
        // Beim Gleiten des Bogenorts linear zwischen den Samples lesen; die Summe beider Längen bleibt N.
        v.bridgePos += v.bridgeStep;
        if ((v.bridgeStep > 0 && v.bridgePos >= v.bridgeTarget) || (v.bridgeStep < 0 && v.bridgePos <= v.bridgeTarget)) {
          this.endBridgeGlide(v);
        }
      }
      if (v.bridgeStep !== 0) {
        fromBridge = readBetween(bridge, v.w - Math.max(2, v.bridgePos));
        fromNeck = readBetween(neck, v.w - Math.max(2, v.N - v.bridgePos));
      } else {
        fromBridge = bridge[(v.w - v.bridge) & DELAY_MASK];
        fromNeck = neck[(v.w - v.neck) & DELAY_MASK];
      }
      // Stimm-Allpass und Stegfilter, umgekehrt reflektiert.
      const t = v.eta * fromBridge + v.apX - v.eta * v.apY;
      v.apX = fromBridge;
      v.apY = t;
      v.lp = (1 - v.pole) * t + v.pole * v.lp;
      const bridgeRefl = -v.loss * v.lp;
      const nutRefl = -fromNeck;
      const dv = v.bow - (bridgeRefl + nutRefl);
      // Reibung: haftet bei kleinem Unterschied (Faktor 1), rutscht bei großem: (|dv · slope| + 0,75)⁻⁴,
      // ohne Math.pow gerechnet, weil das je Sample und Stimme teuer ist.
      const u = Math.abs(dv * v.slope) + 0.75;
      const u2 = u * u;
      let f = 1 / (u2 * u2);
      if (f > 1) f = 1;
      if (v.coupleStep !== 0) {
        v.couple += v.coupleStep;
        if (v.couple <= 0) {
          v.couple = 0;
          v.coupleStep = 0;
        }
      }
      const force = dv * f * v.couple;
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
