// Knöpfe, die beim Gedrückthalten wiederholen: Stimmton, Klaviatur, Transposition (main.js), Cent-Feld (Z3.12).

// Abstand der Wiederholungen beim Halten: Stimmton schnell (W2), Klaviatur und Transposition langsamer (Z19).
export const FAST_REPEAT_MS = 60;
export const SLOW_REPEAT_MS = 150;

// Ruft `action` beim Drücken sofort auf und wiederholt sie nach 0,4 s alle `intervalMs`,
// solange der Button gedrückt bleibt.
export function addRepeatOnHold(button, action, intervalMs = FAST_REPEAT_MS) {
  let delayTimer = null;
  let repeatTimer = null;
  const stop = () => {
    clearTimeout(delayTimer);
    clearInterval(repeatTimer);
  };
  button.addEventListener("pointerdown", event => {
    event.preventDefault();
    stop();
    action();
    delayTimer = setTimeout(() => { repeatTimer = setInterval(action, intervalMs); }, 400);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(type => button.addEventListener(type, stop));
}
