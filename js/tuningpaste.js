// Stimmungen einfügen (Z3.5): Ein Einfüge-Feld an der Stelle des Anpass-Felds nimmt Text im Format von „Stimmungen
// kopieren“ an. Die Meldungszeile zeigt laufend, was erkannt wurde, oder die erste fehlerhafte Zeile. „Hinzufügen“
// setzt die Stimmungen oben in die eigenen; bei genau einer wird sie gewählt. Das Tuning bleibt, wie es ist.
// Die Rechnung liegt in `tuning.js`.

import { state, setStates } from "./state.js";
import { checkTuningText, addCustomTunings } from "./tuning.js";

// Wert des Eintrags „Stimmungen kopieren/einfügen“ in der Stimmungsliste; kein Schlüssel einer Stimmung.
export const PASTE_ENTRY = "paste";
export const PASTE_LABEL = "📋 Stimmungen kopieren/einfügen";

// `panel` ist das Einfüge-Feld, `tuningControl` der Button „Stimmung“, der ausgegraut ist, solange es offen ist.
export function setupTuningPaste({ panel, tuningControl }) {
  const textBox = panel.querySelector("#tuning-paste-text");
  const message = panel.querySelector("#tuning-paste-message");
  const addButton = panel.querySelector("#tuning-paste-add");
  let result = checkTuningText("");

  function check() {
    result = checkTuningText(textBox.value);
    message.textContent = result.message;
    message.classList.toggle("error", !result.ok && textBox.value.trim() !== "");
    addButton.disabled = !result.ok;
  }

  function show(open) {
    panel.hidden = !open;
    tuningControl.classList.toggle("locked", open);
  }

  function open() {
    textBox.value = "";
    check();
    show(true);
  }

  function close() {
    if (document.activeElement === textBox) textBox.blur();
    show(false);
  }

  function add() {
    check();
    if (!result.ok) return;
    const { customTunings, keys } = addCustomTunings(state.customTunings, result.tunings);
    close();
    setStates(keys.length === 1 ? { customTunings, tuningMode: keys[0] } : { customTunings });
  }

  textBox.addEventListener("input", check);
  addButton.addEventListener("click", add);
  panel.querySelector("#tuning-paste-cancel").addEventListener("click", close);
  // Ein Tipp außerhalb nimmt den Cursor heraus, damit die Bildschirmtastatur beim Spielen zugeht.
  document.addEventListener("pointerdown", event => {
    if (document.activeElement === textBox && event.target !== textBox) textBox.blur();
  }, { capture: true });

  return { open, isOpen: () => !panel.hidden };
}
