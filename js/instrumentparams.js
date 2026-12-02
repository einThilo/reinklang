// K13: Regler je Instrument. Eine Tabelle je Verfahren beschreibt, welche Werte eines Instruments einstellbar sind;
// die Funktionen hier rechnen nur (lesen, setzen, begrenzen, Reglerstellung) und kennen weder Seite noch `state.js`.
//
// Ein Regler: `id`, `help` (Erklärsatz, vorläufig), `label`, `group` (Überschrift), `path` (Weg im Instrument-Objekt), `min`/`max`, `scale` "lin" oder
// "log", `integer`, `unit` und `factor` für die Anzeige (z. B. Sekunden als ms), `off` (ganz links: Wert null, „aus“).

export const STRING_PARAMS = [
  { id: "level", help: "Gesamtlautstärke des Instruments, wirkt auf alle Töne gleich.", label: "Pegel", group: "Allgemein", path: ["level"], min: 0, max: 2, scale: "lin" },
  { id: "decayLow", help: "Wie lange ein tiefer Ton (65 Hz) braucht, bis sein Grundton um 60 dB leiser ist. Zu höheren Tönen gleitet der Wert zur Abklingzeit hoch. Wirkt ab dem nächsten Anschlag.", label: "Abklingzeit tief (65 Hz)", group: "Schleife", path: ["decay", "65"], min: 0.2, max: 60,
    scale: "log", unit: "s" },
  { id: "decayHigh", help: "Wie lange ein hoher Ton (4000 Hz) braucht, bis sein Grundton um 60 dB leiser ist. Zu tieferen Tönen gleitet der Wert zur Abklingzeit tief. Wirkt ab dem nächsten Anschlag.", label: "Abklingzeit hoch (4000 Hz)", group: "Schleife", path: ["decay", "4000"], min: 0.2, max: 60,
    scale: "log", unit: "s" },
  { id: "s", help: "Tiefpass in der Saitenschleife, wirkt bei jedem Umlauf: hohe Teiltöne klingen schneller ab als der Grundton. 0 = hell und metallisch, 0,5 = dumpf.", label: "Schleifen-Tiefpass s", group: "Schleife", path: ["s"], min: 0, max: 0.5, scale: "lin" },
  { id: "minDecay", help: "Hohe Töne laufen öfter durch die Schleife; der Schleifen-Tiefpass wird dort begrenzt, damit der Grundton mindestens so lange klingt. 1 = volle Abklingzeit, 0 = keine Grenze. Wirkt ab dem nächsten Anschlag.", label: "Mindestabklingzeit des Grundtons", group: "Schleife", path: ["minDecay"], min: 0, max: 1,
    scale: "lin", unit: "× Abklingzeit" },
  { id: "contactLow", help: "Wie lange der Hammer bei tiefen Tönen (65 Hz) die Saite berührt. Länger = weicherer, dumpferer Anschlag. Wirkt, soweit der Rauschanteil unter 1 ist.", label: "Kontaktzeit tief (65 Hz)", group: "Anregung", path: ["excite", "contact", "65"],
    min: 0.00002, max: 0.01, scale: "log", unit: "ms", factor: 1000 },
  { id: "contactHigh", help: "Wie lange der Hammer bei hohen Tönen (4000 Hz) die Saite berührt. Länger = weicherer, dumpferer Anschlag. Wirkt, soweit der Rauschanteil unter 1 ist.", label: "Kontaktzeit hoch (4000 Hz)", group: "Anregung", path: ["excite", "contact", "4000"],
    min: 0.00002, max: 0.01, scale: "log", unit: "ms", factor: 1000 },
  { id: "maxWidth", help: "Der Hammer-Buckel ist höchstens so breit wie dieser Anteil einer Schwingung; das begrenzt die Kontaktzeit bei hohen Tönen.", label: "Höchstbreite des Buckels", group: "Anregung", path: ["excite", "maxWidth"], min: 0.05, max: 1,
    scale: "lin", unit: "Schwingungsdauer" },
  { id: "noise", help: "Mischung der Anregung: 0 = glatter Hammer-Buckel, 1 = Rauschstoß wie beim Zupfen. Jeder Rauschstoß klingt etwas anders.", label: "Rauschanteil", group: "Anregung", path: ["excite", "noise"], min: 0, max: 1, scale: "lin" },
  { id: "harmonics", help: "Grenze des Tiefpasses, der die Anregung formt, als Vielfaches des Grundtons. Kleiner = weicherer Anschlag. Wirkt nur mit Steilheit über 0.", label: "Anregungs-Tiefpass", group: "Anregung", path: ["excite", "harmonics"], min: 1, max: 64,
    scale: "log", unit: "× Grundton" },
  { id: "passes", help: "Wie oft der Anregungs-Tiefpass angewendet wird: 0 = gar nicht, mehr = Obertöne über der Grenze fallen steiler ab.", label: "Steilheit", group: "Anregung", path: ["excite", "passes"], min: 0, max: 4, scale: "lin",
    integer: true, unit: "Durchgänge" },
  { id: "position", help: "Wo die Saite angeschlagen wird, als Anteil ihrer Länge. Teiltöne mit einem Knoten an dieser Stelle fehlen; nahe am Ende klingt es heller.", label: "Anschlagort", group: "Anregung", path: ["excite", "position"], min: 0.01, max: 0.5,
    scale: "lin", unit: "der Saite" },
  { id: "holdDb", help: "Ist der Grundton um so viel leiser geworden, friert der Ton ein und klingt gleichbleibend weiter, bis man loslässt. Ganz links: aus, der Ton klingt ganz aus.", label: "Halten ab", group: "Verlauf", path: ["holdDb"], min: -60, max: 0, scale: "lin", unit: "dB",
    off: true },
  { id: "onsetTime", help: "Ein neuer Ton wird über diese Zeit eingeblendet; macht den Anschlag weicher.", label: "Weicher Einsatz", group: "Verlauf", path: ["onsetTime"], min: 0, max: 0.05, scale: "lin",
    unit: "ms", factor: 1000 },
  { id: "releaseTime", help: "Wie schnell der Ton nach dem Loslassen um 60 dB leiser wird.", label: "Ausklang", group: "Verlauf", path: ["releaseTime"], min: 0.02, max: 5, scale: "log",
    unit: "s" },
  { id: "bassBoost", help: "Für Handylautsprecher: Bei tiefen Tönen wird der Bass gesenkt und der Bereich darüber angehoben, das Ohr ergänzt den Grundton. Faktor bei 65 Hz, 1 = aus.", label: "Bassgewichtung Stärke", group: "Bass", path: ["bass", "boost"], min: 1, max: 6, scale: "lin",
    unit: "× (1 = aus)" },
  { id: "bassFrom", help: "Unterhalb dieses Grundtons wirkt die Bassgewichtung, je tiefer, desto stärker.", label: "Bassgewichtung ab Grundton", group: "Bass", path: ["bass", "from"], min: 100, max: 600,
    scale: "log", unit: "Hz" }
];

