import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

// sw.js in einer Attrappe ausführen: `caches` ist eine Map, `fetch` und die Wartezeit stellt der Test.
function loadWorker({ fetchImpl, fireTimeout = false, cacheNames = [] }) {
  const stored = new Map();
  const names = new Set(cacheNames);
  const listeners = {};
  const cache = {
    // Wie Chrome: `put` ersetzt den Eintrag und hängt ihn hinten an, `ignoreSearch` liefert den ältesten Treffer.
    put: async (request, response) => {
      const url = typeof request === "string" ? request : request.url;
      stored.delete(url);
      stored.set(url, response);
    },
    match: async (request, options = {}) => {
      const url = typeof request === "string" ? request : request.url;
      if (!options.ignoreSearch) return stored.get(url);
      for (const [key, value] of stored) if (key.split("?")[0] === url.split("?")[0]) return value;
      return undefined;
    },
    addAll: async () => {}
  };
  const context = {
    self: {
      location: { origin: "https://example.org" },
      addEventListener: (type, fn) => { listeners[type] = fn; },
      skipWaiting: () => {},
      clients: { claim: async () => {} }
    },
    caches: {
      open: async () => cache,
      keys: async () => [...names],
      delete: async name => names.delete(name)
    },
    fetch: fetchImpl,
    setTimeout: fn => { if (fireTimeout) setImmediate(fn); },
    Request: class { constructor(url) { this.url = url; } },
    URL
  };
  vm.runInNewContext(source, context);
  const respond = url => new Promise(resolve => listeners.fetch({
    request: { method: "GET", url },
    respondWith: promise => resolve(promise)
  }));
  const activate = () => new Promise(resolve => listeners.activate({ waitUntil: resolve }));
  return { stored, respond, activate, names };
}

const response = body => ({ ok: true, body, clone: () => response(body) });
const URL_PAGE = "https://example.org/reinklang/";

test("mit Netz: neueste Fassung aus dem Netz, wird gespeichert", async () => {
  const worker = loadWorker({ fetchImpl: async () => response("neu") });
  worker.stored.set(URL_PAGE, response("alt"));
  assert.equal((await worker.respond(URL_PAGE)).body, "neu");
  assert.equal(worker.stored.get(URL_PAGE).body, "neu");
});

test("ohne Netz: gespeicherte Fassung, auch mit ?diagnose=1", async () => {
  const worker = loadWorker({ fetchImpl: async () => { throw new TypeError("offline"); } });
  worker.stored.set(URL_PAGE, response("alt"));
  assert.equal((await worker.respond(URL_PAGE + "?diagnose=1")).body, "alt");
});

test("ohne Netz: neueste Seite, auch wenn eine alte mit ?… gespeichert ist (S21)", async () => {
  let online = true;
  const worker = loadWorker({ fetchImpl: async () => {
    if (!online) throw new TypeError("offline");
    return response("neu");
  } });
  worker.stored.set(URL_PAGE + "?diagnose=1", response("alt"));
  await worker.respond(URL_PAGE);
  online = false;
  assert.equal((await worker.respond(URL_PAGE)).body, "neu");
  assert.equal((await worker.respond(URL_PAGE + "?diagnose=1")).body, "neu");
});

test("Aktivieren löscht alte Speicher (S21)", async () => {
  const worker = loadWorker({ fetchImpl: async () => response(""), cacheNames: ["reinklang", "reinklang-2"] });
  await worker.activate();
  assert.deepEqual([...worker.names], ["reinklang-2"]);
});

test("Netz zu langsam: nach der Wartezeit die gespeicherte Fassung", async () => {
  const worker = loadWorker({ fetchImpl: () => new Promise(() => {}), fireTimeout: true });
  worker.stored.set(URL_PAGE, response("alt"));
  assert.equal((await worker.respond(URL_PAGE)).body, "alt");
});

test("Netz zu langsam und nichts gespeichert: weiter auf das Netz warten", async () => {
  let answer;
  const worker = loadWorker({ fetchImpl: () => new Promise(resolve => { answer = resolve; }), fireTimeout: true });
  const pending = worker.respond(URL_PAGE);
  setTimeout(() => answer(response("spät")), 5);
  assert.equal((await pending).body, "spät");
});

test("Dateiliste enthält alle Dateien der Seite", () => {
  const files = JSON.parse(source.match(/const FILES = (\[[^\]]*\]);/)[1]);
  const expected = ["./", "index.html", "manifest.webmanifest"];
  for (const dir of ["css", "js", "icons"]) {
    for (const name of readdirSync(new URL(`../${dir}/`, import.meta.url))) expected.push(`${dir}/${name}`);
  }
  assert.deepEqual([...files].sort(), expected.sort());
});
