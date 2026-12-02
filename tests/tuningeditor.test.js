import { test } from "node:test";
import assert from "node:assert/strict";

import { tuningListEntries, tuningLabel, degreeOf, nameOnSwitch } from "../js/tuningeditor.js";
import { TUNINGS, copyTuning, customTuningKey } from "../js/tuning.js";
import { PASTE_ENTRY } from "../js/tuningpaste.js";

test("Stimmungsliste: eigene oben mit „~“, dann fest hinterlegte, zuletzt „Stimmungen kopieren/einfügen“", () => {
  const own = copyTuning(TUNINGS.thilo);
  const customTunings = { [customTuningKey(own.name)]: own };
  const entries = tuningListEntries(customTunings);
  assert.deepEqual(entries[0], { value: "own:Thilo", name: "~Thilo" });
  assert.deepEqual(entries.slice(1, -1).map((e) => e.value), Object.keys(TUNINGS));
  assert.equal(entries.find((e) => e.value === "thilo").name, "Thilo");
  assert.deepEqual(entries.at(-1), { value: PASTE_ENTRY, name: "📋 Stimmungen kopieren/einfügen" });
  assert.equal(tuningListEntries({}).length, Object.keys(TUNINGS).length + 1);
});

test("tuningLabel: eigene mit „~“ direkt davor, fest hinterlegte ohne, unbekannte leer", () => {
  const own = { "own:Thilo": copyTuning(TUNINGS.thilo) };
  assert.equal(tuningLabel("own:Thilo", own), "~Thilo");
  assert.equal(tuningLabel("thilo", own), "Thilo");
  assert.equal(tuningLabel("own:X", own), "");
});

test("„Stimmungen einfügen“ hat keinen Schlüssel einer Stimmung", () => {
  assert.equal(Object.hasOwn(TUNINGS, PASTE_ENTRY), false);
  assert.equal(PASTE_ENTRY.startsWith("own:"), false);
});

test("nameOnSwitch: gültiger Name aus dem Feld, sonst der Name vom Beginn des Anpassens (Z36)", () => {
  assert.equal(nameOnSwitch("  Neu  ", "Alt"), "Neu");
  assert.equal(nameOnSwitch("", "Alt"), "Alt");
  assert.equal(nameOnSwitch("a/b", "Alt"), "Alt");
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
  // Z3.12: Die Oktave 2/1 trägt die EDO-Stufen 1200.00 mit; deren Cent-Wert passt (1200 ct war die Linie darunter).
  assert.equal(INTERVALS[currentIntervalIndex(INTERVALS, "1200.00")].value, "2/1");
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

import { editorLine, checkEditorLine } from "../js/tuningeditor.js";
import { withDegreeValue } from "../js/tuning.js";

test("editorLine: der Entwurf als eine Zeile mit dem Namen aus dem Feld", () => {
  const draft = withDegreeValue(copyTuning(TUNINGS.thilo), 1, "16/15");
  assert.equal(editorLine(draft, " B "), "B | 16/15 9/8 6/5 5/4 4/3 7/5 3/2 8/5 5/3 7/4 15/8 2/1");
  assert.equal(editorLine(draft, "a|b"), "a|b | 16/15 9/8 6/5 5/4 4/3 7/5 3/2 8/5 5/3 7/4 15/8 2/1",
    "auch ein ungültiger Name steht so da, wie er im Feld steht");
});

test("checkEditorLine: genau eine gültige Zeile, auch mit geänderter Oktave", () => {
  const result = checkEditorLine("  Neu | 16/15 9/8 6/5 5/4 4/3 7/5 3/2 8/5 5/3 7/4 15/8 3/1 \n");
  assert.equal(result.ok, true);
  assert.equal(result.tuning.name, "Neu");
  assert.equal(result.tuning.values[0], "16/15");
  assert.equal(result.tuning.ratios[12], 3);
});

test("checkEditorLine: Fehler mit Meldung", () => {
  for (const text of ["", "Neu | 1 2 3", "A | 17/16 9/8 6/5 5/4 4/3 7/5 3/2 8/5 5/3 7/4 15/8 2/1\nB | 17/16 9/8 6/5 5/4 4/3 7/5 3/2 8/5 5/3 7/4 15/8 2/1"]) {
    const result = checkEditorLine(text);
    assert.equal(result.ok, false, text);
    assert.ok(result.message.length > 0);
  }
  assert.match(checkEditorLine("A | 1\nB | 2").message, /eine Zeile/);
});

import { lowerNeighborIndex } from "../js/tuningeditor.js";

test("lowerNeighborIndex: der höchste Eintrag unter dem Wert, −1 unter allen, null wenn unlesbar (Z3.12)", () => {
  const list = [{ value: "100.00", cents: 100 }, { value: "3/2", cents: 1200 * Math.log2(1.5) }, { value: "2/1", cents: 1200 }];
  assert.equal(lowerNeighborIndex(list, "702.00"), 1);
  assert.equal(lowerNeighborIndex(list, "701.00"), 0);
  assert.equal(lowerNeighborIndex(list, "50.00"), -1);
  assert.equal(lowerNeighborIndex(list, "1200.00"), 1);
  assert.equal(lowerNeighborIndex(list, "unlesbar"), null);
});

import { withoutDraft } from "../js/tuningeditor.js";

test("withoutDraft: nur der Entwurf geht zurück, später hinzugekommene eigene Stimmungen bleiben (Z36)", () => {
  const a = copyTuning(TUNINGS.thilo);
  const draft = { ...a, values: [...a.values] };
  const pasted = copyTuning(TUNINGS.just7Tri);
  const before = { "own:A": a };
  // Eigene Stimmung angepasst: zurück auf den Stand von vorher, an ihrer Stelle.
  assert.deepEqual(withoutDraft({ "own:B": pasted, "own:A": draft }, "own:A", before), { "own:B": pasted, "own:A": a });
  // Arbeitskopie einer fest hinterlegten: fällt weg.
  assert.deepEqual(withoutDraft({ "own:Thilo": draft, "own:B": pasted }, "own:Thilo", {}), { "own:B": pasted });
});
