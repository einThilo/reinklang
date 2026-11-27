// Schalter für Prototypen aus der Adresse (?name=wert). Es gelten nur die hier genannten Namen
// und Werte; alles andere ergibt null, also die Vorgabe. Beschreibung je Schalter: docs/aufgaben/<ID>.md.
// `diagnose` und `layout` werden in diagnose.js bzw. main.js gelesen.
export const SWITCHES = {
  // Z3.9: Anordnung im Anpass-Feld, Vorgabe „spalten“.
  anpassfeld: ["zeilen"]
};

export function readOptions(search, switches = SWITCHES) {
  const params = new URLSearchParams(search);
  const options = {};
  for (const [name, values] of Object.entries(switches)) {
    const value = params.get(name);
    options[name] = values.includes(value) ? value : null;
  }
  return options;
}
