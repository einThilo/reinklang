// K13: Regler des gewählten Instruments im Instrument-Modul. Die Rechnung steht in instrumentparams.js; hier nur die
// Seite. Eine Änderung landet als neues Instrument-Objekt in `state.instrumentEdits` und gilt ab dem nächsten
// Anschlag, bis zum Neuladen.
//
// Liste: je Zeile ▼ Name Wert ▲. Ein Tipp auf Name oder Wert öffnet das Einstell-Overlay über dem Modulfeld: ✕ (Wert
// vom Öffnen zurück), Name, ✓ (schließen); ▼ Zahlenfeld ▲; Schieber; „Standard“ (nur dieser Wert). Schieber nur
// dort, weil er sich in der scrollbaren Liste beim Scrollen verstellt. „Zurücksetzen“ am Ende der Liste zweistufig
// wie ✕ (Z15): erster Tipp rot, zweiter setzt alle Werte zurück, jeder Druck woanders macht ihn wieder grau.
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

function stepButton(param, direction) {
  const button = element("button", "param-step", direction > 0 ? "▲" : "▼");
  addRepeatOnHold(button, () => setValue(param, stepParam(param, currentValue(param), direction)));
  return button;
}

// Eine Zeile der Liste: ▼, Name und Wert (Tipp öffnet das Overlay), ▲.
function buildRow(param, open) {
  const row = element("div", "modul-row param-row");
  const tap = element("div", "param-tap");
  const valueText = element("span", "param-value");
  tap.append(element("small", "", param.label), valueText);
  tap.addEventListener("click", () => open(param));
  row.append(stepButton(param, -1), tap, stepButton(param, 1));
  return { row, update: () => { valueText.textContent = formatParam(param, currentValue(param)); } };
}

// Das Einstell-Overlay; `show(param)` öffnet es für einen Regler, `update()` zeigt den aktuellen Wert.
function buildOverlay(overlay) {
  let param = null;
  let before = null;
  const cancel = element("button", "param-cancel", "✕");
  const title = element("div", "param-title");
  const done = element("button", "param-done", "✓");
  const input = element("input", "param-input");
  input.type = "text";
  input.inputMode = "decimal";
  input.autocomplete = "off";
  const unit = element("span", "param-unit");
  const field = element("label", "param-field");
  field.append(input, unit);
  const down = element("button", "param-step", "▼");
  const up = element("button", "param-step", "▲");
  const slider = element("input", "param-slider");
  slider.type = "range";
  slider.min = 0;
  slider.max = SLIDER_STEPS;
  slider.step = 1;
  const standard = element("button", "param-standard", "Standard");
  const head = element("div", "param-overlay-head");
  head.append(cancel, title, done);
  const line = element("div", "param-overlay-line");
  line.append(down, field, up);
  overlay.replaceChildren(head, line, slider, standard);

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
    overlay.hidden = false;
    update();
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
      container.append(element("div", "modul-row param-none", "Noch keine Regler für dieses Verfahren"));
      return;
    }
    let group = null;
    for (const param of params) {
      if (param.group !== group) {
        group = param.group;
        container.append(element("div", "param-group", group));
      }
      const r = buildRow(param, editor.show);
      container.append(r.row);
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
