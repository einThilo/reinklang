import { test } from "node:test";
import assert from "node:assert/strict";

// Kleinste Attrappe für `document`, gerade genug für das Anlegen und Markieren der Häuser.
function createElement() {
  const classes = new Set();
  return {
    dataset: {},
    style: {},
    classList: {
      toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
      add: name => classes.add(name),
      contains: name => classes.has(name)
    },
    set className(value) {
      classes.clear();
      value.split(" ").filter(Boolean).forEach(name => classes.add(name));
    },
    appendChild: () => {},
    addEventListener: () => {}
  };
}
globalThis.document = { createElement };

const { HarmonyKeyboard, houseLayout } = await import("../js/harmony.js");

test("15 Häuser: unten die 7 weißen, oben 5 schwarze und 3 Sonderhäuser, alle gleich breit", () => {
  const houses = houseLayout();
  const lower = houses.filter(house => house.row === "lower");
  const upper = houses.filter(house => house.row === "upper");

  assert.deepEqual(lower.map(house => house.offset), [0, 2, 4, 5, 7, 9, 11]);
  assert.deepEqual(upper.map(house => house.offset ?? house.special),
    ["left", 1, 3, "middle", 6, 8, 10, "right"]);
  houses.forEach(house => assert.equal(house.width, 100 / 7));
});

test("Obere Häuser sitzen mittig auf den Grenzen, die äußeren ragen zur Hälfte hinaus", () => {
  const upper = houseLayout().filter(house => house.row === "upper");
  const width = 100 / 7;
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);
  near(upper[0].left, -width / 2);
  near(upper[3].left + width / 2, 3 * width); // zwischen e und f
  near(upper[7].left + width, 100 + width / 2);
});

test("Tonhäuser tragen ihren Ton ab dem untersten, auch nach setStart", () => {
  const keyboard = new HarmonyKeyboard({ container: createElement(), startMidi: 60 });
  assert.deepEqual([...keyboard.keyElements.keys()].sort((a, b) => a - b),
    [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71]);

  keyboard.setStart(62);
  assert.equal(keyboard.keyElements.get(62).classList.contains("white"), true); // klingt D, liegt wie C
  assert.equal(keyboard.keyElements.get(63).classList.contains("black"), true);
  assert.equal(keyboard.keyElements.has(60), false);
});

test("Sonderhäuser haben keinen Ton", () => {
  const keyboard = new HarmonyKeyboard({ container: createElement(), startMidi: 60 });
  const specials = keyboard.elements.filter(element => element.classList.contains("special"));
  assert.deepEqual(specials.map(element => element.dataset.special), ["left", "middle", "right"]);
  specials.forEach(element => assert.equal(element.dataset.midi, undefined));
  assert.equal(keyboard.specialElements.get("middle"), specials[1]);
});

test("Grundton-Markierung wechselt und bleibt nach setStart am selben Ton", () => {
  const keyboard = new HarmonyKeyboard({ container: createElement(), startMidi: 60 });
  keyboard.highlight(64);
  keyboard.highlight(67);
  assert.equal(keyboard.keyElements.get(64).classList.contains("active"), false);
  assert.equal(keyboard.keyElements.get(67).classList.contains("active"), true);

  keyboard.setStart(61);
  assert.equal(keyboard.keyElements.get(67).classList.contains("active"), true);
});

test("Markierung blass oder gar keine", () => {
  const keyboard = new HarmonyKeyboard({ container: createElement(), startMidi: 60 });
  const classes = midi => ["active", "pale"].filter(name => keyboard.keyElements.get(midi).classList.contains(name));
  keyboard.highlight(64, true);
  assert.deepEqual(classes(64), ["active", "pale"]);
  keyboard.highlight(64);
  assert.deepEqual(classes(64), ["active"]);
  keyboard.highlight(null);
  assert.deepEqual(classes(64), []);
});

const { middleHouseChange } = await import("../js/harmony.js");

test("W7: Lücke e–f schaltet bei Tuning an aus", () => {
  assert.deepEqual(middleHouseChange(true, true), { useTuning: false });
  assert.deepEqual(middleHouseChange(true, false), { useTuning: false });
});

test("W7: Lücke e–f stellt das Tuning nur wieder her, wenn es schon einmal an war", () => {
  assert.deepEqual(middleHouseChange(false, true), { useTuning: true });
  assert.equal(middleHouseChange(false, false), null);
});

const { roundedPath, houseShapes } = await import("../js/harmony.js");

test("Z12.7: Umriss mit runden Ecken; Ecken mit Radius 0 bleiben spitz", () => {
  // Quadrat 10 × 10, nur die Ecke rechts unten mit Radius 2: Bogen von (10, 8) nach (8, 10).
  assert.equal(roundedPath([[0, 0, 0], [10, 0, 0], [10, 10, 2], [0, 10, 0]]),
    "M0 0L10 0L10 8A2 2 0 0 1 8 10L0 10Z");
});

test("Z12.7: Radius wächst mit der Hausbreite", () => {
  const radius = W => Number(houseShapes(W, 140)[0].path.match(/A([\d.]+)/)[1]);
  assert.equal(radius(700), 12);   // Haus 100 px breit, 12 %
  assert.equal(radius(1400), 24);
});

test("Z12.7: Untere Häuser reichen ohne Fuge unter die oberen und haben deren Schatten", () => {
  const H = 100, W = 700;
  const shapes = houseShapes(W, H);
  const houses = houseLayout();
  const c = shapes[0];
  // Das obere Dach reicht von 37 % bis 61 %; das untere liegt 3 px (3 % von 100 px) darüber.
  assert.equal(c.top, 34);
  assert.equal(c.top + c.height, H);
  assert.match(c.path, /^M50 0L99 24L/);   // Spitze oben, Dachansatz 24 % der Höhe tiefer
  // c hat oben links „⇤“ und oben rechts cis als Nachbarn.
  assert.deepEqual(c.shadows.map(s => houses[s.index].special ?? houses[s.index].offset), ["left", 1]);
  // e (Index 2) liegt unter d♯ und der Lücke e–f.
  assert.deepEqual(shapes[2].shadows.map(s => houses[s.index].special ?? houses[s.index].offset), [3, "middle"]);
  // Obere Häuser haben keinen eigenen Schatten.
  shapes.filter((s, i) => houses[i].row === "upper").forEach(s => assert.equal(s.shadows, undefined));
});
