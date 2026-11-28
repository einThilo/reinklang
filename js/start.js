// Startfläche „Tippen zum Starten“ (S2.2) mit Logo, Name und Tutorial (Z21). Der Browser lässt den Klang erst
// nach einer Nutzeraktion zu, und bei Berührung zählt erst das Loslassen; der erste Tipp gilt deshalb der Fläche.
// Das Tutorial öffnet „?“ oben rechts; schließen kann es nur „✕“, ein Tipp sonst lässt den Kreis aufleuchten.
// Varianten (Prototyp, ?tutorial=…): a Text im Rahmen, b Nummern mit Legende, c1–c3 Blättern mit Scheinwerfer,
// c4/c5 Reihe von Seiten zum Wischen, g Antippen erklärt. Beschreibung: docs/aufgaben/Z21.md.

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

export const TUTORIAL_VARIANTS = ["a", "b", "c1", "c2", "c3", "c4", "c5", "g"];

// Einstellungen der Blätter-Varianten: Schriftgröße, Lage des Texts („beside“ neben dem Bereich, „center“ mittig
// im größten freien Teil), Art der Pfeile („strips“ groß am Rand, „round“ rund mittig, „corners“ klein unten,
// „none“), Seitenzahl unter dem Text („text“) oder unten mittig („bottom“), Reihe zum Wischen.
const PAGED = {
  c1: { font: 16, place: "beside", arrows: "strips", count: "bottom", row: false },
  c2: { font: 22, place: "center", arrows: "round", count: "text", row: false },
  c3: { font: 14, place: "beside", arrows: "corners", count: "bottom", row: false },
  c4: { font: 16, place: "beside", arrows: "none", count: "bottom", row: true },
  c5: { font: 16, place: "beside", arrows: "strips", count: "bottom", row: true },
};

const STRIP_SHARE = 0.1; // Breite der großen Pfeile am Rand
const SWIPE_PX = 40; // ab dieser Strecke ist eine Bewegung Wischen, kein Tipp
const GAP = 12;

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

const area = r => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);

// Größter freier Teil von `usable` neben dem Bereich `anchor`: links, rechts, darüber oder darunter, jeweils über
// die ganze Höhe bzw. Breite von `usable`. Ergebnis {side, rect}.
export function freeRegion(anchor, usable) {
  const sides = {
    left: { ...usable, right: Math.min(anchor.left, usable.right) },
    right: { ...usable, left: Math.max(anchor.right, usable.left) },
    above: { ...usable, bottom: Math.min(anchor.top, usable.bottom) },
    below: { ...usable, top: Math.max(anchor.bottom, usable.top) },
  };
  let best = null;
  for (const [side, rect] of Object.entries(sides)) {
    if (!best || area(rect) > area(best.rect)) best = { side, rect };
  }
  return best;
}

// Lage eines Texts der Größe {width, height} im freien Teil `region` (aus freeRegion): bei „center“ mittig darin,
// sonst dicht am Bereich `anchor` und auf seine Mitte ausgerichtet, so weit der freie Teil reicht.
export function textPosition(side, region, anchor, size, place, gap = GAP) {
  const fit = (value, min, max) => Math.max(min, Math.min(value, max));
  const midX = (region.left + region.right - size.width) / 2;
  const midY = (region.top + region.bottom - size.height) / 2;
  let left = midX;
  let top = midY;
  if (place === "beside") {
    const alongX = fit((anchor.left + anchor.right - size.width) / 2, region.left + gap,
      region.right - gap - size.width);
    const alongY = fit((anchor.top + anchor.bottom - size.height) / 2, region.top + gap,
      region.bottom - gap - size.height);
    if (side === "right") [left, top] = [region.left + gap, alongY];
    if (side === "left") [left, top] = [region.right - gap - size.width, alongY];
    if (side === "below") [left, top] = [alongX, region.top + gap];
    if (side === "above") [left, top] = [alongX, region.bottom - gap - size.height];
  }
  return { left, top, right: left + size.width, bottom: top + size.height };
}

