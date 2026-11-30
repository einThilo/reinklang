export const INSTRUMENTS = {
  pad: {
    name: "Ambient-Pad",
    attackTime: 0.15,
    decayTime: 0.3,
    sustainGain: 1,
    releaseTime: 1,
    partialSeries: [
      {
        type: "sine",
        fromPartial: 1,
        untilPartial: 6,
        gainKeyframes: { 50: 0.4, 150: 0.5, 500: 0.6, 2000: 0.4 },
        falloffKeyframes: { 50: 0.2, 500: 0.4, 2000: 0.6 }
      },
      {
        type: "triangle",
        fromPartial: 1,
        untilPartial: 4,
        gainKeyframes: { 50: 0.6, 150: 0.3, 400: 0.1, 800: 0.0 },
        falloffKeyframes: { 50: 0.4, 400: 0.6, 800: 0.8 }
      }
    ]
  },
  piano: {
    name: "E-Piano",
    attackTime: 0.02,
    decayTime: 1.1,
    sustainGain: 0.1,
    releaseTime: 0.8,
    partialSeries: [
      {
        type: "sine",
        fromPartial: 1,
        untilPartial: 6,
        gainKeyframes: { 50: 0.5, 200: 0.6, 1000: 0.5 },
        falloffKeyframes: { 50: 0.3, 500: 0.4 }
      },
      {
        type: "triangle",
        fromPartial: 1,
        untilPartial: 5,
        gainKeyframes: { 50: 0.4, 200: 0.3, 600: 0.0 },
        falloffKeyframes: { 50: 0.5, 500: 0.7 }
      }
    ]
  },

  // K7.5 Prototypen. Vergleichsinstrument: in allen Verfahren derselbe Charakter, harmonisch, klavierartig abklingend
  // (hohe Teiltöne schneller, außer in Wavetable). Die Hüllkurve ist dieselbe.
  vergleichWave: {
    name: "Vergleich: Wavetable",
    attackTime: 0.005,
    decayTime: 3,
    sustainGain: 0.02,
    releaseTime: 0.6,
    partialSeries: [
      {
        type: "sine",
        fromPartial: 1,
        untilPartial: 12,
        gainKeyframes: { 50: 0.6, 1000: 0.5 },
        falloffKeyframes: { 50: 0.25, 1000: 0.4 }
      }
    ]
  },

  // Subtraktiv: Sägezahn oder Rechteck durch einen Tiefpass. Filterwerte als Vielfache der Grundfrequenz.
  vergleichSub: {
    name: "Vergleich: subtraktiv",
    synthesis: "subtractive",
    attackTime: 0.005,
    decayTime: 3,
    sustainGain: 0.02,
    releaseTime: 0.6,
    partialSeries: [
      { type: "sawtooth", fromPartial: 1, untilPartial: 1, gainKeyframes: { 50: 0.5 }, falloffKeyframes: { 50: 0 } }
    ],
    filter: { q: 0.7, minHz: 150, start: 12, peak: 12, sustain: 1.5, attack: 0.005, decay: 2.5 }
  },
  subPadWeich: {
    name: "Synth-Fläche weich (subtraktiv)",
    synthesis: "subtractive",
    attackTime: 0.6,
    decayTime: 2,
    sustainGain: 0.8,
    releaseTime: 1.5,
    partialSeries: [
      { type: "sawtooth", fromPartial: 1, untilPartial: 1, gainKeyframes: { 50: 0.45 }, falloffKeyframes: { 50: 0 } }
    ],
    filter: { q: 1, minHz: 200, start: 1, peak: 6, sustain: 3, attack: 1.5, decay: 4 }
  },
  subPadResonant: {
    name: "Synth-Fläche resonant (subtraktiv)",
    synthesis: "subtractive",
    attackTime: 0.3,
    decayTime: 2,
    sustainGain: 0.8,
    releaseTime: 1.2,
    partialSeries: [
      { type: "square", fromPartial: 1, untilPartial: 1, gainKeyframes: { 50: 0.4 }, falloffKeyframes: { 50: 0 } },
      { type: "sawtooth", fromPartial: 1, untilPartial: 1, gainKeyframes: { 50: 0.2 }, falloffKeyframes: { 50: 0 } }
    ],
    filter: { q: 8, minHz: 200, start: 1.5, peak: 10, sustain: 2.5, attack: 0.8, decay: 3 }
  },

  // FM: Paare aus Träger und Modulator, Frequenzen als Vielfache der Grundfrequenz. `index` ist der Verlauf der
  // Modulationsstärke, `indexKeyframes` schwächt sie für hohe Töne (sonst rauh und über der halben Abtastrate).
  vergleichFm: {
    name: "Vergleich: FM",
    synthesis: "fm",
    attackTime: 0.005,
    decayTime: 3,
    sustainGain: 0.02,
    releaseTime: 0.6,
    pairs: [
      {
        carrier: 1, modulator: 1, level: 0.7,
        index: { peak: 2.5, sustain: 0.3, attack: 0.005, decay: 2.5 },
        indexKeyframes: { 200: 1, 1000: 0.6, 3000: 0.25 }
      }
    ]
  },
  fmEpiano: {
    name: "E-Piano (FM)",
    synthesis: "fm",
    attackTime: 0.003,
    decayTime: 2.5,
    sustainGain: 0.1,
    releaseTime: 0.5,
    pairs: [
      {
        carrier: 1, modulator: 1, level: 0.6,
        index: { peak: 1.2, sustain: 0.2, attack: 0.003, decay: 1.5 },
        indexKeyframes: { 200: 1, 1000: 0.7, 3000: 0.3 }
      },
      {
        carrier: 1, modulator: 14, level: 0.25,
        index: { peak: 1.5, sustain: 0, attack: 0.002, decay: 0.25 },
        indexKeyframes: { 200: 1, 600: 0.5, 1500: 0 }
      }
    ]
  },
  fmEpianoHell: {
    name: "E-Piano hell (FM)",
    synthesis: "fm",
    attackTime: 0.003,
    decayTime: 2.5,
    sustainGain: 0.1,
    releaseTime: 0.5,
    pairs: [
      {
        carrier: 1, modulator: 1, level: 0.55,
        index: { peak: 2.5, sustain: 0.6, attack: 0.003, decay: 1.2 },
        indexKeyframes: { 200: 1, 1000: 0.7, 3000: 0.3 }
      },
      {
        carrier: 1, modulator: 7, level: 0.3,
        index: { peak: 2, sustain: 0, attack: 0.002, decay: 0.4 },
        indexKeyframes: { 200: 1, 800: 0.5, 2500: 0 }
      }
    ]
  },
  fmGlocke: {
    name: "Glocke 1:3,5 (FM)",
    synthesis: "fm",
    attackTime: 0.002,
    decayTime: 5,
    sustainGain: 0.02,
    releaseTime: 2,
    pairs: [
      {
        carrier: 1, modulator: 3.5, level: 0.7,
        index: { peak: 3, sustain: 0.5, attack: 0.002, decay: 4 },
        indexKeyframes: { 200: 1, 1000: 0.6, 3000: 0.2 }
      }
    ]
  },
  fmMetall: {
    name: "Metall 1:1,41 (FM)",
    synthesis: "fm",
    attackTime: 0.002,
    decayTime: 3,
    sustainGain: 0.05,
    releaseTime: 1.2,
    pairs: [
      {
        carrier: 1, modulator: 1.41, level: 0.7,
        index: { peak: 2, sustain: 0.6, attack: 0.002, decay: 2 },
        indexKeyframes: { 200: 1, 1000: 0.6, 3000: 0.25 }
      }
    ]
  },

  // Saitenmodell (Worklet): `brightness` 0 … 1, `decayKeyframes` Abklingzeit des Grundtons auf −60 dB je Frequenz,
  // `excite` der Rauschstoß (`harmonics` Grenze des Tiefpasses als Vielfaches der Grundfrequenz, kleiner = weicher;
  // `position` Zupfort als Anteil der Saite; `amplitude` Effektivwert). `releaseTime` ist die Abklingzeit nach dem
  // Loslassen.
  vergleichSaite: {
    name: "Vergleich: Saitenmodell",
    synthesis: "string",
    level: 1,
    brightness: 0.6,
    decayKeyframes: { 100: 10, 1000: 7, 3000: 4 },
    excite: { harmonics: 5, position: 0.15, amplitude: 0.5 },
    releaseTime: 0.6
  },
  saiteHarfe: {
    name: "Harfe (Saitenmodell)",
    synthesis: "string",
    level: 1,
    brightness: 0.45,
    decayKeyframes: { 100: 12, 1000: 6, 3000: 3 },
    excite: { harmonics: 4, position: 0.3, amplitude: 0.5 },
    releaseTime: 1.5
  },
  saiteHarfeWeich: {
    name: "Harfe weich (Saitenmodell)",
    synthesis: "string",
    level: 1,
    brightness: 0.3,
    decayKeyframes: { 100: 12, 1000: 6, 3000: 3 },
    excite: { harmonics: 2.5, position: 0.4, amplitude: 0.5 },
    releaseTime: 1.5
  },
  saiteGitarre: {
    name: "Gitarre (Saitenmodell)",
    synthesis: "string",
    level: 1,
    brightness: 0.75,
    decayKeyframes: { 100: 8, 1000: 5, 3000: 3 },
    excite: { harmonics: 8, position: 0.1, amplitude: 0.5 },
    releaseTime: 0.25
  },

  saiteHarfeHalten: {
    name: "Harfe gehalten −12 dB (Saitenmodell)",
    synthesis: "string",
    level: 1,
    brightness: 0.45,
    decayKeyframes: { 100: 12, 1000: 6, 3000: 3 },
    excite: { harmonics: 4, position: 0.3, amplitude: 0.5 },
    holdDb: -12,
    releaseTime: 1.5
  },

  // Klavier im Saitenmodell. `excite.contactKeyframes`: Hammer statt Rauschstoß, Kontaktzeit in Sekunden je Frequenz
  // (tief länger, weicher). `holdDb`: Der Grundton klingt bis zu diesem Pegel unter dem Anschlag ab, dann friert der
  // Ton ein, bis man loslässt. `onsetTime`: Eine neue Stimme wird so lange eingeblendet (weicher Einsatz).
  klavierWeich: {
    name: "Klavier weich (Saitenmodell)",
    synthesis: "string",
    level: 1,
    brightness: 0.5,
    decayKeyframes: { 100: 12, 1000: 7, 3000: 4 },
    excite: { harmonics: 3, position: 0.12, amplitude: 0.5 },
    releaseTime: 0.4
  },
  klavierWeichHalten: {
    name: "Klavier weich gehalten −12 dB (Saitenmodell)",
    synthesis: "string",
    level: 1,
    brightness: 0.5,
    decayKeyframes: { 100: 12, 1000: 7, 3000: 4 },
    excite: { harmonics: 3, position: 0.12, amplitude: 0.5 },
    holdDb: -12,
    releaseTime: 0.4
  },
  klavierHammer: {
    name: "Klavier Hammer (Saitenmodell)",
    synthesis: "string",
    level: 1,
    brightness: 0.5,
    decayKeyframes: { 100: 12, 1000: 7, 3000: 4 },
    excite: { contactKeyframes: { 65: 0.003, 260: 0.0012, 1000: 0.0004, 4000: 0.00012 }, position: 0.12, amplitude: 0.5 },
    releaseTime: 0.4
  },
  klavierHammerHalten6: {
    name: "Klavier Hammer gehalten −6 dB (Saitenmodell)",
    synthesis: "string",
    level: 1,
    brightness: 0.5,
    decayKeyframes: { 100: 12, 1000: 7, 3000: 4 },
    excite: { contactKeyframes: { 65: 0.003, 260: 0.0012, 1000: 0.0004, 4000: 0.00012 }, position: 0.12, amplitude: 0.5 },
    holdDb: -6,
    releaseTime: 0.4
  },
  klavierHammerHalten12: {
    name: "Klavier Hammer gehalten −12 dB (Saitenmodell)",
    synthesis: "string",
    level: 1,
    brightness: 0.5,
    decayKeyframes: { 100: 12, 1000: 7, 3000: 4 },
    excite: { contactKeyframes: { 65: 0.003, 260: 0.0012, 1000: 0.0004, 4000: 0.00012 }, position: 0.12, amplitude: 0.5 },
    holdDb: -12,
    releaseTime: 0.4
  },
  klavierHammerHalten20: {
    name: "Klavier Hammer gehalten −20 dB (Saitenmodell)",
    synthesis: "string",
    level: 1,
    brightness: 0.5,
    decayKeyframes: { 100: 12, 1000: 7, 3000: 4 },
    excite: { contactKeyframes: { 65: 0.003, 260: 0.0012, 1000: 0.0004, 4000: 0.00012 }, position: 0.12, amplitude: 0.5 },
    holdDb: -20,
    releaseTime: 0.4
  },
  klavierHammerHalten12Weich: {
    name: "Klavier Hammer gehalten −12 dB, weicher Einsatz (Saitenmodell)",
    synthesis: "string",
    level: 1,
    brightness: 0.5,
    decayKeyframes: { 100: 12, 1000: 7, 3000: 4 },
    excite: { contactKeyframes: { 65: 0.003, 260: 0.0012, 1000: 0.0004, 4000: 0.00012 }, position: 0.12, amplitude: 0.5 },
    holdDb: -12,
    onsetTime: 0.008,
    releaseTime: 0.4
  },

  // Streichmodell (Worklet): `bowed.position` Bogen als Anteil der Saite vom Steg, `slope` Reibung (kleiner = mehr
  // Druck), `velocity` Bogengeschwindigkeit, `pole` Dämpfung am Steg (größer = dunkler), `loss` Verlust je
  // Reflexion, `releaseLoss` nach dem Loslassen, `correction` Stimmkorrektur in Samples (in node gemessen).
  // `body` Korpus in festen Hz: Tiefpass `lowpass` und eine Resonanz (`resonance`, `gainDb`, Güte `q`).
  streichCello: {
    name: "Cello-artig (Streichmodell)",
    synthesis: "bowed",
    level: 0.8,
    attackTime: 0.12,
    releaseTime: 0.5,
    bowed: { position: 0.13, slope: 3, velocity: 0.25, pole: 0.6, loss: 0.95, releaseLoss: 0.85, correction: 0.2 },
    body: { lowpass: 2500, resonance: 220, gainDb: 6, q: 1.5 }
  }
};
