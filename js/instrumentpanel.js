// K13: Regler des gewählten Instruments im Instrument-Modul. Die Rechnung steht in instrumentparams.js; hier nur die
// Zeilen auf der Seite. Eine Änderung landet als neues Instrument-Objekt in `state.instrumentEdits` und gilt ab dem
// nächsten Anschlag, bis zum Neuladen. Variante (Prototyp `?regler=`): "schieber" (Vorgabe) oder "zahl" (▲/▼).
import { state, setState, onStateChange } from "./state.js";
import { INSTRUMENTS } from "./instruments.js";
import { paramsFor, paramValue, withParam, toPosition, fromPosition, stepParam, formatParam } from "./instrumentparams.js";
import { addRepeatOnHold } from "./repeat.js";

const SLIDER_STEPS = 1000;

function currentInstrument() {
  return state.instrumentEdits[state.instrument] ?? INSTRUMENTS[state.instrument];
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

// Eine Zeile: Name und Wert, darunter der Schieber bzw. Name oben und ▼ Wert ▲.
function buildRow(param, variant) {
  const row = element("div", "modul-row param-row");
  const head = element("div", "param-head");
  const valueText = element("span", "param-value");
  head.append(element("small", "", param.label), valueText);
  row.append(head);
  let update;
  if (variant === "zahl") {
    const down = element("button", "param-step", "▼");
    const up = element("button", "param-step", "▲");
    head.classList.add("param-steps");
    head.prepend(down);
    head.append(up);
    addRepeatOnHold(down, () => setValue(param, stepParam(param, paramValue(currentInstrument(), param), -1)));
    addRepeatOnHold(up, () => setValue(param, stepParam(param, paramValue(currentInstrument(), param), 1)));
    update = value => { valueText.textContent = formatParam(param, value); };
  } else {
    const slider = element("input", "param-slider");
    slider.type = "range";
    slider.min = 0;
    slider.max = SLIDER_STEPS;
    slider.step = 1;
    slider.addEventListener("input", () => setValue(param, fromPosition(param, slider.valueAsNumber / SLIDER_STEPS)));
    row.append(slider);
    update = value => {
      valueText.textContent = formatParam(param, value);
      slider.value = Math.round(toPosition(param, value) * SLIDER_STEPS);
    };
  }
  return { row, update: () => update(paramValue(currentInstrument(), param)) };
}

export function setupInstrumentPanel({ container, variant }) {
  let rows = [];

  function render() {
    container.replaceChildren();
    const params = paramsFor(currentInstrument());
    if (params.length === 0) {
      container.append(element("div", "modul-row param-none", "Noch keine Regler für dieses Verfahren"));
      rows = [];
      return;
    }
    let group = null;
    rows = params.map(param => {
      if (param.group !== group) {
        group = param.group;
        container.append(element("div", "param-group", group));
      }
      const r = buildRow(param, variant);
      container.append(r.row);
      return r;
    });
    const reset = element("button", "param-reset", "Zurücksetzen");
    reset.addEventListener("click", () => {
      const { [state.instrument]: _, ...rest } = state.instrumentEdits;
      setState("instrumentEdits", rest);
    });
    container.append(reset);
    rows.forEach(r => r.update());
  }

  onStateChange(["instrument"], render);
  onStateChange(["instrumentEdits"], () => rows.forEach(r => r.update()));
  render();
}
