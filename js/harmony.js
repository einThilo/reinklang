/* ============================================================
   HARMONIEKLAVIATUR (L7)
   ============================================================ */

// Lage der 15 Häuser in Prozent der Breite. Alle Häuser sind eine weiße Taste breit.
// Unten 7 Häuser (die weißen Tasten c bis h), oben 8 Häuser, je eins auf jeder Grenze zwischen
// zwei unteren, die beiden äußeren ragen zur Hälfte über den Rand. Oben sitzen die schwarzen Tasten
// und drei Sonderhäuser: links am Rand, zwischen e und f, rechts am Rand.
// `offset` ist der Abstand in Halbtönen vom untersten Ton, bei Sonderhäusern null.
const LOWER_OFFSETS = [0, 2, 4, 5, 7, 9, 11];
const UPPER_SLOTS = ["left", 1, 3, "middle", 6, 8, 10, "right"];

export function houseLayout() {
  const width = 100 / 7;
  const lower = LOWER_OFFSETS.map((offset, index) => ({
    row: "lower", offset, special: null, left: index * width, width
  }));
  const upper = UPPER_SLOTS.map((slot, index) => ({
    row: "upper",
    offset: typeof slot === "number" ? slot : null,
    special: typeof slot === "string" ? slot : null,
    left: (index - 0.5) * width,
    width
  }));
  return [...lower, ...upper];
}

// Z12.7: Umriss als SVG-Pfad (für clip-path: path()). `points` im Uhrzeigersinn, je Punkt [x, y, r]; eine Ecke mit
// r > 0 wird ein Kreisbogen mit Radius r, wie bei border-radius.
export function roundedPath(points) {
  const n = points.length;
  let d = "";
  points.forEach(([x, y, r], i) => {
    const [px, py] = points[(i + n - 1) % n];
    const [nx, ny] = points[(i + 1) % n];
    const l1 = Math.hypot(px - x, py - y), l2 = Math.hypot(nx - x, ny - y);
    const u1 = [(px - x) / l1, (py - y) / l1], u2 = [(nx - x) / l2, (ny - y) / l2];
    const angle = Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1])));
    const t = r > 0 ? Math.min(r / Math.tan(angle / 2), l1 / 2, l2 / 2) : 0;
    const radius = t * Math.tan(angle / 2);
    const f = v => String(Math.round(v * 100) / 100);
    d += `${i ? "L" : "M"}${f(x + u1[0] * t)} ${f(y + u1[1] * t)}`;
    if (t > 0) d += `A${f(radius)} ${f(radius)} 0 0 1 ${f(x + u2[0] * t)} ${f(y + u2[1] * t)}`;
  });
  return d + "Z";
}

// Maße der Häuser als Anteil der Hausbreite, damit sie auf jedem Bildschirm gleich wirken (Z12.7).
const SHAPE = { radius: 0.12, tuck: 0.03, shadowY: 0.05, shadowBlur: 0.04 };

// Lage und Umriss der Häuser (Reihenfolge wie houseLayout) für eine Harmonieklaviatur von W × H Pixeln (Z12.7).
// Unten abgerundet, als hingen die Häuser oben an einem Scharnier: untere an den Ecken am Fundament, obere an den
// Ecken zwischen Wand und Dach und halb so stark an der Spitze. Die unteren reichen ein Stück unter die oberen, so
// liegen die oberen ohne Fuge auf. `shadows` (nur untere): die beiden oberen Nachbarn als Umriss im Koordinaten-
// system des unteren Hauses, nach unten versetzt; daraus wird ihr Schatten. Seitlich bleibt je 1 px Fuge.
export function houseShapes(W, H) {
  const houses = houseLayout();
  const w = W / 7;
  const r = SHAPE.radius * w;
  const tuck = Math.max(2, SHAPE.tuck * w);
  const upper = (cx, dx = 0, dy = 0) => [
    [cx - w / 2 + 1, 0, 0], [cx + w / 2 - 1, 0, 0], [cx + w / 2 - 1, 0.37 * H, r], [cx, 0.61 * H, r / 2],
    [cx - w / 2 + 1, 0.37 * H, r]
  ].map(([x, y, rr]) => [x + dx, y + dy, rr]);
  return houses.map(house => {
    const left = house.left / 100 * W;
    if (house.row === "upper") return { top: 0, height: 0.61 * H, path: roundedPath(upper(w / 2)) };
    const top = 0.37 * H - tuck;
    const height = H - top;
    const shadows = houses
      .map((other, index) => ({ other, index }))
      .filter(({ other }) => other.row === "upper" &&
        [house.left, house.left + house.width].some(x => Math.abs(other.left + other.width / 2 - x) < 1e-6))
      .map(({ other, index }) => ({
        index,
        path: roundedPath(upper((other.left + other.width / 2) / 100 * W - left, 0, SHAPE.shadowY * w - top))
      }));
    const path = roundedPath([[w / 2, 0, 0], [w - 1, 0.24 * H, 0], [w - 1, height, r], [1, height, r], [1, 0.24 * H, 0]]);
    return { top, height, path, shadows, blur: SHAPE.shadowBlur * w, width: w };
  });
}

