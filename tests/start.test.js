import { test } from "node:test";
import assert from "node:assert/strict";

import { unionRect, placeBox, turnPage, TOPICS, TUTORIAL_VARIANTS } from "../js/start.js";
import { SWITCHES } from "../js/options.js";

const VIEW = { width: 900, height: 400 };
const rect = (left, top, right, bottom) => ({ left, top, right, bottom });

test("unionRect umfasst alle Rechtecke, ohne Rechteck null", () => {
  assert.deepEqual(unionRect([rect(10, 20, 30, 40), rect(25, 5, 60, 35)]), rect(10, 5, 60, 40));
  assert.equal(unionRect([]), null);
});

test("placeBox legt das Feld in den Bereich, wenn es hineinpasst", () => {
  assert.deepEqual(placeBox({ width: 100, height: 50 }, rect(0, 200, 900, 400), [], VIEW), rect(6, 206, 106, 256));
});

test("placeBox legt das Feld unter einen zu kleinen Bereich", () => {
  assert.deepEqual(placeBox({ width: 100, height: 50 }, rect(300, 10, 350, 60), [], VIEW), rect(300, 66, 400, 116));
});

test("placeBox weicht einem belegten Platz aus und bleibt im Bildschirm", () => {
  const taken = [rect(300, 60, 420, 130)];
  // unten belegt, oben zu wenig Platz (in den Bildschirm geschoben, läge es auf dem Bereich), also rechts
  const box = placeBox({ width: 100, height: 50 }, rect(300, 10, 350, 60), taken, VIEW);
  assert.deepEqual(box, rect(356, 10, 456, 60));
  // rechts am Rand: in den Bildschirm geschoben
  const edge = placeBox({ width: 100, height: 50 }, rect(850, 10, 900, 60), [], VIEW);
  assert.equal(edge.right, 894);
});

test("placeBox nimmt bei lauter Überlappungen die kleinste", () => {
  const taken = [rect(0, 0, 900, 400)];
  const box = placeBox({ width: 100, height: 50 }, rect(300, 10, 350, 60), taken, VIEW);
  assert.ok(box);
});

test("turnPage bleibt zwischen erster und letzter Seite", () => {
  assert.equal(turnPage(0, -1, 6), 0);
  assert.equal(turnPage(2, 1, 6), 3);
  assert.equal(turnPage(5, 1, 6), 5);
});

test("Themen haben Ziel, Überschrift und Text; Schalter passt zu den Varianten", () => {
  assert.equal(TOPICS.length, 6);
  for (const topic of TOPICS) assert.ok(topic.targets.length && topic.title && topic.text);
  assert.deepEqual(SWITCHES.tutorial, TUTORIAL_VARIANTS);
});

test("placeBox verdeckt außerhalb den eigenen Bereich nicht", () => {
  // Bereich oben links, zu schmal für das Feld; unten ist belegt. Oben geschoben läge es auf dem Bereich,
  // also nach rechts.
  const anchor = rect(0, 0, 90, 190);
  const taken = [rect(0, 196, 300, 400)];
  assert.deepEqual(placeBox({ width: 200, height: 100 }, anchor, taken, VIEW), rect(96, 6, 296, 106));
});

test("placeBox probiert im Bereich alle vier Ecken", () => {
  const anchor = rect(0, 200, 900, 400);
  const taken = [rect(0, 200, 300, 400)];
  assert.deepEqual(placeBox({ width: 100, height: 50 }, anchor, taken, VIEW), rect(794, 206, 894, 256));
});
