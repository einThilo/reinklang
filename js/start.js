// Startfläche „Tippen zum Starten“ (S2.2) mit Logo, Name und Tutorial (Z21). Der Browser lässt den Klang erst
// nach einer Nutzeraktion zu, und bei Berührung zählt erst das Loslassen; der erste Tipp gilt deshalb der Fläche.
// Das Tutorial öffnet „?“ oben rechts; schließen kann es nur „✕“, ein Tipp sonst lässt den Kreis aufleuchten.
// Varianten (Prototyp, ?tutorial=…): b Nummern mit Legende, c2/c3 Blättern mit Scheinwerfer, c5 Reihe von Seiten
// zum Wischen mit Pfeilen. Beschreibung: docs/aufgaben/Z21.md.

// Die Bereiche in der Reihenfolge des Tutorials. `targets` sind Selektoren der App; mehrere ergeben einen
// gemeinsamen Rahmen.
export const TOPICS = [
  {
    targets: ["#keyboard"],
    title: "Spielen",
    text: "Hier kannst du einfach Klavier spielen.",
  },
  {
    targets: ["#keyboard-tools"],
    title: "Klaviatur",
    text: "Verschiebe die Klaviatur mit < > um einen Halbton und mit << >> um eine Oktave. Mit − und + änderst " +
      "du die Tastenanzahl.",
  },
  {
    targets: ["#harmony-keyboard"],
    title: "Grundton-Tasten",
    text: "Tippst du auf eine Grundton-Taste, wird die Klaviatur relativ zu diesem Grundton umgestimmt, abhängig " +
      "von der gewählten Stimmung. Du kannst ihn jederzeit beim Spielen wechseln. Automatische Grundton-Wahl " +
      "mit ⇤: der tiefste gerade gespielte Ton; mit 1.: der erste Ton nach einer Pause.",
  },
  {
    targets: ["#btn-sustain", "#btn-release"],
    title: "Sustain und Release",
    text: "Tippst du kurz auf Sustain, kannst du einzelne Töne dauerhaft halten: Halte dabei die Tasten gedrückt, " +
      "die weiterklingen sollen. Ohne gedrückte Tasten schaltet der Tipp Sustain fest ein, dann werden alle " +
      "folgenden Töne gehalten, bis du noch einmal tippst. Release beendet gehaltene Töne. Hältst du Sustain " +
      "gedrückt und spielst dabei, wirkt es wie das Pedal am Klavier.",
  },
  {
    targets: ["#tuning"],
    title: "Stimmung",
    text: "Legt fest, wie die Töne relativ zum Grundton ausgerichtet werden. Am Ende der Liste können die " +
      "Stimmungen angepasst werden.",
  },
  {
    targets: ["#pitch", "#transpose"],
    title: "Stimmton und Transposition",
    text: "Kammerton in Hz, Transposition in Halbtönen.",
  },
];

export const TUTORIAL_VARIANTS = ["b", "c2", "c3", "c5"];

// Einstellungen der Blätter-Varianten: Schriftgröße, Lage des Texts („beside“ neben dem Bereich, „center“ mittig
// im größten freien Teil), Art der Pfeile („strips“ groß am Rand, „round“ rund mittig, „corners“ unten in den
// Ecken), Seitenzahl unter dem Text („text“) oder unten mittig („bottom“), Reihe zum Wischen.
const PAGED = {
  c2: { font: 16, place: "center", arrows: "round", count: "text", row: false },
  c3: { font: 14, place: "beside", arrows: "corners", count: "bottom", row: false },
  c5: { font: 16, place: "beside", arrows: "strips", count: "bottom", row: true },
};

const STRIP_SHARE = 0.1; // Breite der großen Pfeile am Rand
const ROUND_PX = 64; // Durchmesser der runden Pfeile (c2), 12 px vom Rand
const CORNER_PX = 64; // Höhe des Streifens unten für Ecken-Pfeile (c3) und Seitenzahl
const MIN_FONT = 11; // so weit schrumpft der Text, wenn er sonst nicht in den freien Teil passt
const SWIPE_PX = 40; // ab dieser Strecke ist eine Bewegung Wischen, kein Tipp
const NUDGE_PX = 60; // c5: so weit rutscht die Reihe beim Öffnen nach links und federt zurück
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

