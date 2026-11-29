import type { LucideIcon } from "lucide-react";
import type { ComponentType } from "react";
import type { Takt } from "../rotation";
import type { FeedKopf, FeedSzene, Szene, SzenenArt, SzeneVon } from "../typen";
import type { OptionenProps } from "../verwaltung/SzenenOptionen";

/** Einstellungen einer Szene einer Art. */
export type SzeneDerArt<A extends SzenenArt> = Extract<Szene, { kind: A }>;

/** Was jede neue Szene mitbringt. */
export interface SzenenBasis {
  id: string;
  seconds: number;
  title: null;
}

/** Daten für eine neue Szene (z. B. der erste Schießstand des Turniers). */
export interface NeuKontext {
  standId: string | null;
  /** Vorgabe für die Überschrift eines Hinweises */
  ueberschrift: string;
}

export interface DarstellungProps<A extends FeedSzene["kind"]> {
  szene: SzeneVon<A>;
  kopf: FeedKopf;
  takt: Takt;
}

/**
 * Eine Szenenart (für Nutzer: Ansicht), angemeldet von einer App. Die Anzeige kennt keine Art
 * beim Namen: Editor und Bildschirm holen Icon, Texte, Felder und Darstellung von hier. Texte im
 * Namensraum `anzeige`: `art.<art>` (Name) und `art_hilfe.<art>` (ein Satz, was sie zeigt).
 */
export interface SzenenAnbieter<A extends SzenenArt = SzenenArt> {
  art: A;
  /** App, aus der die Art kommt (`AppManifest.id`, wie `app` in `GET /displays/scene-kinds`) */
  app: string;
  icon: LucideIcon;
  /** Stamm für die ID neuer Szenen (`startliste`, `startliste-2` …) */
  idStamm: string;
  /** Neue Szene mit den Standardwerten des Servers */
  neu(basis: SzenenBasis, kontext: NeuKontext): SzeneDerArt<A>;
  /** Alle Felder, auch die, die der Server mit Standardwerten auffüllen würde */
  vollstaendig(szene: SzeneDerArt<A>): SzeneDerArt<A>;
  /** Pflichtfelder leer: so nicht speicherbar */
  unvollstaendig?(szene: SzeneDerArt<A>): boolean;
  /** Felder der Art im Szenen-Editor */
  Optionen: ComponentType<OptionenProps<SzeneDerArt<A>>>;
  /** Darstellung auf dem Bildschirm */
  Darstellung: ComponentType<DarstellungProps<A>>;
}

/** Ein Anbieter einer beliebigen Art (für Listen und Nachschlagen). */
export type BeliebigerAnbieter = SzenenAnbieter<SzenenArt>;

/** Typprüfung je Art, gespeichert als Anbieter einer beliebigen Art. */
export function anbieter<A extends SzenenArt>(eintrag: SzenenAnbieter<A>): BeliebigerAnbieter {
  return eintrag as unknown as BeliebigerAnbieter;
}

/** Titel-Schlüssel einer Art im Namensraum `anzeige`. */
export const titelSchluessel = (art: string) => `art.${art}`;
export const hilfeSchluessel = (art: string) => `art_hilfe.${art}`;
