// Z30, Z36: Module im Feld rechts der Harmonieklaviatur. „Start“ (Tastenbereich, Transposition, Stimmton, ⛶) ist
// sichtbar, solange kein anderes Modul vorn liegt. „Stimmung anpassen“ und „Instrument anpassen“ schaltet je ein
// Knopf ✎. Beide können zugleich aktiv sein; das zuletzt nach vorn geholte überdeckt das andere.
// Regel: Blendet man ein Modul aus oder endet es, erscheint wieder, was vorher sichtbar war („Start“ oder ein Modul,
// das noch aktiv ist).
// Zustand: `{ active: [id, …], shown: [id, …] }`. `shown` ist die Reihenfolge, in der die sichtbaren Module nach vorn
// kamen, das letzte liegt vorn; ausgeblendete und beendete fallen heraus, leer heißt „Start“.
// Welches Modul sichtbar ist, regelt das CSS über `data-modul` an #app.
export const MODULES = ["tuning", "instrument"];

export const NO_MODULE = Object.freeze({ active: [], shown: [] });

// Das vordere Modul oder null („Start“).
export function frontModule(modules) {
  return modules.shown[modules.shown.length - 1] ?? null;
}

// Das sichtbare Modul: das vordere, sonst „start“.
export function visibleModule(modules) {
  return frontModule(modules) ?? "start";
}

// Aktiv, aber nicht vorn: Der Knopf zeigt oben einen Streifen.
export function isCovered(modules, id) {
  return modules.active.includes(id) && frontModule(modules) !== id;
}

const without = (list, id) => list.filter((m) => m !== id);

// Tipp auf den Knopf ✎ von `id`. Liegt das Modul nicht vorn, wird es aktiv und kommt nach vorn. Liegt es vorn, wird es
// ausgeblendet; mit `keep` bleibt es dabei aktiv, sonst wird es beendet.
export function pressModule(modules, id, { keep }) {
  if (frontModule(modules) !== id) {
    const active = modules.active.includes(id) ? modules.active : [...modules.active, id];
    return { active, shown: [...without(modules.shown, id), id] };
  }
  if (keep) return { active: modules.active, shown: without(modules.shown, id) };
  return deactivateModule(modules, id);
}

// Beendet `id` (Speichern, Abbrechen, Schließen).
export function deactivateModule(modules, id) {
  return { active: without(modules.active, id), shown: without(modules.shown, id) };
}

// Bedienung. `buttons` sind die Knöpfe ✎ je Modul. `hooks[id]`:
// - `keep()`: ob ein Tipp auf den vorderen Knopf das Modul nur ausblendet (sonst schließt er es),
// - `start()`: beim Aktivieren, `show(front)`: beim Wechsel nach vorn bzw. nach hinten.
// Zurück kommt `deactivate(id)` für das Ende im Modul selbst (Speichern, Abbrechen).
export function setupModules({ app, buttons, hooks }) {
  let modules = NO_MODULE;

  function apply(next) {
    const previous = modules;
    modules = next;
    app.dataset.modul = visibleModule(modules);
    for (const id of MODULES) {
      buttons[id].classList.toggle("front", frontModule(modules) === id);
      buttons[id].classList.toggle("covered", isCovered(modules, id));
    }
    // Erst nach hinten, dann nach vorn: Das Anpass-Feld räumt auf, bevor ein anderes Modul erscheint.
    const before = frontModule(previous);
    const after = frontModule(modules);
    for (const id of MODULES) {
      if (before === id && after !== id) hooks[id].show(false);
    }
    for (const id of MODULES) {
      if (before !== id && after === id) {
        if (previous.active.includes(id)) hooks[id].show(true);
        else hooks[id].start();
      }
    }
  }

  for (const id of MODULES) {
    buttons[id].addEventListener("click", () => apply(pressModule(modules, id, { keep: hooks[id].keep() })));
  }
  apply(NO_MODULE);

  return { deactivate: (id) => apply(deactivateModule(modules, id)) };
}