// Verschiebung der Reihe beim Wischen (c5): an der ersten Seite nicht nach rechts, an der letzten nicht nach links.
export function clampDrag(offset, index, count) {
  if (index <= 0 && offset > 0) return 0;
  if (index >= count - 1 && offset < 0) return 0;
  return offset;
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

function arrowButton(action, symbol, className, disabled) {
  const button = element("button", className, symbol);
  button.type = "button";
  button.dataset.action = action;
  button.disabled = disabled;
  return button;
}

export function setupStartOverlay(audioEngine, { version, variant }) {
  const tutorialVariant = TUTORIAL_VARIANTS.includes(variant) ? variant : "b";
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
  let track = null; // c5: die Reihe der Seiten
  let swipe = null; // c5: {id, x} beim Wischen
  let nudgeTimer = null;

  function view() {
    return { width: window.innerWidth, height: window.innerHeight };
  }

  // Wo bei den Blätter-Varianten Text stehen darf: ohne die Pfeile, die Seitenzahl unten und den Kreis oben
  // rechts.
  function usableRect() {
    const { width, height } = view();
    const side = paged.arrows === "strips" ? Math.round(width * STRIP_SHARE)
      : paged.arrows === "round" ? 12 + ROUND_PX + GAP : GAP;
    const bottom = paged.count === "bottom" || paged.arrows === "corners" ? height - CORNER_PX : height - GAP;
    return { left: side, top: GAP, right: width - Math.max(side, 62), bottom };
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
    if (withCount) text.appendChild(element("div", "tut-count", `${page + 1}/${pageCount}`));
    parent.appendChild(text);
    // Schrift verkleinern, bis der Text in den freien Teil passt, damit er weder Rahmen noch Knöpfe überdeckt.
    const room = region.bottom - region.top - 2 * GAP;
    let width = 0;
    for (let font = paged.font; font >= MIN_FONT; font -= 0.5) {
      width = Math.max(120, Math.min(font * 26, region.right - region.left - 2 * GAP));
      text.style.fontSize = font + "px";
      text.style.width = width + "px";
      if (text.offsetHeight <= room) break;
    }
    const placed = textPosition(side, region, spot, { width, height: text.offsetHeight }, paged.place);
    text.style.left = placed.left + "px";
    text.style.top = placed.top + "px";
  }

  function addArrows() {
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

    if (tutorialVariant === "b") {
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
    }
  }

  function setOpen(value) {
    open = value;
    page = 0;
    overlay.classList.toggle("tutorial-open", open);
    help.textContent = open ? "✕" : "?";
    clearTimeout(nudgeTimer);
    if (open) {
      render();
      if (track) nudge();
    } else layer.replaceChildren();
  }

  // c5: Die Reihe rutscht kurz nach links und federt zurück, damit man sieht, dass man wischen kann.
  function nudge() {
    nudgeTimer = setTimeout(() => {
      if (!track || swipe) return;
      moveTrack(-NUDGE_PX);
      nudgeTimer = setTimeout(() => {
        if (track && !swipe) moveTrack();
      }, 350);
    }, 400);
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
      clearTimeout(nudgeTimer);
      swipe = { id: event.pointerId, x: event.clientX };
      track.classList.add("dragging");
    }
  });
  overlay.addEventListener("pointermove", event => {
    if (swipe && event.pointerId === swipe.id) moveTrack(clampDrag(event.clientX - swipe.x, page, pageCount));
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
        if (clampDrag(dx, page, pageCount) === 0) moveTrack();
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
    else flashHelp();
  });

  function onResize() {
    if (open) render();
  }
  window.addEventListener("resize", onResize);

  document.body.appendChild(overlay);
}
