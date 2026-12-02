import { test } from "node:test";
import assert from "node:assert/strict";

import { NO_MODULE, visibleModule, isCovered, pressModule, deactivateModule } from "../js/modules.js";

test("ohne aktives Modul ist Start sichtbar", () => {
  assert.equal(visibleModule(NO_MODULE), "start");
  assert.equal(isCovered(NO_MODULE, "tuning"), false);
});

test("ein Tipp aktiviert das Modul und holt es nach vorn", () => {
  const m = pressModule(NO_MODULE, "tuning", { keep: true });
  assert.deepEqual(m, { active: ["tuning"], front: "tuning" });
  assert.equal(visibleModule(m), "tuning");
});

test("das zuletzt aktivierte liegt vorn, das andere ist verdeckt", () => {
  let m = pressModule(NO_MODULE, "tuning", { keep: true });
  m = pressModule(m, "instrument", { keep: false });
  assert.equal(visibleModule(m), "instrument");
  assert.equal(isCovered(m, "tuning"), true);
  assert.equal(isCovered(m, "instrument"), false);
});

test("ein Tipp auf das verdeckte holt es nach vorn, ohne das andere zu beenden", () => {
  let m = { active: ["tuning", "instrument"], front: "instrument" };
  m = pressModule(m, "tuning", { keep: true });
  assert.deepEqual(m, { active: ["tuning", "instrument"], front: "tuning" });
});

test("Tipp auf das vordere mit keep blendet es aus, es bleibt aktiv und verdeckt", () => {
  let m = { active: ["tuning", "instrument"], front: "tuning" };
  m = pressModule(m, "tuning", { keep: true });
  assert.equal(visibleModule(m), "start");
  assert.equal(isCovered(m, "tuning"), true);
  assert.equal(isCovered(m, "instrument"), true);
});

test("Tipp auf das vordere ohne keep schließt es, das andere aktive kommt nach vorn", () => {
  let m = { active: ["tuning", "instrument"], front: "instrument" };
  m = pressModule(m, "instrument", { keep: false });
  assert.deepEqual(m, { active: ["tuning"], front: "tuning" });
});

test("Tipp auf das vordere ohne keep und ohne anderes aktives: Start", () => {
  const m = pressModule({ active: ["instrument"], front: "instrument" }, "instrument", { keep: false });
  assert.deepEqual(m, NO_MODULE);
});

test("Beenden eines verdeckten Moduls lässt das vordere vorn", () => {
  const m = deactivateModule({ active: ["tuning", "instrument"], front: "instrument" }, "tuning");
  assert.deepEqual(m, { active: ["instrument"], front: "instrument" });
});

test("Beenden des vorderen holt das andere aktive nach vorn", () => {
  const m = deactivateModule({ active: ["instrument", "tuning"], front: "tuning" }, "tuning");
  assert.deepEqual(m, { active: ["instrument"], front: "instrument" });
});

test("Beenden, wenn nichts vorn liegt, lässt Start sichtbar", () => {
  const m = deactivateModule({ active: ["tuning", "instrument"], front: null }, "tuning");
  assert.deepEqual(m, { active: ["instrument"], front: null });
});
