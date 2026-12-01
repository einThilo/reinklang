/* ============================================================
   KEYBOARD CLASS
   ============================================================ */

export class Keyboard {
  constructor(options) {
    this.container = options.container;
    this.startMidi = options.startMidi ?? 60;
    this.keyCount = options.keyCount ?? 24;
    // Verschiebt die Farben (weiß/schwarz) gegenüber den klingenden Tönen.
    this.transposeOffset = options.transposeOffset ?? 0;
    // Unterste und oberste Taste ragen zur Hälfte über den Rand, weiß wie schwarz (S11.2).
    this.cutEdgeKeys = options.cutEdgeKeys ?? false;

    this.keys = [];
    this.keyElements = new Map();

    // Markierungen, die beim Neuaufbau der Tasten wieder gesetzt werden.
    this.heldMidis = new Set();
    this.activeMidis = new Set();

    this.rootElement = document.createElement("div");
    this.rootElement.className = "keyboard";
    this.container.appendChild(this.rootElement);

    this.createKeys();
    this.layoutKeys();
  }

  getNoteName(midi) {
    // Deutsche Tonnamen: H statt B (Z11).
    const noteNames = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "H"];
    const note = noteNames[midi % 12];
    const octave = Math.floor(midi / 12) - 1;
    return note + octave;
  }

  isWhiteKey(midi) {
    const offsetMidi = midi - this.transposeOffset;
    const whiteIndices = [0, 2, 4, 5, 7, 9, 11];
    return whiteIndices.includes(((offsetMidi % 12) + 12) % 12);
  }

  setRange({
    startMidi = this.startMidi,
    keyCount = this.keyCount,
    transposeOffset = this.transposeOffset
  } = {}) {
    const nextStartMidi = clamp(Math.round(startMidi), 0, 127);
    const maxKeyCount = 128 - nextStartMidi;
    const nextKeyCount = clamp(Math.round(keyCount), 1, maxKeyCount);

    this.startMidi = nextStartMidi;
    this.keyCount = nextKeyCount;
    this.transposeOffset = transposeOffset;

    this.createKeys();
    this.layoutKeys();
  }

  createKeys() {
    this.rootElement.innerHTML = "";
    this.keys = [];
    this.keyElements.clear();

    for (let index = 0; index < this.keyCount; index++) {
      const midi = this.startMidi + index;
      if (midi < 0 || midi > 127) continue;

      const key = {
        midi,
        isWhite: this.isWhiteKey(midi)
      };

      this.keys.push(key);

      const keyElement = document.createElement("div");
      keyElement.className = `key ${key.isWhite ? "white" : "black"}`;
      keyElement.dataset.midi = String(midi);

      const label = document.createElement("div");
      label.className = "key-label";
      label.textContent = this.getNoteName(midi);

      keyElement.appendChild(label);
      this.rootElement.appendChild(keyElement);
      this.keyElements.set(midi, keyElement);
      this.applyMarks(midi);
    }
  }

  // Setzt die Markierungen einer Taste nach dem gemerkten Stand.
  applyMarks(midi) {
    const element = this.keyElements.get(midi);
    if (!element) return;
    element.classList.toggle("held", this.heldMidis.has(midi));
    element.classList.toggle("active", this.activeMidis.has(midi));
  }

  layoutKeys() {
    const positions = keyPositions(this.keys, this.cutEdgeKeys);

    this.keys.forEach((key, index) => {
      const element = this.keyElements.get(key.midi);
      if (!element || !positions[index]) return;

      element.style.left = positions[index].left + "%";
      element.style.width = positions[index].width + "%";
      // Höhe der schwarzen Tasten steht in style.css (.key.black).
      if (key.isWhite) element.style.height = "100%";
    });
  }

  onPointerNote(callback) {
    this.rootElement.style.touchAction = "none";

    const pointerToMidi = new Map();
    this.pointerToMidi = pointerToMidi;

    const emit = (type, midi, pointerId) => {
      callback({
        type,
        midi,
        pointerId
      });
    };

    const midiFromPoint = (x, y) => {
      const hit = document.elementFromPoint(x, y);
      const keyEl = hit?.closest(".key");
      if (!keyEl || !this.rootElement.contains(keyEl)) return null;
      return Number(keyEl.dataset.midi);
    };

    this.rootElement.addEventListener("pointerdown", event => {
      const element = event.target.closest(".key");
      if (!element || !this.rootElement.contains(element)) return;

      event.preventDefault();

      try {
        this.rootElement.setPointerCapture(event.pointerId);
      } catch {}

      const midi = Number(element.dataset.midi);
      pointerToMidi.set(event.pointerId, midi);
      emit("down", midi, event.pointerId);
    });

    this.rootElement.addEventListener("pointermove", event => {
      if (!pointerToMidi.has(event.pointerId)) return;

      event.preventDefault();

      const prevMidi = pointerToMidi.get(event.pointerId);
      const nextMidi = midiFromPoint(event.clientX, event.clientY);

      if (prevMidi === nextMidi) return;

      if (prevMidi !== null && prevMidi !== undefined) {
        emit("up", prevMidi, event.pointerId);
      }
      if (nextMidi !== null && nextMidi !== undefined) {
        emit("down", nextMidi, event.pointerId);
      }

      pointerToMidi.set(event.pointerId, nextMidi);
    });

    const finish = event => {
      if (!pointerToMidi.has(event.pointerId)) return;

      const midi = pointerToMidi.get(event.pointerId);
      if (midi !== null && midi !== undefined) {
        emit("up", midi, event.pointerId);
      }

      pointerToMidi.delete(event.pointerId);

      try {
        this.rootElement.releasePointerCapture(event.pointerId);
      } catch {}
    };

    this.rootElement.addEventListener("pointerup", finish);
    this.rootElement.addEventListener("pointercancel", finish);
    this.rootElement.addEventListener("lostpointercapture", finish);
  }

  // Vergisst alle Finger, ohne „Loslassen“ zu melden (S18, S19): für Finger, deren Loslassen nie
  // ankam. Ein späteres Bewegen oder Loslassen dieser Finger bewirkt nichts mehr.
  forgetPointers() {
    if (!this.pointerToMidi) return;
    const pointerIds = Array.from(this.pointerToMidi.keys());
    // Erst leeren: Das Freigeben löst „lostpointercapture“ aus, das sonst „Loslassen“ meldete.
    this.pointerToMidi.clear();
    for (const pointerId of pointerIds) {
      try {
        this.rootElement.releasePointerCapture(pointerId);
      } catch {}
    }
  }

  setHeldState(midi, held) {
    if (held) this.heldMidis.add(midi);
    else this.heldMidis.delete(midi);
    this.applyMarks(midi);
  }

  setActiveState(midi, active) {
    if (active) this.activeMidis.add(midi);
    else this.activeMidis.delete(midi);
    this.applyMarks(midi);
  }
}

