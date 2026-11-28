// Startfläche „Tippen zum Starten“ (S2.2) mit Logo, Name und Tutorial (Z21). Der Browser lässt den Klang erst
// nach einer Nutzeraktion zu, und bei Berührung zählt erst das Loslassen; der erste Tipp gilt deshalb der Fläche.
// Das Tutorial öffnet „?“ oben rechts; schließen kann es nur „✕“, ein Tipp sonst lässt den Kreis aufleuchten.
// Varianten (Prototyp, ?tutorial=…): a Beschriftete Karte, b Nummern mit Legende, c Blättern mit Scheinwerfer,
// g Antippen erklärt. Beschreibung: docs/aufgaben/Z21.md.

// Die Bereiche in der Reihenfolge des Tutorials. `targets` sind Selektoren der App; mehrere ergeben einen
// gemeinsamen Rahmen.
export const TOPICS = [
  {
    targets: ["#keyboard"],
    title: "Spielen",
    text: "Einfach Klavier spielen.",
  },
  {
    targets: ["#keyboard-tools"],
    title: "Klaviatur",
    text: "Verschieben: < > um einen Halbton, << >> um eine Oktave. Tastenanzahl ändern mit − und +.",
  },
  {
    targets: ["#harmony-keyboard"],
    title: "Grundton-Tasten",
    text: "Grundton tippen: Die Klaviatur wird relativ zum Grundton umgestimmt, abhängig von der gewählten " +
      "Stimmung. Wechseln geht jederzeit beim Spielen. Automatische Grundton-Wahl mit ⇤: der tiefste gespielte " +
      "Ton; mit 1.: der erste Ton nach einer Pause.",
  },
  {
    targets: ["#btn-sustain", "#btn-release"],
    title: "Sustain und Release",
    text: "Sustain gedrückt halten wirkt wie das Pedal am Klavier. Kurz tippen schaltet Sustain ein: Gespielte " +
      "Töne klingen weiter, bis Release sie beendet. Liegen beim Tippen Tasten, bleiben genau diese liegen.",
  },
  {
    targets: ["#tuning"],
    title: "Stimmung",
    text: "Wie die Töne relativ zum Grundton ausgerichtet werden. Stimmungen sind am Ende der Liste anpassbar.",
  },
  {
    targets: ["#pitch", "#transpose"],
    title: "Stimmton und Transposition",
    text: "Kammerton in Hz, Transposition in Halbtönen.",
  },
];

export const TUTORIAL_VARIANTS = ["a", "b", "c", "g"];

// Kleinstes Rechteck um alle Rechtecke ({left, top, right, bottom}); null bei keinem.
export function unionRect(rects) {
  if (rects.length === 0) return null;
  return {
    left: Math.min(...rects.map(r => r.left)),
    top: Math.min(...rects.map(r => r.top)),
    right: Math.max(...rects.map(r => r.right)),
    bottom: Math.max(...rects.map(r => r.bottom)),
  };
}

