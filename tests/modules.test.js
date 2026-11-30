import { test } from "node:test";
import assert from "node:assert/strict";

import { MODULES, nextModule } from "../js/modules.js";

test("das erste Modul ist Start, danach Instrument", () => {
  assert.deepEqual(MODULES.map((m) => m.name), ["Start", "Instrument"]);
});

test("nextModule schaltet der Reihe nach weiter und beginnt am Ende von vorn", () => {
  assert.equal(nextModule("start"), "instrument");
  assert.equal(nextModule("instrument"), "start");
});

test("nextModule mit unbekanntem Modul ergibt das erste", () => {
  assert.equal(nextModule("gibtsnicht"), "start");
});