// K17: Streichmodell (Waveguide). Pegel, Ausklang und Bass wie beim Saitenmodell; `correction` bleibt fest.
const shared = id => STRING_PARAMS.find(p => p.id === id);
export const BOWED_PARAMS = [
  shared("level"),
  { id: "bowPosition", help: "Wo der Bogen die Saite streicht, als Anteil ihrer Länge vom Steg. Nahe am Steg klingt es heller und schärfer, weiter weg weicher.", label: "Bogenort", group: "Bogen", path: ["bowed", "position"], min: 0.02, max: 0.5,
    scale: "lin", unit: "der Saite" },
  { id: "slope", help: "Wie schnell die Haftung des Bogens bei Geschwindigkeitsunterschied nachlässt. Kleiner = mehr Bogendruck, rauer und kräftiger; größer = leichter, glatter.", label: "Reibung", group: "Bogen", path: ["bowed", "slope"], min: 1, max: 10,
    scale: "log" },
  { id: "velocity", help: "Wie schnell der Bogen gezogen wird. Schneller = lauter und obertonreicher.", label: "Bogengeschwindigkeit", group: "Bogen", path: ["bowed", "velocity"], min: 0.05, max: 1,
    scale: "log" },
  { id: "pole", help: "Tiefpass am Steg, wirkt bei jeder Reflexion: größer = hohe Teiltöne werden stärker gedämpft, der Klang dunkler.", label: "Stegdämpfung", group: "Saite", path: ["bowed", "pole"], min: 0, max: 0.95,
    scale: "lin" },
  { id: "loss", help: "Wie viel der Welle bei jeder Reflexion am Steg erhalten bleibt. Kleiner = die Saite schwingt gedämpfter, der Bogen muss mehr nachliefern.", label: "Verlust je Reflexion", group: "Saite", path: ["bowed", "loss"], min: 0.7, max: 1,
    scale: "lin", unit: "erhalten" },
  { id: "bodyLowpass", help: "Tiefpass des Korpus in festen Hz, für alle Töne gleich: darüber wird es leiser.", label: "Korpus-Tiefpass", group: "Korpus", path: ["body", "lowpass"], min: 200, max: 10000,
    scale: "log", unit: "Hz" },
  { id: "bodyResonance", help: "Frequenz der Korpusresonanz, für alle Töne gleich. Töne und Obertöne in ihrer Nähe werden hervorgehoben.", label: "Resonanz", group: "Korpus", path: ["body", "resonance"], min: 60, max: 2000,
    scale: "log", unit: "Hz" },
  { id: "bodyGain", help: "Wie stark die Korpusresonanz hebt (positiv) oder senkt (negativ).", label: "Resonanz Stärke", group: "Korpus", path: ["body", "gainDb"], min: -12, max: 18,
    scale: "lin", unit: "dB" },
  { id: "bodyQ", help: "Güte der Korpusresonanz: größer = schmaler und deutlicher, kleiner = breit und sanft.", label: "Resonanz Güte", group: "Korpus", path: ["body", "q"], min: 0.3, max: 10,
    scale: "log" },
  { id: "attackTime", help: "Wie lange der Bogen braucht, bis er seine volle Geschwindigkeit hat. Kurz = harter Einsatz, lang = Ton schwillt an.", label: "Einschwingen", group: "Verlauf", path: ["attackTime"], min: 0.005, max: 1,
    scale: "log", unit: "s" },
  shared("releaseTime"),
  shared("bassBoost"),
  shared("bassFrom")
];

