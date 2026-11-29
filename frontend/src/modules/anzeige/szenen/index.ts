import type { ComponentType } from "react";
import type { FeedSzene, SzenenArt } from "../typen";
import { ANZEIGE_SZENEN, RuheDarstellung } from "./anzeige";
import type { BeliebigerAnbieter, DarstellungProps } from "./register";
import { TURNIER_SZENEN } from "./turniere";

export type { BeliebigerAnbieter, SzenenAnbieter } from "./register";
export { hilfeSchluessel, titelSchluessel } from "./register";

/**
 * Register der Szenenarten: jede App meldet ihre Arten an. Ein neues Modul trägt seine Liste
 * hier ein; Editor und Bildschirm bauen Menü, Felder und Darstellung daraus.
 */
export const SZENEN_ANBIETER: readonly BeliebigerAnbieter[] = [
  ...TURNIER_SZENEN,
  ...ANZEIGE_SZENEN,
];

/** Anbieter einer Art; `undefined` = Art, die diese Oberfläche nicht kennt. */
export function szenenAnbieter(art: string): BeliebigerAnbieter | undefined {
  return SZENEN_ANBIETER.find((eintrag) => eintrag.art === art);
}

/** Alle Arten, die der Editor anbietet, in der Reihenfolge der Anmeldung. */
export const SZENEN_ARTEN: readonly SzenenArt[] = SZENEN_ANBIETER.map((eintrag) => eintrag.art);

type Darstellung = ComponentType<DarstellungProps<FeedSzene["kind"]>>;

/** Darstellung einer Feed-Szene auf dem Bildschirm; die Ruhe-Szene bringt die Anzeige selbst mit. */
export function schirmDarstellung(art: string): Darstellung | undefined {
  if (art === "idle") return RuheDarstellung as unknown as Darstellung;
  return szenenAnbieter(art)?.Darstellung as unknown as Darstellung | undefined;
}
