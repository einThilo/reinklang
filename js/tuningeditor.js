// Stimmung anpassen (Z3.4, Z3.9): Eine fest hinterlegte Stimmung wird als eigene Kopie gleichen Namens angepasst,
// eine eigene direkt. Ein Tipp auf ein Haus der Harmonieklaviatur wählt dessen Grad zum Grundton; Grad 0 ist nicht
// änderbar. Jede Änderung klingt sofort, behalten wird sie erst mit „Speichern“ unter dem Namen aus dem Feld;
// „Abbrechen“ stellt Stimmung und eigene Stimmungen von vorher wieder her. Eigene Stimmungen gelten bis zum Neuladen.
// Die Textbox zeigt den Entwurf als eine Zeile und ist editierbar (Z3.10). Die Intervall-Liste öffnet sich mit dem Tipp auf ein Haus; ein Eintrag gilt
// sofort, ohne eigenen Klang, und die Liste bleibt offen. Sustain, Release und Hauptklaviatur bleiben nutzbar.

import { state, setState, setStates, onStateChange } from "./state.js";
import {
  TUNINGS, CUSTOM_PREFIX, findTuning, customTuningKey, copyTuning, withDegreeValue, centsToValue, formatCents,
  isValidTuningName, saveCustomTuning, formatTuningLine, parseTuningLine, stepCents,
  parseTuningValue
} from "./tuning.js";
import { addRepeatOnHold } from "./repeat.js";
import { INTERVALS } from "./intervals.js";
import { PASTE_ENTRY, PASTE_LABEL, setupCopyButton } from "./tuningpaste.js";

const NAME_HINT = "Erlaubt: Buchstaben, Ziffern, Leerzeichen und - _ . , ( ) + ' #";

// Angezeigter Name einer Stimmung (Z3.5): eigene mit „~“ direkt davor, damit man sie von fest hinterlegten gleichen
// Namens unterscheidet. Das „~“ gehört nicht zum Namen.
export function tuningLabel(key, customTunings) {
  const tuning = findTuning(key, customTunings);
  if (!tuning) return "";
  return key.startsWith(CUSTOM_PREFIX) ? `~${tuning.name}` : tuning.name;
}

// Einträge der Stimmungsliste in ihrer Reihenfolge: eigene Stimmungen oben, dann die fest hinterlegten, zuletzt
// „Stimmungen kopieren/einfügen“ (Z3.5). Angepasst wird über den Knopf ✎ daneben (Z36). Ein Eintrag: `{ value, name }`.
export function tuningListEntries(customTunings) {
  const own = Object.keys(customTunings).map((value) => ({ value, name: tuningLabel(value, customTunings) }));
  const builtIn = Object.entries(TUNINGS).map(([value, tuning]) => ({ value, name: tuning.name }));
  return [...own, ...builtIn, { value: PASTE_ENTRY, name: PASTE_LABEL }];
}

// Eigene Stimmungen ohne den Entwurf unter `key`: wieder mit dem Stand von `before`, sonst ohne ihn. Was inzwischen
// hinzukam (Einfügen beim Anpassen, Z36), bleibt.
export function withoutDraft(customTunings, key, before) {
  if (Object.hasOwn(before, key)) return { ...customTunings, [key]: before[key] };
  const { [key]: _, ...rest } = customTunings;
  return rest;
}

// Name, unter dem beim Wechsel zu einer anderen Stimmung gespeichert wird (Z36): der aus dem Namensfeld, wenn er
// gültig ist, sonst der vom Beginn des Anpassens.
export function nameOnSwitch(fieldName, startName) {
  return isValidTuningName(fieldName) ? fieldName.trim() : startName;
}

// Zeile der Textbox beim Anpassen (Z3.10): nur der Entwurf, mit dem Namen aus dem Namensfeld.
export function editorLine(draft, name) {
  return formatTuningLine({ name: name.trim(), values: draft.values });
}

// Prüft den Text der Textbox beim Anpassen (Z3.10): genau eine gültige Zeile, auch Grad 12 darf sich ändern.
// Ergebnis: `{ ok, message, tuning }`.
export function checkEditorLine(text) {
  const lines = text.split(/\r?\n/).filter(line => line.trim() !== "");
  if (lines.length === 0) return { ok: false, message: "Eine Zeile: Name | 12 Werte" };
  if (lines.length > 1) return { ok: false, message: "Nur eine Zeile: Name | 12 Werte" };
  const tuning = parseTuningLine(lines[0]);
  if (tuning.error) return { ok: false, message: tuning.error };
  return { ok: true, message: "", tuning };
}

