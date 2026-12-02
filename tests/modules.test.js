import { test } from "node:test";
import assert from "node:assert/strict";

import { NO_MODULE, frontModule, visibleModule, isCovered, pressModule, deactivateModule } from "../js/modules.js";

const press = (m, id, keep = true) => pressModule(m, id, { keep });

test("ohne aktives Modul ist Start sichtbar", () => {
  assert.equal(visibleModule(NO_MODULE), "start");
  assert.equal(isCovered(NO_MODULE, "tuning"), false);
});

test("ein Tipp aktiviert das Modul und holt es nach vorn", () => {
  const m = press(NO_MODULE, "tuning");
  assert.deepEqual(m.active, ["tuning"]);
  assert.equal(visibleModule(m), "tuning");
});

test("das zuletzt aktivierte liegt vorn, das andere ist verdeckt", () => {
  const m = press(press(NO_MODULE, "tuning"), "instrument");
  assert.equal(visibleModule(m), "instrument");
  assert.equal(isCovered(m, "tuning"), true);
  assert.equal(isCovered(m, "instrument"), false);
});

test("ein Tipp auf das verdeckte holt es nach vorn, ohne das andere zu beenden", () => {
  const m = press(press(press(NO_MODULE, "tuning"), "instrument"), "tuning");
  assert.equal(frontModule(m), "tuning");
  assert.deepEqual([...m.active].sort(), ["instrument", "tuning"]);
});

test("Tipp auf das vordere mit keep blendet es aus, es bleibt aktiv und verdeckt", () => {
  const m = press(press(NO_MODULE, "tuning"), "tuning");
  assert.equal(visibleModule(m), "start");
  assert.equal(isCovered(m, "tuning"), true);
});

test("Tipp auf das vordere ohne keep beendet es", () => {
  const m = press(press(NO_MODULE, "instrument", false), "instrument", false);
  assert.deepEqual(m, NO_MODULE);
});

test("Stimmung ausgeblendet, dann Instrument auf und zu: wieder Start, Stimmung bleibt aktiv", () => {
  let m = press(press(NO_MODULE, "tuning"), "tuning");
  m = press(m, "instrument", false);
  m = press(m, "instrument", false);
  assert.equal(visibleModule(m), "start");
  assert.equal(isCovered(m, "tuning"), true);
});

test("Instrument offen, dann Stimmung auf und ausgeblendet: wieder Instrument", () => {
  let m = press(NO_MODULE, "instrument", true);
  m = press(m, "tuning");
  m = press(m, "tuning");
  assert.equal(visibleModule(m), "instrument");
});

test("Instrument offen, dann Stimmung auf und beendet: wieder Instrument", () => {
  let m = press(press(NO_MODULE, "instrument", true), "tuning");
  m = deactivateModule(m, "tuning");
  assert.equal(visibleModule(m), "instrument");
  assert.deepEqual(m.active, ["instrument"]);
});

test("Stimmung, dann Instrument, Instrument zu: wieder Stimmung", () => {
  let m = press(press(NO_MODULE, "tuning"), "instrument", false);
  m = press(m, "instrument", false);
  assert.equal(visibleModule(m), "tuning");
});

test("Beenden eines verdeckten Moduls lässt das vordere vorn", () => {
  const m = deactivateModule(press(press(NO_MODULE, "tuning"), "instrument"), "tuning");
  assert.equal(visibleModule(m), "instrument");
  assert.deepEqual(m.active, ["instrument"]);
});