function overlapArea(a, b) {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

// Lage für ein Textfeld der Größe {width, height} an einem Bereich `anchor`. Probiert die Lagen aus `order`
// („inside“ in einer Ecke des Bereichs, nur wenn es hineinpasst; „below“, „above“, „right“, „left“ daneben), jeweils
// in den Bildschirm `view` ({width, height}) geschoben. Genommen wird die erste ohne Überlappung mit `taken`
// (und, außer bei „inside“, mit dem Bereich selbst), sonst die mit der kleinsten. Ergebnis: Rechteck {left, top, right, bottom}.
export function placeBox(size, anchor, taken, view, order = ["inside", "below", "above", "right", "left"],
  gap = 6) {
  const fitsInside = size.width + 2 * gap <= anchor.right - anchor.left &&
    size.height + 2 * gap <= anchor.bottom - anchor.top;
  const insideLeft = [anchor.left + gap, anchor.right - gap - size.width];
  const insideTop = [anchor.top + gap, anchor.bottom - gap - size.height];
  const spots = {
    // vier Ecken: oben links, oben rechts, unten links, unten rechts
    inside: fitsInside ? insideTop.flatMap(top => insideLeft.map(left => ({ left, top }))) : [],
    below: [{ left: anchor.left, top: anchor.bottom + gap }],
    above: [{ left: anchor.left, top: anchor.top - gap - size.height }],
    right: [{ left: anchor.right + gap, top: anchor.top }],
    left: [{ left: anchor.left - gap - size.width, top: anchor.top }],
  };
  let best = null;
  for (const [name, spot] of order.flatMap(name => spots[name].map(spot => [name, spot]))) {
    const left = Math.max(gap, Math.min(spot.left, view.width - gap - size.width));
    const top = Math.max(gap, Math.min(spot.top, view.height - gap - size.height));
    const box = { left, top, right: left + size.width, bottom: top + size.height };
    // Außerhalb des Bereichs soll das Feld ihn auch nicht verdecken.
    const avoid = name === "inside" ? taken : [...taken, anchor];
    const overlap = avoid.reduce((sum, other) => sum + overlapArea(box, other), 0);
    if (overlap === 0) return box;
    if (!best || overlap < best.overlap) best = { box, overlap };
  }
  return best ? best.box : null;
}

// Seite beim Blättern (Variante c): bleibt zwischen 0 und count − 1.
export function turnPage(index, delta, count) {
  return Math.max(0, Math.min(count - 1, index + delta));
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setRect(node, rect) {
  node.style.left = rect.left + "px";
  node.style.top = rect.top + "px";
  node.style.width = rect.right - rect.left + "px";
  node.style.height = rect.bottom - rect.top + "px";
}

// Fläche eines Elements; hat es keine eigene (z. B. „display: contents“ im Layout block4), die seiner Kinder.
function measureElement(node) {
  const r = node.getBoundingClientRect();
  if (r.width > 0 && r.height > 0) return r;
  return unionRect([...node.children].map(measureElement).filter(Boolean));
}

// Gemessene Bereiche: je Thema der Rahmen um seine Elemente.
function measureTopics() {
  return TOPICS.map(topic => {
    const rects = topic.targets
      .map(selector => document.querySelector(selector))
      .filter(Boolean)
      .map(measureElement)
      .filter(Boolean);
    return { ...topic, rect: unionRect(rects) };
  }).filter(topic => topic.rect);
}

// Textfeld mit Überschrift und Text, gemessen und an den Bereich gelegt.
function addTextBox(layer, topic, taken, view, order, width, prefix = "") {
  const box = element("div", "tut-box");
  box.append(element("b", "", prefix + topic.title), element("span", "", " " + topic.text));
  box.style.width = width + "px";
  layer.appendChild(box);
  const placed = placeBox({ width, height: box.offsetHeight }, topic.rect, taken, view, order);
  box.style.left = placed.left + "px";
  box.style.top = placed.top + "px";
  taken.push(placed);
  return box;
}

function addFrame(layer, rect, className = "tut-frame") {
  const frame = element("div", className);
  setRect(frame, rect);
  layer.appendChild(frame);
  return frame;
}

export function setupStartOverlay(audioEngine, { version, variant }) {
  const tutorialVariant = TUTORIAL_VARIANTS.includes(variant) ? variant : "a";

  const overlay = element("div");
  overlay.id = "start-overlay";
  const logo = element("img");
  logo.id = "start-logo";
  logo.src = "icons/symbol.svg";
  logo.alt = "";
  const name = element("div", "", "Reinklang");
  name.id = "start-name";
  const prompt = element("div", "", "Tippen zum Starten");
  prompt.id = "start-prompt";
  const help = element("button", "", "?");
  help.id = "start-help";
  help.type = "button";
  help.dataset.action = "help";
  const versionLabel = element("span", "", version);
  versionLabel.id = "start-version";
  const layer = element("div");
  layer.id = "tutorial";
  overlay.append(logo, name, prompt, layer, help, versionLabel);

  let open = false;
  let page = 0;
  let shownTopic = null;

  function helpRect() {
    const r = help.getBoundingClientRect();
    return { left: r.left - 6, top: r.top - 6, right: r.right + 6, bottom: r.bottom + 6 };
  }

  function render() {
    layer.replaceChildren();
    layer.className = `tut-${tutorialVariant}`;
    const view = { width: window.innerWidth, height: window.innerHeight };
    const topics = measureTopics();
    const taken = [helpRect()];

    if (tutorialVariant === "a") {
      for (const topic of topics) addFrame(layer, topic.rect);
      // Der große Bereich „Spielen“ zuletzt, er findet fast überall Platz.
      for (const topic of [...topics.slice(1), topics[0]]) {
        if (topic) addTextBox(layer, topic, taken, view, undefined, 210);
      }
    } else if (tutorialVariant === "b") {
      topics.forEach((topic, i) => {
        addFrame(layer, topic.rect);
        const number = element("div", "tut-num", String(i + 1));
        number.style.left = topic.rect.left + 4 + "px";
        number.style.top = topic.rect.top + 4 + "px";
        layer.appendChild(number);
      });
      const legend = element("ol", "tut-legend");
      for (const topic of topics) {
        const item = element("li");
        item.append(element("b", "", topic.title), element("span", "", " " + topic.text));
        legend.appendChild(item);
      }
      // Über der Hauptklaviatur, unter ihrer Nummer; ohne Klaviatur in der unteren Hälfte.
      const keys = topics.find(topic => topic.targets.includes("#keyboard"))?.rect ??
        { left: 0, top: view.height / 2, right: view.width, bottom: view.height };
      setRect(legend, { left: keys.left + 8, top: keys.top + 38, right: keys.right - 8, bottom: keys.bottom - 8 });
      layer.appendChild(legend);
    } else if (tutorialVariant === "c") {
      page = turnPage(page, 0, topics.length);
      const topic = topics[page];
      const pad = 4;
      const spot = { left: topic.rect.left - pad, top: topic.rect.top - pad,
        right: topic.rect.right + pad, bottom: topic.rect.bottom + pad };
      addFrame(layer, spot, "tut-spot");
      const panel = element("div", "tut-panel");
      panel.append(element("b", "", topic.title), element("p", "", topic.text));
      const nav = element("div", "tut-nav");
      const prev = element("button", "", "‹");
      prev.dataset.action = "prev";
      prev.disabled = page === 0;
      const next = element("button", "", "›");
      next.dataset.action = "next";
      next.disabled = page === topics.length - 1;
      nav.append(prev, element("span", "", `${page + 1}/${topics.length}`), next);
      panel.appendChild(nav);
      const width = Math.min(300, view.width - 12);
      panel.style.width = width + "px";
      layer.appendChild(panel);
      const placed = placeBox({ width, height: panel.offsetHeight }, spot, [...taken, spot], view,
        ["below", "above", "right", "left", "inside"]);
      panel.style.left = placed.left + "px";
      panel.style.top = placed.top + "px";
    } else if (tutorialVariant === "g") {
      topics.forEach((topic, i) => {
        addFrame(layer, topic.rect, "tut-frame faint");
        const ask = element("button", "tut-ask", "?");
        ask.dataset.action = "topic";
        ask.dataset.topic = String(i);
        ask.style.left = topic.rect.left + 4 + "px";
        ask.style.top = topic.rect.top + 4 + "px";
        layer.appendChild(ask);
      });
      if (shownTopic !== null && topics[shownTopic]) {
        addTextBox(layer, topics[shownTopic], taken, view, ["below", "above", "right", "left", "inside"], 240)
          .classList.add("bubble");
      }
    }
  }

  function setOpen(value) {
    open = value;
    page = 0;
    shownTopic = null;
    overlay.classList.toggle("tutorial-open", open);
    help.textContent = open ? "✕" : "?";
    if (open) render();
    else layer.replaceChildren();
  }

  function flashHelp() {
    help.classList.remove("flash");
    void help.offsetWidth; // Animation neu starten
    help.classList.add("flash");
  }

  overlay.addEventListener("pointerdown", event => event.preventDefault());
  overlay.addEventListener("pointerup", event => {
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (!open) {
      if (action === "help") {
        setOpen(true);
        return;
      }
      audioEngine.ensureStarted();
      overlay.remove();
      window.removeEventListener("resize", onResize);
      return;
    }
    if (action === "help") setOpen(false);
    else if (action === "prev" || action === "next") {
      page = turnPage(page, action === "prev" ? -1 : 1, TOPICS.length);
      render();
    } else if (action === "topic") {
      const topic = Number(event.target.closest("[data-topic]").dataset.topic);
      shownTopic = shownTopic === topic ? null : topic;
      render();
    } else flashHelp();
  });

  function onResize() {
    if (open) render();
  }
  window.addEventListener("resize", onResize);

  document.body.appendChild(overlay);
}
