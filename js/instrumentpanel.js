// K13: Regler des gewählten Instruments im Instrument-Modul. Die Rechnung steht in instrumentparams.js; hier nur die
// Seite. Eine Änderung landet als neues Instrument-Objekt in `state.instrumentEdits` und gilt ab dem nächsten
// Anschlag, bis zum Neuladen.
//
// Kacheln: je Einstellung ein Knopf mit Name und Wert, so viele je Zeile wie passen; Gruppen-Überschriften als
// schmale Trennzeile. Ein Tipp öffnet das Einstell-Overlay über dem Modulfeld, in vier Zeilen: ✕ (Wert vom Öffnen
// zurück) Name ✓ (schließen); Erklärsatz (zwei Zeilen, länger läuft er nach oben und zurück); ▼ Zahlenfeld Standard
// ▲; ▼ Schieber ▲ (▼ und ▲ über beide Zeilen). Schieber nur dort, weil er sich beim Scrollen verstellt.
// „Zurücksetzen“ am Ende zweistufig wie ✕ (Z15): erster Tipp rot, zweiter setzt alle Werte zurück, jeder Druck
// woanders macht ihn wieder grau.
import { state, setState, onStateChange } from "./state.js";
import { INSTRUMENTS } from "./instruments.js";
import { paramsFor, paramValue, withParam, toPosition, fromPosition, stepParam, formatParam, formatNumber,
  parseParamInput } from "./instrumentparams.js";
import { addRepeatOnHold } from "./repeat.js";

const SLIDER_STEPS = 1000;

function currentInstrument() {
  return state.instrumentEdits[state.instrument] ?? INSTRUMENTS[state.instrument];
}

function currentValue(param) {
  return paramValue(currentInstrument(), param);
}

function setValue(param, value) {
  const key = state.instrument;
  setState("instrumentEdits", { ...state.instrumentEdits, [key]: withParam(currentInstrument(), param, value) });
}

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

// Eine Kachel: Name und Wert; ein Tipp öffnet das Overlay.
function buildTile(param, open) {
  const tile = element("button", "param-tile");
  const valueText = element("span", "param-value");
  tile.append(element("span", "param-name", param.label), valueText);
  tile.addEventListener("click", () => open(param));
  return { tile, update: () => { valueText.textContent = formatParam(param, currentValue(param)); } };
}

// Erklärsatz: Passt er nicht in seine Höhe, läuft er nach oben und zurück (wie in der Intervall-Liste).
function startTicker(box) {
  const text = box.firstChild;
  box.classList.remove("ticker-running");
  const distance = text.offsetHeight - box.clientHeight;
  if (distance <= 1) return;
  box.style.setProperty("--ticker-distance", `-${distance}px`);
  box.style.setProperty("--ticker-duration", `${Math.max(4, distance / 8)}s`);
  box.classList.add("ticker-running");
}

// Das Einstell-Overlay; `show(param)` öffnet es für einen Regler, `update()` zeigt den aktuellen Wert.
function buildOverlay(overlay) {
  let param = null;
  let before = null;
  const cancel = element("button", "param-cancel", "✕");
  const title = element("div", "param-title");
  const done = element("button", "param-done", "✓");
  const help = element("div", "param-help");
  const helpText = element("span");
  help.append(helpText);
  const input = element("input", "param-input");
  input.type = "text";
  input.inputMode = "decimal";
  input.autocomplete = "off";
  const unit = element("span", "param-unit");
  const field = element("label", "param-field");
  field.append(input, unit);
  const down = element("button", "param-step param-down", "▼");
  const up = element("button", "param-step param-up", "▲");
  const slider = element("input", "param-slider");
  slider.type = "range";
  slider.min = 0;
  slider.max = SLIDER_STEPS;
  slider.step = 1;
  const standard = element("button", "param-standard", "Standard");
  const head = element("div", "param-overlay-head");
  head.append(cancel, title, done);
  overlay.replaceChildren(head, help, down, field, standard, up, slider);

  const close = () => {
    param = null;
    overlay.hidden = true;
  };
  addRepeatOnHold(down, () => param && setValue(param, stepParam(param, currentValue(param), -1)));
  addRepeatOnHold(up, () => param && setValue(param, stepParam(param, currentValue(param), 1)));
  slider.addEventListener("input", () => setValue(param, fromPosition(param, slider.valueAsNumber / SLIDER_STEPS)));
  const commit = () => {
    if (!param) return;
    const value = parseParamInput(param, input.value);
    if (value !== undefined) setValue(param, value);
    update();
  };
  input.addEventListener("change", commit);
  input.addEventListener("keydown", event => { if (event.key === "Enter") input.blur(); });
  standard.addEventListener("click", () => setValue(param, paramValue(INSTRUMENTS[state.instrument], param)));
  cancel.addEventListener("click", () => {
    if (param) setValue(param, before);
    close();
  });
  done.addEventListener("click", close);

  function update() {
    if (!param) return;
    const value = currentValue(param);
    if (document.activeElement !== input) input.value = formatNumber(param, value);
    unit.textContent = value === null ? "" : param.unit ?? "";
    slider.value = Math.round(toPosition(param, value) * SLIDER_STEPS);
  }
  function show(p) {
    param = p;
    before = currentValue(p);
    title.textContent = p.label;
    helpText.textContent = p.help ?? "";
    overlay.hidden = false;
    update();
    startTicker(help);
  }
  close();
  return { show, update, close };
}

// „Zurücksetzen“: erster Tipp rot, zweiter setzt alle Werte des Instruments zurück.
function buildReset() {
  const button = element("button", "param-reset", "Zurücksetzen");
  let armed = false;
  const setArmed = value => {
    armed = value;
    button.classList.toggle("armed", armed);
    button.textContent = armed ? "Nochmal tippen: alles zurücksetzen" : "Zurücksetzen";
  };
  // In der Einfangphase, damit Elemente, die das Ereignis selbst abfangen, trotzdem zurücksetzen.
  document.addEventListener("pointerdown", event => {
    if (armed && !button.contains(event.target)) setArmed(false);
  }, true);
  button.addEventListener("click", () => {
    if (!armed) {
      setArmed(true);
      return;
    }
    setArmed(false);
    const { [state.instrument]: _, ...rest } = state.instrumentEdits;
    setState("instrumentEdits", rest);
  });
  return button;
}

export function setupInstrumentPanel({ container, overlay }) {
  let rows = [];
  const editor = buildOverlay(overlay);

  function render() {
    editor.close();
    container.replaceChildren();
    const params = paramsFor(currentInstrument());
    rows = [];
    if (params.length === 0) {
      container.append(element("div", "param-none", "Noch keine Regler für dieses Verfahren"));
      return;
    }
    let group = null;
    for (const param of params) {
      if (param.group !== group) {
        group = param.group;
        container.append(element("div", "param-group", group));
      }
      const r = buildTile(param, editor.show);
      container.append(r.tile);
      rows.push(r);
    }
    container.append(buildReset());
    rows.forEach(r => r.update());
  }

  onStateChange(["instrument"], render);
  onStateChange(["instrumentEdits"], () => {
    rows.forEach(r => r.update());
    editor.update();
  });
  render();
}