// Was ein Tipp auf die Lücke e–f bewirkt (W7): Bei eingeschaltetem Tuning ist dort „Stimmung aus“ und schaltet
// es aus. Bei ausgeschaltetem Tuning ist die Lücke leer; war das Tuning in dieser Sitzung schon einmal an,
// schaltet der Tipp es wieder ein, und Grundton und Modus sind die gemerkten. Sonst geschieht nichts (null).
export function middleHouseChange(useTuning, tuningWasOn) {
  if (useTuning) return { useTuning: false };
  return tuningWasOn ? { useTuning: true } : null;
}

export class HarmonyKeyboard {
  constructor({ container, startMidi = 60 }) {
    this.houses = houseLayout();
    this.highlightedMidi = null;
    this.highlightPale = false;
    // Ton → Element, nur die 12 Tonhäuser; wird bei `setStart` neu belegt.
    this.keyElements = new Map();
    // Name des Sonderhauses („left“, „middle“, „right“) → Element.
    this.specialElements = new Map();

    this.rootElement = document.createElement("div");
    this.rootElement.className = "keyboard";
    this.rootElement.style.touchAction = "none";
    container.appendChild(this.rootElement);

    this.elements = this.houses.map(house => {
      const element = document.createElement("div");
      element.className = `key house ${house.row === "lower" ? "white" : "black"}`;
      if (house.special) {
        element.classList.add("special");
        element.dataset.special = house.special;
        this.specialElements.set(house.special, element);
      }
      element.style.left = house.left + "%";
      element.style.width = house.width + "%";
      this.rootElement.appendChild(element);
      return element;
    });

    this.setStart(startMidi);
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => this.updateShapes()).observe(this.rootElement);
  }

  // Setzt Umriss und Schatten der Häuser in Pixeln (Z12.7); neu bei jeder Größenänderung und wenn ein Sonderhaus
  // erscheint oder verschwindet (ein unsichtbares wirft keinen Schatten). Bis dahin gilt die eckige Form aus style.css.
  updateShapes() {
    const W = this.rootElement.clientWidth, H = this.rootElement.clientHeight;
    if (!W || !H) return;
    houseShapes(W, H).forEach((shape, index) => {
      const element = this.elements[index];
      element.style.clipPath = `path("${shape.path}")`;
      if (!shape.shadows) return;
      element.style.top = shape.top + "px";
      element.style.height = shape.height + "px";
      const paths = shape.shadows
        .filter(({ index: other }) => !this.elements[other].classList.contains("hidden"))
        .map(({ path }) => `<path d="${path}" fill="#000" fill-opacity="0.7" filter="url(#s)"/>`).join("");
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${shape.width}" height="${shape.height}">` +
        `<filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${shape.blur}"/>` +
        `</filter>${paths}</svg>`;
      element.style.setProperty("--shadow", `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
    });
  }

  // Unterster Ton (das untere linke Haus); die übrigen folgen im Halbtonabstand.
  setStart(startMidi) {
    this.startMidi = startMidi;
    this.keyElements.clear();
    this.houses.forEach((house, index) => {
      if (house.offset === null) return;
      const midi = startMidi + house.offset;
      this.elements[index].dataset.midi = String(midi);
      this.keyElements.set(midi, this.elements[index]);
    });
    this.applyHighlight();
  }

  // Markiert ein Tonhaus (null: keins); `pale` markiert es blass statt kräftig.
  highlight(midi, pale = false) {
    this.highlightedMidi = midi;
    this.highlightPale = pale;
    this.applyHighlight();
  }

  applyHighlight() {
    for (const [midi, element] of this.keyElements) {
      const marked = midi === this.highlightedMidi;
      element.classList.toggle("active", marked);
      element.classList.toggle("pale", marked && this.highlightPale);
    }
  }

  // Ruft beim Antippen `onKey(midi)` für ein Tonhaus und `onSpecial(name)` für ein Sonderhaus.
  // Gleiten wechselt das Haus nicht.
  onPress(onKey, onSpecial) {
    this.rootElement.addEventListener("pointerdown", event => {
      const element = event.target.closest(".house");
      if (!element || !this.rootElement.contains(element)) return;
      event.preventDefault();
      if (element.dataset.special !== undefined) onSpecial(element.dataset.special);
      else onKey(Number(element.dataset.midi));
    });
  }
}
