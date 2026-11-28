import { test } from "node:test";
import assert from "node:assert/strict";

import { tuningListEntries, degreeOf, ADJUST_ENTRY } from "../js/tuningeditor.js";
import { TUNINGS, adjustedCopy, customTuningKey } from "../js/tuning.js";
import { PASTE_ENTRY } from "../js/tuningpaste.js";

test("Stimmungsliste: eigene oben, dann fest hinterlegte, zuletzt „Stimmung anpassen“ und „Stimmungen einfügen“", () => {
  const own = adjustedCopy(TUNINGS.thilo);
  const entries = tuningListEntries({ [customTuningKey(own.name)]: own });
  assert.deepEqual(entries[0], { value: "own:Thilo (angepasst)", name: "Thilo (angepasst)" });
  assert.deepEqual(entries.slice(1, -2).map((e) => e.value), Object.keys(TUNINGS));
  assert.deepEqual(entries.slice(-2).map((e) => e.value), [ADJUST_ENTRY, PASTE_ENTRY]);
  assert.equal(tuningListEntries({}).length, Object.keys(TUNINGS).length + 2);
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
  const draft = withDegreeValue(adjustedCopy(TUNINGS.thilo), 1, "16/15");
  assert.equal(editorText(before, draft, "B"), "B | 16/15 9/8 6/5 5/4 4/3 7/5 3/2 8/5 5/3 7/4 15/8 2/1\n"
    + "A | 17/16 9/8 6/5 5/4 4/3 7/5 3/2 8/5 5/3 7/4 15/8 2/1");
  assert.equal(editorText(before, draft, "A").split("\n").length, 1, "gleicher Name überschreibt");
  assert.equal(editorText(before, draft, "a|b"), "A | 17/16 9/8 6/5 5/4 4/3 7/5 3/2 8/5 5/3 7/4 15/8 2/1",
    "ungültiger Name: nur die bisherigen");
});
