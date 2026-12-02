// Z30, Z36: Module im Feld rechts der Harmonieklaviatur. „Start“ (Tastenbereich, Transposition, Stimmton, ⛶) ist
// sichtbar, solange kein anderes Modul vorn liegt. „Stimmung anpassen“ und „Instrument anpassen“ schaltet je ein
// Knopf ✎. Beide können zugleich aktiv sein; das zuletzt nach vorn geholte überdeckt das andere.
// Zustand: `{ active: [id, …], front: id | null }`; `front` ist immer eines der aktiven oder null („Start“).
// Welches Modul sichtbar ist, regelt das CSS über `data-modul` an #app.
export const MODULES = ["tuning", "instrument"];

export const NO_MODULE = Object.freeze({ active: [], front: null });

// Das sichtbare Modul: das vordere, sonst „start“.
export function visibleModule(modules) {
  return modules.front ?? "start";
}

// Aktiv, aber nicht vorn: Der Knopf zeigt oben einen Streifen.
export function isCovered(modules, id) {
  return modules.active.includes(id) && modules.front !== id;
}

// Tipp auf den Knopf ✎ von `id`. Liegt das Modul nicht vorn, wird es aktiv und kommt nach vorn. Liegt es vorn, wird es
// ausgeblendet („Start“ ist zu sehen); mit `keep` bleibt es dabei aktiv, sonst wird es deaktiviert und ein anderes
// aktives kommt nach vorn.
export function pressModule(modules, id, { keep }) {
  if (modules.front !== id) {
    return { active: modules.active.includes(id) ? modules.active : [...modules.active, id], front: id };
  }
  if (keep) return { active: modules.active, front: null };
  return deactivateModule(modules, id);
}

// Beendet `id` (Speichern, Abbrechen, Schließen). Lag es vorn, kommt das andere aktive nach vorn, sonst „Start“.
export function deactivateModule(modules, id) {
  const active = modules.active.filter((m) => m !== id);
  const front = modules.front === id ? (active[active.length - 1] ?? null) : modules.front;
  return { active, front };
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
      buttons[id].classList.toggle("front", modules.front === id);
      buttons[id].classList.toggle("covered", isCovered(modules, id));
    }
    // Erst nach hinten, dann nach vorn: Das Anpass-Feld räumt auf, bevor ein anderes Modul erscheint.
    for (const id of MODULES) {
      if (previous.front === id && modules.front !== id) hooks[id].show(false);
    }
    for (const id of MODULES) {
      if (previous.front !== id && modules.front === id) {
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
