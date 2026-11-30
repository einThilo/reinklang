// Z30: Module im Feld rechts der Harmonieklaviatur. Der Button „Modul“ schaltet der Reihe nach weiter, nach dem
// Laden ist immer das erste aktiv. Welches Modul sichtbar ist, regelt das CSS über `data-modul` an #app.
export const MODULES = [
  { id: "start", name: "Start" },
  { id: "instrument", name: "Instrument" }
];

// Das Modul nach `id`; nach dem letzten und bei unbekanntem `id` das erste.
export function nextModule(id, modules = MODULES) {
  const index = modules.findIndex((m) => m.id === id);
  return modules[(index + 1) % modules.length].id;
}

// `button` ist der Button „Modul“, `label` darin das Feld für den Namen des aktiven Moduls.
export function setupModules({ app, button, label }) {
  let current = MODULES[0].id;
  function show(id) {
    current = id;
    app.dataset.modul = id;
    label.textContent = MODULES.find((m) => m.id === id).name;
  }
  button.addEventListener("click", () => show(nextModule(current)));
  show(current);
}