// Grad eines Tons zum Grundton, 0 bis 11.
export function degreeOf(midi, rootMidi) {
  return (((midi - rootMidi) % 12) + 12) % 12;
}

// Cent eines Grads der Stimmung.
export function degreeCents(tuning, degree) {
  return 1200 * Math.log2(tuning.ratios[degree]);
}

// Stelle des Eintrags mit genau diesem Wert, sonst −1. Er wird hervorgehoben; nach einer freien Eingabe wie
// `386.31` also keiner. Cent-Werte zählen als Zahl (`300.0` ist `300.00`) und passen auch zu einem Verhältnis genau
// dieser Tonhöhe (`1200.00` zu 2/1, Z3.12), Verhältnisse zählen als Text.
export function currentIntervalIndex(intervals, value) {
  const isCents = text => text.includes(".");
  return intervals.findIndex((entry) =>
    isCents(value) ? Math.abs(entry.cents - Number(value)) < 1e-6 : entry.value === value);
}

// Passt kein Eintrag genau, steht in der Liste eine Linie zwischen den beiden Nachbarn des Werts (Z3.12): Stelle des
// höchsten Eintrags, der tiefer liegt (die Einträge sind aufsteigend sortiert), −1 unter allen, null wenn unlesbar.
export function lowerNeighborIndex(intervals, value) {
  const ratio = parseTuningValue(value);
  if (ratio === null) return null;
  const cents = 1200 * Math.log2(ratio);
  let index = -1;
  intervals.forEach((entry, i) => { if (entry.cents < cents - 1e-6) index = i; });
  return index;
}

// Abweichung eines Eintrags vom gleichstufigen Ton des Grads in Cent, mit dem Oktavverhältnis der Stimmung.
export function intervalDeviation(entry, degree, octaveRatio) {
  return entry.cents - degree * 1200 * Math.log2(octaveRatio) / 12;
}

// Unterscheidet einen echten Tipp auf die Liste von einem durchgereichten: Der Finger, der ein Haus antippt, öffnet
// die Liste schon beim Aufsetzen und lässt dann über einem Eintrag los. Ein Tipp zählt nur, wenn er auf der Liste
// aufgesetzt hat (`down`) und seit dem Öffnen (`reset`) noch nicht gezählt wurde.
export function createTapGuard() {
  let armed = false;
  return {
    reset() { armed = false; },
    down() { armed = true; },
    isTap() {
      const tap = armed;
      armed = false;
      return tap;
    }
  };
}

