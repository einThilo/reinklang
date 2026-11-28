import { test } from "node:test";
import assert from "node:assert/strict";

import { tuningListEntries, tuningLabel, degreeOf, ADJUST_ENTRY } from "../js/tuningeditor.js";
import { TUNINGS, copyTuning, customTuningKey } from "../js/tuning.js";
import { PASTE_ENTRY } from "../js/tuningpaste.js";

test("Stimmungsliste: eigene oben mit „~“, dann fest hinterlegte, zuletzt „Stimmung anpassen: Name“ und „Stimmungen kopieren/einfügen“", () => {
  const own = copyTuning(TUNINGS.thilo);
  const customTunings = { [customTuningKey(own.name)]: own };
  const entries = tuningListEntries(customTunings, "just7Tri");
  assert.deepEqual(entries[0], { value: "own:Thilo", name: "~Thilo" });
  assert.deepEqual(entries.slice(1, -2).map((e) => e.value), Object.keys(TUNINGS));
  assert.equal(entries.find((e) => e.value === "thilo").name, "Thilo");
  assert.deepEqual(entries.slice(-2), [
    { value: ADJUST_ENTRY, name: "✎ Stimmung anpassen: Just 7 Tri" },
    { value: PASTE_ENTRY, name: "📋 Stimmungen kopieren/einfügen" }
  ]);
  assert.equal(tuningListEntries(customTunings, "own:Thilo").at(-2).name, "✎ Stimmung anpassen: ~Thilo");
  assert.equal(tuningListEntries({}, "thilo").length, Object.keys(TUNINGS).length + 2);
});

test("tuningLabel: eigene mit „~“ direkt davor, fest hinterlegte ohne, unbekannte leer", () => {
  const own = { "own:Thilo": copyTuning(TUNINGS.thilo) };
  assert.equal(tuningLabel("own:Thilo", own), "~Thilo");
  assert.equal(tuningLabel("thilo", own), "Thilo");
  assert.equal(tuningLabel("own:X", own), "");
});

test("„Stimmung anpassen“ und „Stimmungen einfügen“ haben keinen Schlüssel einer Stimmung", () => {
  for (const entry of [ADJUST_ENTRY, PASTE_ENTRY]) {
    assert.equal(Object.hasOwn(TUNINGS, entry), false);
    assert.equal(entry.startsWith("own:"), false);
  }
});

test("degreeOf: Grad zum Grundton, auch unterhalb und über mehrere Oktaven", () => {
  assert.equal(degreeOf(60, 60), 0);
  assert.equal(degreeOf(64, 60), 4);
  assert.equal(degreeOf(59, 60), 11);
  assert.equal(degreeOf(62, 67), 7);
  assert.equal(degreeOf(84, 60), 0);
});

import { degreeCents } from "../js/tuningeditor.js";
import { INTERVALS } from "../js/intervals.js";

test("degreeCents: Cent eines Grads", () => {
  assert.ok(Math.abs(degreeCents(TUNINGS.thilo, 7) - 1200 * Math.log2(3 / 2)) < 1e-9);
  assert.ok(Math.abs(degreeCents(TUNINGS.equal, 4) - 400) < 1e-9);
});


import { currentIntervalIndex, intervalDeviation } from "../js/tuningeditor.js";

test("currentIntervalIndex: nur ein Eintrag mit genau dem Wert, Cent-Werte als Zahl", () => {
  assert.equal(INTERVALS[currentIntervalIndex(INTERVALS, "5/4")].value, "5/4");
  assert.equal(currentIntervalIndex(INTERVALS, "386.31"), -1);
  assert.equal(currentIntervalIndex(INTERVALS, "12/8"), -1);
  assert.equal(INTERVALS[currentIntervalIndex(INTERVALS, "150.0")].value, "150.00");
});

test("intervalDeviation: Abweichung vom gleichstufigen Ton des Grads", () => {
  const third = { value: "5/4", cents: 1200 * Math.log2(5 / 4), names: [] };
  const fifth = { value: "3/2", cents: 1200 * Math.log2(3 / 2), names: [] };
  assert.equal(Math.round(intervalDeviation(third, 4, 2)), -14);
  assert.equal(Math.round(intervalDeviation(fifth, 4, 2)), 302);
  assert.ok(Math.abs(intervalDeviation(fifth, 7, 3) - (fifth.cents - 7 * 1200 * Math.log2(3) / 12)) < 1e-9);
});

import { createTapGuard } from "../js/tuningeditor.js";

test("TapGuard: ein Tipp zählt nur, wenn er auf der Liste begonnen hat", () => {
  const guard = createTapGuard();
  // Der Finger, der das Haus antippt und die Liste öffnet, lässt über der Liste los: kein Tipp.
  guard.reset();
  assert.equal(guard.isTap(), false);
  // Ein neuer Finger setzt auf der Liste auf und lässt los: ein Tipp.
  guard.down();
  assert.equal(guard.isTap(), true);
  // Nach dem Tipp braucht der nächste wieder ein Aufsetzen auf der Liste.
  assert.equal(guard.isTap(), false);
  guard.down();
  guard.reset();
  assert.equal(guard.isTap(), false);
});

import { editorText } from "../js/tuningeditor.js";
import { saveCustomTuning, withDegreeValue } from "../js/tuning.js";

test("editorText: eigene Stimmungen mit dem Entwurf unter dem Namen aus dem Feld oben", () => {
  const before = saveCustomTuning({}, TUNINGS.thilo, "A");
  const draft = withDegreeValue(copyTuning(TUNINGS.thilo), 1, "16/15");
  assert.equal(editorText(before, draft, "B"), "B | 16/15 9/8 6/5 5/4 4/3 7/5 3/2 8/5 5/3 7/4 15/8 2/1\n"
    + "A | 17/16 9/8 6/5 5/4 4/3 7/5 3/2 8/5 5/3 7/4 15/8 2/1");
  assert.equal(editorText(before, draft, "A").split("\n").length, 1, "gleicher Name überschreibt");
  assert.equal(editorText(before, draft, "a|b"), "A | 17/16 9/8 6/5 5/4 4/3 7/5 3/2 8/5 5/3 7/4 15/8 2/1",
    "ungültiger Name: nur die bisherigen");
});
