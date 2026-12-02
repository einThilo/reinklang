// Stimmungen kopieren/einfügen (Z3.5): Links über der Harmonieklaviatur nimmt eine Textbox Text im Format von
// „Stimmungen kopieren“ an, die Meldung darunter zeigt laufend, was erkannt wurde, oder die erste fehlerhafte Zeile.
// Neben der Meldung stehen Abbrechen und Hinzufügen, rechts die eigenen Stimmungen zum Kopieren (Z3.10). „Hinzufügen“ setzt die eingefügten oben in die eigenen; bei
// genau einer wird sie gewählt. Das Tuning bleibt, wie es ist. Die Rechnung liegt in `tuning.js`.

import { state, setStates } from "./state.js";
import { checkTuningText, addCustomTunings, customTuningsText } from "./tuning.js";

// Knopf „Stimmungen kopieren“ (Z3.9, Z3.5): legt den Text der Textbox in die Zwischenablage und zeigt kurz
// „Kopiert ✓“; geht das nicht, wird der Text markiert.
export function setupCopyButton(button, textBox) {
  const label = button.textContent;
  let timer = null;
  const selectText = () => {
    textBox.focus();
    textBox.select();
  };
  button.addEventListener("click", () => {
    if (!navigator.clipboard?.writeText) {
      selectText();
      return;
    }
    navigator.clipboard.writeText(textBox.value).then(() => {
      button.textContent = "Kopiert ✓";
      clearTimeout(timer);
      timer = setTimeout(() => { button.textContent = label; }, 1500);
    }, selectText);
  });
}

// Wert des Eintrags „Stimmungen kopieren/einfügen“ in der Stimmungsliste; kein Schlüssel einer Stimmung.
export const PASTE_ENTRY = "paste";
export const PASTE_LABEL = "📋 Stimmungen kopieren/einfügen";

// `panel` ist die Einfüge-Textbox mit Meldung, `side` der Teil rechts, `lockedControls` der Button „Stimmung“ und
// die Knöpfe ✎ (Z36), die ausgegraut sind, solange das Feld offen ist.
export function setupTuningPaste({ panel, side, lockedControls }) {
  const textBox = panel.querySelector("#tuning-paste-text");
  const message = panel.querySelector("#tuning-paste-message");
  const ownText = side.querySelector("#tuning-paste-own");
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
    side.hidden = !open;
    for (const control of lockedControls) control.classList.toggle("locked", open);
  }

  function open() {
    ownText.value = customTuningsText(state.customTunings);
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
  setupCopyButton(side.querySelector("#tuning-paste-copy"), ownText);
  // Ein Tipp außerhalb nimmt den Cursor heraus, damit die Bildschirmtastatur beim Spielen zugeht.
  document.addEventListener("pointerdown", event => {
    if (document.activeElement === textBox && event.target !== textBox) textBox.blur();
  }, { capture: true });

  return { open, isOpen: () => !panel.hidden };
}
