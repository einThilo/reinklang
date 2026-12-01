import { test } from "node:test";
import assert from "node:assert/strict";
import { STRING_PARAMS, BOWED_PARAMS, paramsFor, paramValue, withParam, limitParam, toPosition, fromPosition, stepParam, formatParam,
  formatNumber, parseParamInput }
  from "../js/instrumentparams.js";
import { INSTRUMENTS } from "../js/instruments.js";

const byId = id => STRING_PARAMS.find(p => p.id === id);

test("paramsFor: Regler für Karplus (K13) und Streichmodell (K17), sonst keine", () => {
  assert.equal(paramsFor(INSTRUMENTS.klavier), STRING_PARAMS);
  assert.equal(paramsFor(INSTRUMENTS.akkordeon), BOWED_PARAMS);
  assert.deepEqual(paramsFor(INSTRUMENTS.glocke), []);
  assert.deepEqual(paramsFor(undefined), []);
});

test("Streichmodell: jeder Regler findet seinen Wert, im Bereich, Ids eindeutig (K17)", () => {
  for (const inst of Object.values(INSTRUMENTS).filter(i => i.synthesis === "bowed")) {
    for (const p of BOWED_PARAMS) {
      const v = paramValue(inst, p);
      assert.ok(v !== null && v >= p.min && v <= p.max, `${inst.name} ${p.id}: ${v}`);
    }
  }
  assert.equal(new Set(BOWED_PARAMS.map(p => p.id)).size, BOWED_PARAMS.length);
  assert.ok(BOWED_PARAMS.every(p => p && p.help && p.label && p.group));
  const next = withParam(INSTRUMENTS.akkordeon, BOWED_PARAMS.find(p => p.id === "pole"), 2);
  assert.equal(next.bowed.pole, 0.95);
  assert.equal(next.bowed.slope, INSTRUMENTS.akkordeon.bowed.slope);
  assert.equal(INSTRUMENTS.akkordeon.bowed.pole, 0.6);
});

test("Jeder Regler findet seinen Wert in allen Karplus-Instrumenten, im Bereich (K13)", () => {
  for (const inst of Object.values(INSTRUMENTS).filter(i => i.synthesis === "string")) {
    for (const p of STRING_PARAMS) {
      const v = paramValue(inst, p);
      if (v === null) assert.ok(p.off, `${inst.name} ${p.id}`);
      else assert.ok(v >= p.min && v <= p.max, `${inst.name} ${p.id}: ${v}`);
    }
  }
});

test("withParam: neues Objekt, altes unverändert, begrenzt und gerundet (K13)", () => {
  const old = INSTRUMENTS.klavier;
  const copy = JSON.stringify(old);
  const next = withParam(old, byId("contactLow"), 0.002);
  assert.equal(next.excite.contact[65], 0.002);
  assert.equal(next.excite.contact[4000], old.excite.contact[4000]);
  assert.notEqual(next.excite, old.excite);
  assert.equal(JSON.stringify(old), copy);
  assert.equal(withParam(old, byId("passes"), 2.6).excite.passes, 3);
  assert.equal(withParam(old, byId("s"), 9).s, 0.5);
  assert.equal(withParam(old, byId("holdDb"), null).holdDb, null);
  assert.equal(limitParam(byId("level"), NaN), 0);
});

test("Reglerstellung: linear und logarithmisch hin und zurück, „aus“ ganz links (K13)", () => {
  for (const p of STRING_PARAMS) {
    for (const pos of [0.1, 0.5, 0.9]) {
      const v = fromPosition(p, pos);
      if (p.integer) continue;
      assert.ok(Math.abs(toPosition(p, v) - pos) < 1e-9, `${p.id} ${pos}`);
    }
  }
  const decay = byId("decayLow");
  assert.ok(Math.abs(fromPosition(decay, 0.5) - Math.sqrt(0.2 * 60)) < 1e-9);
  const hold = byId("holdDb");
  assert.equal(fromPosition(hold, 0), null);
  assert.equal(toPosition(hold, null), 0);
  assert.equal(fromPosition(hold, 1), 0);
});

test("stepParam: ein Hundertstel des Wegs, ganzzahlig um 1, von „aus“ auf das Minimum (K13)", () => {
  const level = byId("level");
  assert.ok(Math.abs(stepParam(level, 1, 1) - 1.02) < 1e-9);
  assert.equal(stepParam(level, 2, 1), 2);
  assert.equal(stepParam(byId("passes"), 2, -1), 1);
  const hold = byId("holdDb");
  assert.equal(stepParam(hold, -60, -1), null);
  assert.equal(stepParam(hold, null, 1), -60);
  assert.equal(stepParam(hold, null, -1), null);
});

test("formatParam: drei gültige Stellen, Komma, Einheit, „aus“ (K13)", () => {
  assert.equal(formatParam(byId("decayLow"), 12), "12,0 s");
  assert.equal(formatParam(byId("contactLow"), 0.0033), "3,30 ms");
  assert.equal(formatParam(byId("passes"), 2), "2 Durchgänge");
  assert.equal(formatParam(byId("level"), 1), "1,00");
  assert.equal(formatParam(byId("holdDb"), null), "aus");
  assert.equal(formatParam(byId("holdDb"), -12), "-12,0 dB");
  assert.equal(formatParam(byId("bassFrom"), 300), "300 Hz");
});

test("parseParamInput: Anzeige-Einheit, Komma, begrenzt, „aus“, sonst undefined (K13)", () => {
  assert.equal(parseParamInput(byId("contactLow"), "2,5"), 0.0025);
  assert.equal(parseParamInput(byId("level"), " 1.5 "), 1.5);
  assert.equal(parseParamInput(byId("level"), "9"), 2);
  assert.equal(parseParamInput(byId("passes"), "2,6"), 3);
  assert.equal(parseParamInput(byId("holdDb"), "aus"), null);
  assert.equal(parseParamInput(byId("holdDb"), ""), null);
  assert.equal(parseParamInput(byId("level"), ""), undefined);
  assert.equal(parseParamInput(byId("level"), "abc"), undefined);
  assert.equal(formatNumber(byId("contactLow"), 0.0033), "3,30");
});

test("Jeder Regler hat einen Erklärsatz (K13)", () => {
  for (const p of STRING_PARAMS) assert.ok(p.help && p.help.length > 20, p.id);
});
