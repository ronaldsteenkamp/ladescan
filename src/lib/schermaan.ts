/**
 * Houdt het scherm aan zolang de app in beeld is (Wake Lock API). De browser laat de vergrendeling los als de app naar de
 * achtergrond gaat, en soms uit zichzelf (batterijbesparing). Daarom opnieuw vragen bij terugkomen, bij een tik en elke halve minuut.
 */
interface Slot {
  released: boolean;
}

export function houdSchermAan(): void {
  const wl = (navigator as unknown as { wakeLock?: { request(soort: 'screen'): Promise<Slot> } }).wakeLock;
  if (!wl) return;
  let slot: Slot | undefined;
  let bezig = false;
  const vraag = async () => {
    if (bezig || document.hidden || (slot && !slot.released)) return;
    bezig = true;
    try {
      slot = await wl.request('screen');
    } catch {
      // mag nu niet (bijv. batterijbesparing, of eerst een tik nodig): later opnieuw
    } finally {
      bezig = false;
    }
  };
  document.addEventListener('visibilitychange', () => void vraag());
  addEventListener('pointerup', () => void vraag());
  setInterval(() => void vraag(), 30_000);
  void vraag();
}
