import type { FeldFehler } from "../../../api/client";
import { SZENEN_ARTEN, szenenAnbieter } from "../szenen";
import type { Anzeige, AnzeigeKonfig, Szene, SzenenArt } from "../typen";

/** Was die Verwaltung bearbeitet und mit einem Knopf speichert. */
export interface Entwurf {
  tournament_id: string | null;
  device_id: string | null;
  konfig: AnzeigeKonfig;
}

export { SZENEN_ARTEN };

/** Szene mit allen Feldern, auch denen, die der Server mit Standardwerten auffüllen würde. */
export function vollstaendigeSzene(szene: Szene): Szene {
  // Unbekannte Arten bleiben unverändert (der Server kennt sie, diese Oberfläche nicht).
  return szenenAnbieter(szene.kind)?.vollstaendig(szene) ?? szene;
}

export function konfigNormal(konfig: AnzeigeKonfig): AnzeigeKonfig {
  return {
    scenes: (konfig.scenes ?? []).map(vollstaendigeSzene),
    name_mode: konfig.name_mode,
    show_club: konfig.show_club === true ? "as_person" : konfig.show_club,
    ticker: konfig.ticker?.trim() ? konfig.ticker : null,
    show_backup_warning: konfig.show_backup_warning ?? null,
    show_provisional_note: konfig.show_provisional_note,
    theme: konfig.theme,
  };
}

export function entwurfAus(anzeige: Anzeige): Entwurf {
  return {
    tournament_id: anzeige.tournament_id,
    device_id: anzeige.device_id,
    konfig: konfigNormal(anzeige.config),
  };
}

/** Gleich im Sinne des Servers (normalisiert, z. B. leere Laufzeile = keine). */
export function gleicherEntwurf(a: Entwurf, b: Entwurf): boolean {
  return (
    a.tournament_id === b.tournament_id &&
    a.device_id === b.device_id &&
    JSON.stringify(konfigNormal(a.konfig)) === JSON.stringify(konfigNormal(b.konfig))
  );
}

/** Freie ID für eine neue Szene: `startliste`, sonst `startliste-2`, `startliste-3` … */
export function neueSzenenId(art: SzenenArt, vorhandene: readonly string[]): string {
  const stamm = szenenAnbieter(art)?.idStamm ?? art.replaceAll("_", "-");
  if (!vorhandene.includes(stamm)) return stamm;
  let nr = 2;
  while (vorhandene.includes(`${stamm}-${nr}`)) nr += 1;
  return `${stamm}-${nr}`;
}

/** Neue Szene mit den Standardwerten des Servers (aus dem Register der Szenenarten). */
export function neueSzene(
  art: SzenenArt,
  vorhandene: readonly string[],
  standId: string | null,
  ueberschrift: string,
): Szene {
  const eintrag = szenenAnbieter(art);
  if (!eintrag) throw new Error(`Unbekannte Szenenart ${art}`);
  const basis = { id: neueSzenenId(art, vorhandene), seconds: 20, title: null };
  return eintrag.neu(basis, { standId, ueberschrift });
}

/** Turnier und Inhalt in einem `PATCH /displays/{id}`. */
export interface AnzeigeAenderung {
  tournament_id?: string | null;
  config?: AnzeigeKonfig;
}

/** Ein Schritt beim Speichern: Turnier und Inhalt zusammen, das Gerät für sich. */
export type SpeicherSchritt =
  | { art: "anzeige"; aenderung: AnzeigeAenderung }
  | { art: "geraet"; wert: string | null };

/**
 * Was beim Speichern an den Server geht. Turnier und Szenen gehen in einer Anfrage
 * (`PATCH` mit `config`); der Server prüft die Szenen gegen das neue Turnier. Das Gerät hat einen
 * eigenen Endpunkt und kommt danach.
 */
export function speicherSchritte(server: Entwurf, entwurf: Entwurf): SpeicherSchritt[] {
  const schritte: SpeicherSchritt[] = [];
  const aenderung: AnzeigeAenderung = {};
  if (server.tournament_id !== entwurf.tournament_id) {
    aenderung.tournament_id = entwurf.tournament_id;
  }
  const konfig = konfigNormal(entwurf.konfig);
  if (JSON.stringify(konfigNormal(server.konfig)) !== JSON.stringify(konfig)) {
    aenderung.config = konfig;
  }
  if (Object.keys(aenderung).length > 0) schritte.push({ art: "anzeige", aenderung });
  if (server.device_id !== entwurf.device_id) {
    schritte.push({ art: "geraet", wert: entwurf.device_id });
  }
  return schritte;
}

/** Was die Vorschau an den Server schickt: der Entwurf, ohne ihn zu speichern. */
export function vorschauAnfrage(entwurf: Entwurf): {
  config: AnzeigeKonfig;
  tournament_id: string | null;
} {
  return { config: konfigNormal(entwurf.konfig), tournament_id: entwurf.tournament_id };
}

/** Feldpfad des Servers ohne `config.`-Vorsilbe: `config.scenes.0.rows` → `scenes.0.rows`. */
export function feldOhneKonfig(feld: string): string {
  return feld.startsWith("config.") ? feld.slice("config.".length) : feld;
}

/** Meldungen zu einem Feld und allem darunter (`scenes.2` trifft `scenes.2.competition_ids.0`). */
export function fehlerZu(felder: readonly FeldFehler[], pfad: string): string | undefined {
  const treffer = felder
    .filter((fehler) => {
      const feld = feldOhneKonfig(fehler.feld);
      return feld === pfad || feld.startsWith(`${pfad}.`);
    })
    .map((fehler) => fehler.meldung);
  return treffer.length > 0 ? [...new Set(treffer)].join(" · ") : undefined;
}

/** Meldungen, die keinem bekannten Feld zuzuordnen sind (oben über dem Formular zeigen). */
export function uebrigeFehler(
  felder: readonly FeldFehler[],
  bekannt: (feld: string) => boolean,
): string[] {
  return felder.filter((fehler) => !bekannt(feldOhneKonfig(fehler.feld))).map((f) => f.meldung);
}
