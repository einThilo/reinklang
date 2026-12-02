// K13: Regler des gewählten Instruments im Instrument-Modul. Die Rechnung steht in instrumentparams.js; hier nur die
// Seite. Eine Änderung landet als neues Instrument-Objekt in `state.instrumentEdits` und gilt ab dem nächsten
// Anschlag, bis zum Neuladen.
//
// Kacheln: je Einstellung ein quadratischer Knopf mit Name und Wert, so viele je Zeile wie passen; ein zu langer Name
// läuft nach oben und zurück, ein zu langer Wert waagrecht; über dem Wert ein Mini-Schieber nur zur Anzeige der
// Stellung. Gruppen-Überschriften als Trennzeile; Kachel und Überschrift tragen ihre Gruppe
// (data-group, Farbe im CSS), das Overlay die des geöffneten Reglers. Ein Tipp öffnet das Einstell-Overlay über dem Modulfeld, in vier Zeilen: ✕ (Wert vom
// Öffnen zurück) Name (bis zwei Zeilen, länger läuft er) ✓ (schließen); Erklärsatz
// (nimmt die freie Höhe, von Hand scrollbar); ◀ Zahlenfeld Standard ▶; ◀ Schieber ▶ (◀ und ▶ über beide Zeilen,
// zeigen, wohin sich der Schieber bewegt). Schieber nur dort, weil er sich beim Scrollen verstellt.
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

// Laufschrift: Ein Kasten mit einem <span> darin. Passt der Text nicht hinein, läuft er nach oben (oder mit
// `sideways` nach links) und zurück, wie die Namen in der Intervall-Liste. Ohne Platz (ausgeblendet) läuft nichts.
function tickerBox(className, text = "", sideways = false) {
  const box = element("span", `${className} ticker-box${sideways ? " ticker-x" : ""}`);
  box.append(element("span", "", text));
  return box;
}

function startTicker(box) {
  const text = box.firstChild;
  box.classList.remove("ticker-running");
  const sideways = box.classList.contains("ticker-x");
  const distance = sideways ? text.offsetWidth - box.clientWidth : text.offsetHeight - box.clientHeight;
  if (distance <= 1 || box.clientHeight === 0) return;
  box.style.setProperty("--ticker-distance", `-${distance}px`);
  box.style.setProperty("--ticker-duration", `${Math.max(3, distance / 12)}s`);
  box.classList.add("ticker-running");
}

// Eine Kachel: Name und Wert; ein Tipp öffnet das Overlay.
function buildTile(param, open) {
  const tile = element("button", "param-tile");
  tile.dataset.group = param.group;
  const name = tickerBox("param-name", param.label);
  const meter = element("span", "param-meter");
  const dot = element("span", "param-meter-dot");
  meter.append(dot);
  const value = tickerBox("param-value", "", true);
  tile.append(name, meter, value);
  tile.addEventListener("click", () => open(param));
  return {
    tile,
    update: () => {
      const current = currentValue(param);
      dot.style.setProperty("--pos", toPosition(param, current));
      const text = formatParam(param, current);
      if (value.firstChild.textContent === text) return;
      value.firstChild.textContent = text;
      startTicker(value);
    },
    ticker: () => { startTicker(name); startTicker(value); },
  };
}

// Das Einstell-Overlay; `show(param)` öffnet es für einen Regler, `update()` zeigt den aktuellen Wert.
function buildOverlay(overlay) {
  let param = null;
  let before = null;
  const cancel = element("button", "param-cancel", "✕");
  const title = tickerBox("param-title");
  const done = element("button", "param-done", "✓");
  const help = element("div", "param-help");
  const input = element("input", "param-input");
  input.type = "text";
  input.inputMode = "decimal";
  input.autocomplete = "off";
  // Die Einheit steht auf der oberen Rahmenlinie des Zahlenfelds; ist sie zu lang, läuft sie waagrecht.
  const unit = tickerBox("param-unit", "", true);
  const field = element("label", "param-field");
  field.append(unit, input);
  const down = element("button", "param-step param-down", "◀");
  const up = element("button", "param-step param-up", "▶");
  const slider = element("input", "param-slider");
  slider.type = "range";
  slider.min = 0;
  slider.max = SLIDER_STEPS;
  slider.step = 1;
  const standard = element("button", "param-standard", "↺ Standard");
  const head = element("div", "param-overlay-head");
  head.append(cancel, title, done);
  // Ein innerer Rahmen trägt das Raster: Seine Schrift richtet sich nach der Größe des Overlays (Container-Einheiten).
  const body = element("div", "param-overlay-body");
  body.append(head, help, down, field, standard, up, slider);
  overlay.replaceChildren(body);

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

  function update(force = false) {
    if (!param) return;
    const value = currentValue(param);
    if (document.activeElement !== input) input.value = formatNumber(param, value);
    const unitText = value === null ? "" : param.unit ?? "";
    if (force || unit.firstChild.textContent !== unitText) {
      unit.firstChild.textContent = unitText;
      unit.hidden = unitText === "";
      startTicker(unit);
    }
    slider.value = Math.round(toPosition(param, value) * SLIDER_STEPS);
  }
  function show(p) {
    param = p;
    before = currentValue(p);
    overlay.dataset.group = p.group;
    title.firstChild.textContent = p.label;
    help.textContent = p.help ?? "";
    overlay.hidden = false;
    help.scrollTop = 0;
    update(true);
    startTicker(title);
  }
  close();
  return { show, update, close, isOpen: () => param !== null };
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
        const heading = element("div", "param-group", group);
        heading.dataset.group = group;
        container.append(heading);
      }
      const r = buildTile(param, editor.show);
      container.append(r.tile);
      rows.push(r);
    }
    container.append(buildReset());
    rows.forEach(r => r.update());
    rows.forEach(r => r.ticker());
  }

  // Laufschrift der Namen neu messen, sobald sich die Größe ändert, auch beim Einblenden des Moduls.
  new ResizeObserver(() => rows.forEach(r => r.ticker())).observe(container);

  onStateChange(["instrument"], render);
  onStateChange(["instrumentEdits"], () => {
    rows.forEach(r => r.update());
    editor.update();
  });
  render();
  return { isOverlayOpen: editor.isOpen };
}
