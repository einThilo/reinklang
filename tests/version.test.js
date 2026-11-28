import { test } from "node:test";
import assert from "node:assert/strict";
import { VERSION, STAND } from "../js/version.js";

test("Versionsnummer hat die Form v<Zahl>.<Zahl>, auf Test-Branches mit -test:<Branch>", () => {
  assert.match(VERSION, /^v\d+\.\d+(-test(:[a-z0-9-]+)?)?$/);
});

test("Stand ist leer oder hat die Form JJJJ-MM-TT HH:MM (Z26)", () => {
  assert.match(STAND, /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2})?$/);
});