// Bedienung des Anpassens. `harmonyKeyboard` ist die Harmonieklaviatur, `panel` das Anpass-Feld rechts,
// `list` die Intervall-Liste, `strip` der Streifen rechts daneben mit ✓, ✕ und Cent-Feld, `onEnd` meldet das Ende
// (Speichern, Abbrechen, Wechsel der Stimmung) an die Module (Z36).
// Das Anpassen kann aktiv, aber ausgeblendet sein (`shown` falsch): Dann ist die Harmonieklaviatur ganz normal und
// das Anpass-Feld verborgen; mit `show(true)` geht es mit dem dann gültigen Grundton weiter (Z36).
export function setupTuningEditor({ harmonyKeyboard, panel, list, strip, onEnd }) {
  let editing = false;
  let shown = false;
  // Name der angepassten Stimmung beim Beginn; unter ihm wird beim Wechsel gespeichert, wenn das Namensfeld ungültig ist.
  let startName = null;
  // Tuning ein/aus und Automatik der Harmonieklaviatur (⇤, 1. oder fest), bevor das Anpassen nach vorn kam; sie kehren
  // zurück, sobald es nicht mehr vorn liegt (Z36).
  let harmonyBefore = null;
  // Schlüssel der Stimmung, die angepasst wird (die Arbeitskopie).
  let editingKey = null;
  // Gewählte Stimmung und eigene Stimmungen vor dem Anpassen; „Abbrechen“ stellt sie wieder her, „Speichern“
  // speichert in diese eigenen Stimmungen.
  let before = null;
  let selectedDegree = null;
  // Wert des Grads beim Öffnen der Liste; ✕ setzt ihn zurück.
  let valueBeforeList = null;

  const nameInput = panel.querySelector("#tuning-editor-name");
  const nameMessage = panel.querySelector("#tuning-editor-message");
  const saveButton = panel.querySelector("#tuning-editor-save");
  const textBox = panel.querySelector("#tuning-editor-text");
  const copyButton = panel.querySelector("#tuning-editor-copy");

  // Die Häuser schrumpfen, solange das Anpassen vorn liegt (CSS-Klasse „editing“).
  function markEditing() {
    harmonyKeyboard.rootElement.parentElement.classList.toggle("editing", editing && shown);
    panel.hidden = !(editing && shown);
  }

  // Fehlerhafte Zeile in der Textbox oder ungültiger Name: „Speichern“ ausgegraut, darunter eine Meldung.
  let lineError = null;
  function showCheck() {
    const message = lineError ?? (isValidTuningName(nameInput.value) ? null : NAME_HINT);
    saveButton.disabled = message !== null;
    nameMessage.hidden = message === null;
    nameMessage.textContent = message ?? "";
  }

  // Schreibt die Zeile neu (nach Änderungen über Namensfeld oder Liste); eine fehlerhafte Eingabe ist damit ersetzt.
  function showText() {
    textBox.value = editorLine(currentTuning(), nameInput.value);
    lineError = null;
    showCheck();
  }

  // Eingabe in der Textbox (Z3.10): Eine gültige Zeile klingt sofort, ihr Name steht im Namensfeld. Bei einer
  // fehlerhaften bleibt der letzte gültige Stand.
  function readText() {
    const result = checkEditorLine(textBox.value);
    lineError = result.ok ? null : result.message;
    if (result.ok) {
      nameInput.value = result.tuning.name;
      const { values, ratios } = result.tuning;
      setState("customTunings", { ...state.customTunings, [editingKey]: { name: currentTuning().name, values, ratios } });
    }
    showCheck();
  }

  // Beginnt das Anpassen. Eine fest hinterlegte Stimmung wird zuerst als eigene Arbeitskopie gleichen Namens angelegt;
  // eine eigene dieses Namens ist in `before` gesichert.
  function start() {
    before = { tuningMode: state.tuningMode, customTunings: state.customTunings };
    harmonyBefore = { useTuning: state.useTuning, harmonyMode: state.harmonyMode };
    const changes = { useTuning: true, harmonyMode: "manual" };
    if (!state.tuningMode.startsWith(CUSTOM_PREFIX)) {
      const copy = copyTuning(findTuning(state.tuningMode) ?? TUNINGS.thilo);
      const key = customTuningKey(copy.name);
      changes.customTunings = { ...state.customTunings, [key]: copy };
      changes.tuningMode = key;
    }
    setStates(changes);
    editing = true;
    shown = true;
    editingKey = state.tuningMode;
    selectedDegree = null;
    startName = currentTuning().name;
    nameInput.value = startName;
    showText();
    markEditing();
  }

  // Schließt eine offene Intervall-Liste wie ✕: Der Grad bekommt den Wert vom Öffnen zurück.
  function dropList() {
    if (list.hidden) return;
    if (selectedDegree !== null) applyValue(valueBeforeList);
    closeList();
  }

  function blurInputs() {
    if (document.activeElement === nameInput) nameInput.blur();
    if (document.activeElement === textBox) textBox.blur();
  }

  // Nach vorn: weiter mit dem gültigen Grundton, fest gewählt, Tuning an. Nach hinten: Liste abgebrochen, Feld verborgen,
  // Tuning ein/aus und Automatik wie vor dem Nach-vorn-Kommen.
  function show(front) {
    if (!editing || shown === front) return;
    if (front) {
      harmonyBefore = { useTuning: state.useTuning, harmonyMode: state.harmonyMode };
      setStates({ useTuning: true, harmonyMode: "manual" });
    } else {
      dropList();
      blurInputs();
    }
    shown = front;
    markEditing();
    if (!front) setStates(harmonyBefore);
  }

  function stop() {
    if (!editing) return;
    if (!list.hidden) closeList();
    blurInputs();
    const wasShown = shown;
    editing = false;
    shown = false;
    markEditing();
    if (wasShown) setStates(harmonyBefore);
    onEnd();
  }

  // Eine andere Stimmung wurde gewählt (Z36): Die angepasste wird gespeichert, eine offene Änderung in der
  // Intervall-Liste verfällt; die neue Wahl bleibt.
  function saveOnSwitch() {
    dropList();
    const name = nameOnSwitch(nameInput.value, startName);
    const rest = withoutDraft(state.customTunings, editingKey, before.customTunings);
    const customTunings = saveCustomTuning(rest, currentTuning(), name);
    stop();
    setState("customTunings", customTunings);
  }

  function cancel() {
    if (!editing) return;
    const customTunings = withoutDraft(state.customTunings, editingKey, before.customTunings);
    stop();
    setStates({ tuningMode: before.tuningMode, customTunings });
  }

  function save() {
    if (!editing || saveButton.disabled) return;
    const rest = withoutDraft(state.customTunings, editingKey, before.customTunings);
    const customTunings = saveCustomTuning(rest, currentTuning(), nameInput.value);
    stop();
    setStates({ customTunings, tuningMode: customTuningKey(nameInput.value.trim()) });
  }

  // Tipp auf ein Tonhaus beim Anpassen: wählt dessen Grad und öffnet die Liste, das Grundton-Haus nicht.
  function pressHouse(midi) {
    const degree = degreeOf(midi, state.rootMidi);
    if (degree === 0) return;
    selectedDegree = degree;
    openList();
  }

  panel.querySelector("#tuning-editor-cancel").addEventListener("click", cancel);
  saveButton.addEventListener("click", save);
  setupCopyButton(copyButton, textBox);
  nameInput.addEventListener("input", showText);
  textBox.addEventListener("input", readText);
  // Enter schließt die Eingabe, statt eine zweite Zeile anzufangen.
  for (const input of [nameInput, textBox]) {
    input.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      input.blur();
    });
  }

  // --- Intervall-Liste ---
  const degreeLabel = strip.querySelector("#interval-degree");
  const centsInput = strip.querySelector("#interval-cents");
  let rows = null;
  const tapGuard = createTapGuard();

  function currentTuning() {
    return findTuning(editingKey, state.customTunings);
  }

  // Die Einträge entstehen beim ersten Öffnen, oben die höchsten (Z3.12); `rows` folgt der Reihenfolge von INTERVALS
  // (aufsteigend). Oben die Namen groß und rechts die Abweichung vom gleichstufigen Ton des Grads, darunter klein Wert
  // und Cent.
  function buildRows() {
    rows = INTERVALS.map((entry, index) => {
      const row = document.createElement("div");
      row.className = "interval";
      row.dataset.index = String(index);
      const top = document.createElement("div");
      top.className = "interval-top";
      const names = document.createElement("div");
      names.className = "interval-names";
      const namesText = document.createElement("span");
      namesText.textContent = entry.names.join(" / ");
      names.appendChild(namesText);
      const deviation = document.createElement("span");
      deviation.className = "interval-deviation";
      top.append(names, deviation);
      // Darunter links klein der Wert, rechts unter der Abweichung der Cent-Wert zum Grundton (Z3.12).
      const detail = document.createElement("div");
      detail.className = "interval-detail";
      const value = document.createElement("span");
      value.textContent = entry.value;
      const cents = document.createElement("span");
      cents.className = "interval-root-cents";
      cents.textContent = `${entry.cents.toFixed(2)} ct`;
      detail.append(value, cents);
      row.append(top, detail);
      return row;
    });
    list.append(...[...rows].reverse());
  }

  // Abweichungen zum gleichstufigen Ton des gewählten Grads.
  function showDeviations() {
    const octave = currentTuning().ratios[12];
    rows.forEach((row, index) => {
      row.querySelector(".interval-deviation").textContent =
        formatCents(intervalDeviation(INTERVALS[index], selectedDegree, octave), 2);
    });
  }

  // Laufschrift im gewählten Eintrag: Der umbrochene Name läuft nach oben und zurück, nur wenn er nicht in eine
  // Zeile passt.
  function startTicker(row) {
    const names = row.querySelector(".interval-names");
    names.classList.add("ticker");
    const distance = names.firstChild.offsetHeight - names.clientHeight;
    if (distance <= 0) return;
    names.style.setProperty("--ticker-distance", `-${distance}px`);
    names.style.setProperty("--ticker-duration", `${Math.max(3, distance / 15)}s`);
    names.classList.add("ticker-running");
  }

  function stopTicker(row) {
    row.querySelector(".interval-names").classList.remove("ticker", "ticker-running");
  }

  // Hebt den Eintrag mit genau dem Wert des Grads hervor und schreibt das Cent-Feld.
  function showValue() {
    const tuning = currentTuning();
    const current = currentIntervalIndex(INTERVALS, tuning.values[selectedDegree - 1]);
    rows.forEach((row, index) => {
      const wasCurrent = row.classList.contains("current");
      row.classList.toggle("current", index === current);
      if (wasCurrent && index !== current) stopTicker(row);
      if (!wasCurrent && index === current) startTicker(row);
      row.classList.remove("gap-above", "gap-below");
    });
    // Passt kein Eintrag genau, eine türkise Linie zwischen den Nachbarn (Z3.12): über dem nächsttieferen Eintrag,
    // unter allen Werten am Ende der Liste.
    if (current === -1) {
      const lower = lowerNeighborIndex(INTERVALS, tuning.values[selectedDegree - 1]);
      if (lower >= 0) rows[lower].classList.add("gap-above");
      else if (lower === -1) rows[0].classList.add("gap-below");
    }
    centsInput.value = degreeCents(tuning, selectedDegree).toFixed(2);
  }

  function openList() {
    if (!rows) buildRows();
    list.hidden = false;
    strip.hidden = false;
    degreeLabel.textContent = `Grad ${selectedDegree}`;
    const tuning = currentTuning();
    valueBeforeList = tuning.values[selectedDegree - 1];
    tapGuard.reset();
    showDeviations();
    showValue();
    scrollToValue(valueBeforeList);
  }

  // Scrollt die Liste so, dass der Eintrag mit genau dem Wert mittig steht, sonst die Linie zwischen seinen Nachbarn.
  function scrollToValue(value) {
    const current = currentIntervalIndex(INTERVALS, value);
    if (current >= 0) {
      const row = rows[current];
      list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
      return;
    }
    const lower = lowerNeighborIndex(INTERVALS, value);
    if (lower === null) return;
    const line = lower >= 0 ? rows[lower].offsetTop : rows[0].offsetTop + rows[0].offsetHeight;
    list.scrollTop = line - list.clientHeight / 2;
  }

  function closeList() {
    if (document.activeElement === centsInput) centsInput.blur();
    list.hidden = true;
    strip.hidden = true;
    selectedDegree = null;
  }

  // `scroll`: Die Liste folgt dem Wert (Cent-Feld, ▲/▼, Z3.12), nicht aber beim Tipp auf einen Eintrag.
  function applyValue(value, { scroll = false } = {}) {
    const tuning = withDegreeValue(currentTuning(), selectedDegree, value);
    setState("customTunings", { ...state.customTunings, [editingKey]: tuning });
    showValue();
    showText();
    if (scroll) scrollToValue(value);
  }

  // Ein Tipp (nicht ein Wischen) auf einen Eintrag übernimmt dessen Wert, aber nur, wenn er auf der Liste begonnen
  // hat (siehe `createTapGuard`).
  list.addEventListener("pointerdown", () => tapGuard.down());
  list.addEventListener("click", event => {
    const row = event.target.closest(".interval");
    if (tapGuard.isTap() && row && selectedDegree !== null) applyValue(INTERVALS[Number(row.dataset.index)].value);
  });

  // ✓ übernimmt die Änderungen, ✕ setzt den Grad auf den Wert beim Öffnen zurück; beide schließen die Liste.
  // Ein Tipp anderswo auf den Streifen bewirkt nichts.
  strip.addEventListener("pointerdown", event => {
    if (event.target !== centsInput) event.preventDefault();
  });
  strip.querySelector("#interval-accept").addEventListener("click", () => {
    if (document.activeElement === centsInput) centsInput.blur();
    closeList();
  });
  strip.querySelector("#interval-close").addEventListener("click", () => {
    if (document.activeElement === centsInput) centsInput.blur();
    if (selectedDegree !== null) applyValue(valueBeforeList);
    closeList();
  });

  // ▲/▼ (Z3.12): auf die nächste ganze Cent-Zahl, Halten wiederholt wie beim Stimmton.
  for (const [id, direction] of [["#interval-up", 1], ["#interval-down", -1]]) {
    addRepeatOnHold(strip.querySelector(id), () => {
      if (selectedDegree !== null) applyValue(stepCents(degreeCents(currentTuning(), selectedDegree), direction), { scroll: true });
    });
  }

  // Das Cent-Feld übernimmt beim Abschicken (Enter oder Tipp außerhalb), wie der Stimmton; begrenzt auf 0–2400.
  centsInput.addEventListener("change", () => {
    const value = centsInput.value === "" ? null : centsToValue(Number(centsInput.value));
    if (value !== null && selectedDegree !== null) applyValue(value, { scroll: true });
    else if (selectedDegree !== null) showValue();
  });
  centsInput.addEventListener("keydown", event => {
    if (event.key === "Enter") centsInput.blur();
  });
  document.addEventListener("pointerdown", event => {
    if (document.activeElement === centsInput && event.target !== centsInput) centsInput.blur();
    if (document.activeElement === nameInput && event.target !== nameInput) nameInput.blur();
    if (document.activeElement === textBox && event.target !== textBox) textBox.blur();
  }, { capture: true });

  // Wahl einer anderen Stimmung beendet das Anpassen mit Speichern (Z36). „Stimmung aus“ beendet es nicht.
  onStateChange(["tuningMode"], () => {
    if (editing && state.tuningMode !== editingKey) saveOnSwitch();
  });

  return { start, show, pressHouse, isShown: () => editing && shown };
}
