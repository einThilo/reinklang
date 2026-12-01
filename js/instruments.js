// Instrumente, nach Verfahren geordnet (K7.5: je Verfahren eine Auswahl zum Vorführen). Der Name sagt, wie der Ton
// entsteht: WT Wavetable, subtr. subtraktiv, FM Frequenzmodulation, Karplus Saitenmodell (Karplus-Strong),
// Waveguide Streichmodell (Wellenleiter mit Bogenreibung).
export const INSTRUMENTS = {
  // Wavetable: eine berechnete Welle je Ton aus Teiltonreihen (`partialSeries`) und eine Lautstärkehüllkurve.
  piano: {
    name: "E-Piano (WT)",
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
  pad: {
    name: "Pad (WT)",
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

  // Subtraktiv: Sägezahn oder Rechteck durch einen Tiefpass mit eigenem Verlauf (`filter`, Vielfache der Grundfrequenz).
  synth: {
    name: "Synth (WT, subtr.)",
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
  pianoFm: {
    name: "Piano (FM)",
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
  glocke: {
    name: "Glocke (FM)",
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

  // Saitenmodell (Worklet, K13): `s` Tiefpass in der Schleife 0 … 0,5 (größer = dunkler), `minDecay` Grenze für `s`
  // bei hohen Tönen (Mindestabklingzeit des Grundtons als Anteil von `decay`, 0 = keine), `decay` Abklingzeit des
  // Grundtons auf −60 dB als Frequenzliste (logarithmisch gleitend). `excite` die Anregung: Buckel der Breite `contact`
  // (Sekunden, Frequenzliste, höchstens `maxWidth` Schwingungsdauern) und Rauschen, gemischt mit `noise` 0 … 1; darauf
  // `passes` Tiefpässe mit der Grenze `harmonics` × Grundfrequenz; `position` Anschlagort als Anteil der Saite,
  // `amplitude` Effektivwert. `bass` Bassgewichtung: `boost` Faktor bei 65 Hz (1 = aus), `from` ab diesem Grundton.
  // `holdDb`: Der Grundton klingt bis zu diesem Pegel ab, dann friert der Ton als Wellenform ein, bis man loslässt
  // (fehlt = nicht halten). `onsetTime`: eine neue Stimme wird so lange eingeblendet. `releaseTime`: Abklingzeit
  // nach dem Loslassen.
  klavier: {
    name: "Klavier (Karplus)",
    synthesis: "string",
    level: 1,
    s: 0.25,
    minDecay: 1,
    decay: { 65: 15, 4000: 4.4 },
    excite: { contact: { 65: 0.0033, 4000: 0.00015 }, maxWidth: 0.5, noise: 0, harmonics: 8, passes: 0, position: 0.12,
      amplitude: 0.5 },
    bass: { boost: 3, from: 300 },
    holdDb: -12,
    onsetTime: 0.008,
    releaseTime: 0.4
  },
  epianoKarplus: {
    name: "E-Piano (Karplus)",
    synthesis: "string",
    level: 1,
    s: 0.25,
    minDecay: 1,
    decay: { 65: 15, 4000: 4.4 },
    excite: { contact: { 65: 0.0033, 4000: 0.00015 }, maxWidth: 0.5, noise: 1, harmonics: 3, passes: 2, position: 0.12,
      amplitude: 0.5 },
    bass: { boost: 3, from: 300 },
    holdDb: -12,
    onsetTime: 0,
    releaseTime: 0.4
  },
  harfe: {
    name: "Harfe (Karplus)",
    synthesis: "string",
    level: 1,
    s: 0.275,
    minDecay: 1,
    decay: { 65: 15, 4000: 3.4 },
    excite: { contact: { 65: 0.0033, 4000: 0.00015 }, maxWidth: 0.5, noise: 1, harmonics: 4, passes: 2, position: 0.3,
      amplitude: 0.5 },
    bass: { boost: 3, from: 300 },
    holdDb: -12,
    onsetTime: 0,
    releaseTime: 1.5
  },

  // Streichmodell (Worklet): `bowed.position` Bogen als Anteil der Saite vom Steg, `slope` Reibung (kleiner = mehr
  // Druck), `velocity` Bogengeschwindigkeit, `pole` Dämpfung am Steg (größer = dunkler), `loss` Verlust je
  // Reflexion, `correction` Stimmkorrektur in Samples (in node gemessen). `body` Korpus in festen Hz: Tiefpass
  // `lowpass` und eine Resonanz (`resonance`, `gainDb`, Güte `q`). `releaseTime`: Ausklang nach dem Loslassen.
  // `bass` wie beim Saitenmodell (K17).
  akkordeon: {
    name: "Akkordeon (Waveguide)",
    synthesis: "bowed",
    level: 0.8,
    attackTime: 0.12,
    releaseTime: 1.2,
    bowed: { position: 0.13, slope: 3, velocity: 0.25, pole: 0.6, loss: 0.95, correction: 0.2 },
    body: { lowpass: 2500, resonance: 220, gainDb: 6, q: 1.5 },
    bass: { boost: 3, from: 300 }
  }
};