// Seite beim Blättern: bleibt zwischen 0 und count − 1.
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

function addFrame(layer, rect, className = "tut-frame") {
  const frame = element("div", className);
  setRect(frame, rect);
  layer.appendChild(frame);
  return frame;
}

function topicText(topic, tag = "span") {
  const node = element("div", "tut-text");
  node.append(element("b", "", topic.title), element(tag, "", (tag === "span" ? " " : "") + topic.text));
  return node;
}

// a: Schrift verkleinern, bis der Text in seinen Rahmen passt (höchstens 15 px, mindestens 6 px).
function shrinkToFit(node) {
  for (let size = 15; size >= 6; size -= 0.5) {
    node.style.fontSize = size + "px";
    if (node.scrollHeight <= node.clientHeight && node.scrollWidth <= node.clientWidth) return;
  }
}

function arrowButton(action, symbol, className, disabled) {
  const button = element("button", className, symbol);
  button.type = "button";
  button.dataset.action = action;
  button.disabled = disabled;
  return button;
}

export function setupStartOverlay(audioEngine, { version, variant }) {
  const tutorialVariant = TUTORIAL_VARIANTS.includes(variant) ? variant : "a";
  const paged = PAGED[tutorialVariant] ?? null;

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
  let pageCount = TOPICS.length;
  let shownTopic = null;
  let track = null; // c4/c5: die Reihe der Seiten
  let swipe = null; // c4/c5: {id, x} beim Wischen

  function view() {
    return { width: window.innerWidth, height: window.innerHeight };
  }

  // Wo bei den Blätter-Varianten Text stehen darf: ohne die Pfeile am Rand und ohne den Kreis oben rechts.
  function usableRect() {
    const { width, height } = view();
    const strip = paged.arrows === "strips" ? Math.round(width * STRIP_SHARE) : GAP;
    const bottom = paged.count === "bottom" || paged.arrows === "corners" ? height - 52 : height - GAP;
    return { left: strip, top: GAP, right: width - Math.max(strip, 62), bottom };
  }

  // Scheinwerfer und Text einer Seite in `parent`.
  function renderPage(parent, topic, withCount) {
    const pad = 4;
    const spot = { left: topic.rect.left - pad, top: topic.rect.top - pad,
      right: topic.rect.right + pad, bottom: topic.rect.bottom + pad };
    addFrame(parent, spot, "tut-spot");
    const { side, rect: region } = freeRegion(spot, usableRect());
    const text = topicText(topic, "p");
    text.classList.add("free");
    text.style.fontSize = paged.font + "px";
    const width = Math.max(120, Math.min(paged.font * 26, region.right - region.left - 2 * GAP));
    text.style.width = width + "px";
    if (withCount) text.appendChild(element("div", "tut-count", `${page + 1}/${pageCount}`));
    parent.appendChild(text);
    const placed = textPosition(side, region, spot, { width, height: text.offsetHeight }, paged.place);
    text.style.left = placed.left + "px";
    text.style.top = placed.top + "px";
  }

  function addArrows() {
    if (paged.arrows === "none") return;
    const kind = `tut-arrow ${paged.arrows}`;
    layer.append(arrowButton("prev", "‹", kind + " prev", page === 0),
      arrowButton("next", "›", kind + " next", page === pageCount - 1));
  }

  function moveTrack(offset = 0) {
    track.style.transform = `translateX(calc(${-page * 100}vw + ${offset}px))`;
  }

  function updateRow() {
    moveTrack();
    layer.querySelector(".tut-count").textContent = `${page + 1}/${pageCount}`;
    for (const button of layer.querySelectorAll(".tut-arrow")) {
      button.disabled = button.dataset.action === "prev" ? page === 0 : page === pageCount - 1;
    }
  }

  function render() {
    layer.replaceChildren();
    layer.className = `tut-${tutorialVariant}` + (paged ? " tut-paged" : "");
    track = null;
    const topics = measureTopics();
    pageCount = topics.length;
    page = turnPage(page, 0, pageCount);

    if (tutorialVariant === "a") {
      for (const topic of topics) {
        const frame = addFrame(layer, topic.rect);
        const text = topicText(topic);
        text.classList.add("fit");
        frame.appendChild(text);
        shrinkToFit(text);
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
      const { width, height } = view();
      const keys = topics.find(topic => topic.targets.includes("#keyboard"))?.rect ??
        { left: 0, top: height / 2, right: width, bottom: height };
      setRect(legend, { left: keys.left + 8, top: keys.top + 38, right: keys.right - 8, bottom: keys.bottom - 8 });
      layer.appendChild(legend);
      // Verlauf unten, solange noch etwas folgt.
      const markMore = () => legend.classList.toggle("more",
        legend.scrollTop + legend.clientHeight < legend.scrollHeight - 2);
      legend.addEventListener("scroll", markMore);
      markMore();
    } else if (paged && !paged.row) {
      renderPage(layer, topics[page], paged.count === "text");
      if (paged.count === "bottom") layer.appendChild(element("div", "tut-count bottom", `${page + 1}/${pageCount}`));
      addArrows();
    } else if (paged) {
      track = element("div", "tut-track");
      layer.appendChild(track);
      topics.forEach(topic => {
        const sheet = element("div", "tut-sheet");
        track.appendChild(sheet);
        renderPage(sheet, topic, false);
      });
      layer.appendChild(element("div", "tut-count bottom"));
      addArrows();
      updateRow();
    } else if (tutorialVariant === "g") {
      topics.forEach((topic, i) => {
        addFrame(layer, topic.rect, "tut-frame faint");
        const ask = element("button", "tut-ask", "?");
        ask.type = "button";
        ask.dataset.action = "topic";
        ask.dataset.topic = String(i);
        ask.style.left = topic.rect.left + 4 + "px";
        ask.style.top = topic.rect.top + 4 + "px";
        layer.appendChild(ask);
      });
      if (shownTopic !== null && topics[shownTopic]) {
        const text = topicText(topics[shownTopic], "p");
        text.classList.add("center");
        layer.appendChild(text);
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

  function turn(delta) {
    page = turnPage(page, delta, pageCount);
    if (track) updateRow();
    else render();
  }

  overlay.addEventListener("pointerdown", event => {
    event.preventDefault();
    if (open && track && !swipe) {
      swipe = { id: event.pointerId, x: event.clientX };
      track.classList.add("dragging");
    }
  });
  overlay.addEventListener("pointermove", event => {
    if (swipe && event.pointerId === swipe.id) moveTrack(event.clientX - swipe.x);
  });
  overlay.addEventListener("pointercancel", event => {
    if (!swipe || event.pointerId !== swipe.id) return;
    swipe = null;
    track.classList.remove("dragging");
    moveTrack();
  });

  overlay.addEventListener("pointerup", event => {
    if (swipe) {
      if (event.pointerId !== swipe.id) return;
      const dx = event.clientX - swipe.x;
      swipe = null;
      track.classList.remove("dragging");
      if (Math.abs(dx) > SWIPE_PX) {
        turn(dx < 0 ? 1 : -1);
        return;
      }
      moveTrack();
    }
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
    else if (action === "prev" || action === "next") turn(action === "prev" ? -1 : 1);
    else if (action === "topic") {
      const topic = Number(event.target.closest("[data-topic]").dataset.topic);
      shownTopic = shownTopic === topic ? null : topic;
      render();
    } else if (shownTopic !== null) {
      // g: Jeder Tipp schließt die offene Erklärung.
      shownTopic = null;
      render();
    } else flashHelp();
  });

  function onResize() {
    if (open) render();
  }
  window.addEventListener("resize", onResize);

  document.body.appendChild(overlay);
}