// Lage und Breite der Tasten in Prozent der Klaviaturbreite, in der Reihenfolge von `keys`.
// Weiße Tasten teilen die Breite unter sich auf; eine schwarze Taste ist 0,9 weiße Tasten breit und
// sitzt mittig auf der Grenze zur nächsten weißen. Am Rand des Bereichs ragt sie deshalb zur Hälfte
// hinaus, und ohne weiße Taste gibt es keine Lage (leere Liste).
// Mit `cutEdgeKeys` (S11.2) reicht der sichtbare Bereich von der Mitte der ersten bis zur Mitte der
// letzten Taste, beide ragen also zur Hälfte hinaus. Eine einzelne Taste füllt die ganze Breite.
export function keyPositions(keys, cutEdgeKeys = false) {
  // Lage in weißen Tastenbreiten, gezählt ab dem linken Rand der ersten weißen Taste.
  let whiteIndex = 0;
  const spans = keys.map(key => {
    if (key.isWhite) return { start: whiteIndex++, width: 1 };
    return { start: whiteIndex - 0.45, width: 0.9 };
  });

  let from = 0;
  let to = whiteIndex;
  if (cutEdgeKeys && spans.length === 1) {
    from = spans[0].start;
    to = spans[0].start + spans[0].width;
  } else if (cutEdgeKeys && spans.length > 1) {
    const middle = span => span.start + span.width / 2;
    from = middle(spans[0]);
    to = middle(spans[spans.length - 1]);
  }

  const total = to - from;
  if (total <= 0) return [];
  return spans.map(span => ({ left: ((span.start - from) / total) * 100, width: (span.width / total) * 100 }));
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// Ob eine der Berührungen (TouchList oder Liste) in `element` begonnen hat (S18). Die Liste `touches`
// eines Touch-Ereignisses kommt vom Gerät und stimmt auch dann, wenn ein Loslassen nie gemeldet wurde.
export function touchesInside(touches, element) {
  return Array.from(touches ?? []).some(touch => element.contains(touch.target));
}

// S22: Bedienelemente und Scrollbereiche, die ein weiterer Finger auch dann bedienen darf, wenn schon einer auf der
// Klaviatur liegt. Zoomen können sie nicht: `user-scalable=no` und ihr `touch-action` lassen kein Zoomen zu.
export const MULTI_TOUCH_FREE = "button, input, select, textarea, [role=button], #modul-instrument, #param-overlay, "
  + "#interval-list";

// Ob ein Touch-Beginn gegen Zoomen gesperrt wird: nur bei mehreren Fingern, und nur wenn ein neuer Finger
// außerhalb von MULTI_TOUCH_FREE landet.
export function blocksMultiTouch(event) {
  if (event.touches.length <= 1) return false;
  return Array.from(event.changedTouches).some(touch => !touch.target.closest?.(MULTI_TOUCH_FREE));
}