const PARAMS_BY_SYNTHESIS = { string: STRING_PARAMS, bowed: BOWED_PARAMS };

// Regler für ein Instrument; leer, wenn es für sein Verfahren noch keine gibt.
export function paramsFor(instrument) {
  return PARAMS_BY_SYNTHESIS[instrument?.synthesis] ?? [];
}

// Anteil der Reglerstellung, der bei `off` für „aus“ steht (ganz links).
const OFF_SPAN = 0.04;

export function paramValue(instrument, param) {
  let value = instrument;
  for (const key of param.path) value = value?.[key];
  return value ?? null;
}

// Begrenzt auf den Bereich; bei `integer` ganzzahlig. Null bleibt null, wenn der Regler „aus“ kennt.
export function limitParam(param, value) {
  if (value === null || value === undefined) return param.off ? null : param.min;
  if (typeof value !== "number" || Number.isNaN(value)) return param.min;
  const v = Math.max(param.min, Math.min(param.max, value));
  return param.integer ? Math.round(v) : v;
}

// Neues Instrument-Objekt mit geändertem Wert; die Teilobjekte auf dem Weg werden kopiert, das alte bleibt unverändert.
export function withParam(instrument, param, value) {
  const set = (obj, [key, ...rest]) => ({ ...obj, [key]: rest.length ? set(obj?.[key] ?? {}, rest) : limitParam(param, value) });
  return set(instrument, param.path);
}

// Reglerstellung 0 … 1 für einen Wert und zurück, linear oder logarithmisch.
export function toPosition(param, value) {
  const span = param.off ? OFF_SPAN : 0;
  if (value === null || value === undefined) return 0;
  const v = limitParam(param, value);
  const t = param.scale === "log" ? Math.log(v / param.min) / Math.log(param.max / param.min)
    : (v - param.min) / (param.max - param.min);
  return span + (1 - span) * t;
}

export function fromPosition(param, position) {
  const span = param.off ? OFF_SPAN : 0;
  const p = Math.max(0, Math.min(1, position));
  if (param.off && p < span) return null;
  const t = span ? (p - span) / (1 - span) : p;
  const value = param.scale === "log" ? param.min * Math.pow(param.max / param.min, t)
    : param.min + (param.max - param.min) * t;
  return limitParam(param, value);
}

// Ein Schritt nach oben (+1) oder unten (−1) für ▲/▼: ein Hundertstel des Reglerwegs, bei `integer` eine ganze Zahl.
export function stepParam(param, value, direction) {
  if (param.integer) return limitParam(param, (value ?? param.min) + direction);
  if (value === null || value === undefined) return direction > 0 ? param.min : null;
  if (param.off && value <= param.min && direction < 0) return null;
  const next = fromPosition(param, toPosition(param, value) + direction * 0.01);
  return next === null ? param.min : next;
}

// Zahl mit drei gültigen Stellen und deutschem Komma in der Anzeige-Einheit, z. B. „12,0“; „aus“ bei null.
export function formatNumber(param, value) {
  if (value === null || value === undefined) return "aus";
  const shown = value * (param.factor ?? 1);
  if (param.integer) return String(Math.round(shown));
  if (shown === 0) return "0";
  const digits = Math.max(0, 2 - Math.floor(Math.log10(Math.abs(shown))));
  return shown.toFixed(Math.min(digits, 4)).replace(".", ",");
}

// Anzeige mit Einheit, z. B. „12,0 s“; „aus“ bei null.
export function formatParam(param, value) {
  if (value === null || value === undefined) return "aus";
  const text = formatNumber(param, value);
  return param.unit ? `${text} ${param.unit}` : text;
}

// Eingetippter Text in der Anzeige-Einheit (Komma oder Punkt) → Wert, auf den Bereich begrenzt. Leer oder „aus“
// ergibt null, wenn der Regler „aus“ kennt. Ohne lesbare Zahl `undefined`: dann bleibt der bisherige Wert.
export function parseParamInput(param, text) {
  const t = String(text).trim().toLowerCase().replace(",", ".");
  if (param.off && (t === "" || t === "aus")) return null;
  const number = Number.parseFloat(t);
  if (!Number.isFinite(number)) return undefined;
  return limitParam(param, number / (param.factor ?? 1));
}
