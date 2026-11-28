import { test } from "node:test";
import assert from "node:assert/strict";

import { unionRect, freeRegion, textPosition, turnPage, clampDrag, TOPICS, TUTORIAL_VARIANTS } from "../js/start.js";
import { SWITCHES } from "../js/options.js";

const rect = (left, top, right, bottom) => ({ left, top, right, bottom });

test("unionRect umfasst alle Rechtecke, ohne Rechteck null", () => {
  assert.deepEqual(unionRect([rect(10, 20, 30, 40), rect(25, 5, 60, 35)]), rect(10, 5, 60, 40));
  assert.equal(unionRect([]), null);
});

const USABLE = rect(10, 10, 890, 390);

test("freeRegion nimmt die Seite mit dem meisten Platz", () => {
  // Bereich oben links: rechts 790 × 380 ist mehr als darunter 880 × 200.
  assert.deepEqual(freeRegion(rect(0, 0, 100, 190), USABLE), { side: "right", rect: rect(100, 10, 890, 390) });
  // breiter Bereich oben: darunter
  assert.deepEqual(freeRegion(rect(0, 0, 900, 190), USABLE), { side: "below", rect: rect(10, 190, 890, 390) });
  // Klaviatur unten: darüber
  assert.deepEqual(freeRegion(rect(0, 190, 900, 400), USABLE), { side: "above", rect: rect(10, 10, 890, 190) });
});

test("textPosition legt den Text dicht neben den Bereich, auf seine Mitte ausgerichtet", () => {
  const size = { width: 200, height: 60 };
  const anchor = rect(0, 0, 100, 190);
  const region = rect(100, 10, 890, 390);
  assert.deepEqual(textPosition("right", region, anchor, size, "beside", 12), rect(112, 65, 312, 125));
  // darunter, an den Rand des freien Teils geschoben
  assert.deepEqual(textPosition("below", rect(10, 190, 890, 390), rect(0, 0, 100, 190), size, "beside", 12),
    rect(22, 202, 222, 262));
});

test("textPosition mittig im freien Teil", () => {
  assert.deepEqual(textPosition("above", rect(10, 10, 890, 190), rect(0, 190, 900, 400),
    { width: 200, height: 60 }, "center"), rect(350, 70, 550, 130));
});

test("turnPage bleibt zwischen erster und letzter Seite", () => {
  assert.equal(turnPage(0, -1, 6), 0);
  assert.equal(turnPage(2, 1, 6), 3);
  assert.equal(turnPage(5, 1, 6), 5);
});

test("clampDrag: an erster und letzter Seite nicht weiter schiebbar", () => {
  assert.equal(clampDrag(50, 0, 6), 0);
  assert.equal(clampDrag(-50, 0, 6), -50);
  assert.equal(clampDrag(-50, 5, 6), 0);
  assert.equal(clampDrag(50, 5, 6), 50);
  assert.equal(clampDrag(50, 2, 6), 50);
});

test("Themen haben Ziel, Überschrift und Text; Schalter passt zu den Varianten", () => {
  assert.equal(TOPICS.length, 6);
  for (const topic of TOPICS) assert.ok(topic.targets.length && topic.title && topic.text);
  assert.deepEqual(SWITCHES.tutorial, TUTORIAL_VARIANTS);
});
