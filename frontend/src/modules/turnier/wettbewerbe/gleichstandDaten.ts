import { queryOptions } from "@tanstack/react-query";
import { apiGet, apiSenden } from "../../../api/client";
import type { Definition, Erfassungsart, Maskenbeschreibung, MaskenNotiz } from "../typen";

/**
 * Gleichstand eines Wettbewerbs aus der Maskenbeschreibung des Servers: gespeichert
 * (`GET …/competitions/{id}/form`) oder für ungespeicherte Änderungen (`POST …/form-preview`).
 * Alle Texte kommen fertig vom Server; hier wird nichts formuliert, nur nach Art einsortiert.
 */

const kodiert = encodeURIComponent;

/** Beginnt mit `turnier`, damit die Ereignisse des Moduls die Angaben mit neu laden. */
export const maskeSchluessel = (turnierId: string, wettbewerbId: string, art: Erfassungsart) =>
  ["turnier", turnierId, "wettbewerb", wettbewerbId, "maske", art] as const;

export const wettbewerbMaskeAbfrage = (
  turnierId: string,
  wettbewerbId: string,
  art: Erfassungsart,
) =>
  queryOptions({
    queryKey: maskeSchluessel(turnierId, wettbewerbId, art),
    queryFn: ({ signal }) =>
      apiGet<Maskenbeschreibung>(
        `/tournaments/${kodiert(turnierId)}/competitions/${kodiert(wettbewerbId)}/form`,
        { parameter: { capture_mode: art }, signal },
      ),
  });

/** `schluessel`: stabile Form von Definition und Erfassungsart (für den Cache). */
export const maskeVorschauAbfrage = (
  turnierId: string,
  definition: Definition,
  art: Erfassungsart,
  schluessel: string,
) =>
  queryOptions({
    queryKey: ["turnier", turnierId, "masken-vorschau", schluessel] as const,
    queryFn: ({ signal }) =>
      apiSenden<Maskenbeschreibung>(
        "POST",
        `/tournaments/${kodiert(turnierId)}/competitions/form-preview`,
        { definition, capture_mode: art },
        { signal },
      ),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });

/**
 * Arten, die nicht zum Gleichstand gehören (Erfassung: Zehntel, freiwillige Zehner, gemeinsame
 * Wettkampfzeit). Alles andere steht beim Gleichstand, auch Arten, die das Frontend noch nicht
 * kennt: Ein Servertext geht nie verloren.
 */
const NICHT_GLEICHSTAND: readonly string[] = ["tenths", "tens_optional", "competition_time_total"];

/** Offene Punkte: Das muss jemand selbst entscheiden oder es lässt sich so nicht rechnen. */
const OFFEN: readonly string[] = ["tie_break_manual", "tie_break_series_sum"];

export interface GleichstandNotiz {
  kind: MaskenNotiz["kind"];
  text: string;
  /** Als Hinweis gekennzeichnet (offener Punkt) */
  offen: boolean;
}

export function gleichstandNotizen(form: Maskenbeschreibung): GleichstandNotiz[] {
  return form.note_items
    .filter((notiz) => !NICHT_GLEICHSTAND.includes(notiz.kind) && notiz.text.trim() !== "")
    .map((notiz) => ({ kind: notiz.kind, text: notiz.text, offen: OFFEN.includes(notiz.kind) }));
}

export interface GleichstandTeil {
  /** Plätze, für die die Kette gilt: `bis` = bis Platz N, `ab` = ab Platz N+1, `alle` = ohne Grenze */
  art: "alle" | "bis" | "ab";
  platz: number | null;
  kriterien: readonly { id: string; text: string }[];
}

/**
 * Die Kette, mit `tie_breakers_until_place` in zwei Teile geteilt. Nennt die Wertung ab Platz N+1
 * kein Kriterium und sagt der Server das selbst (`tie_shared_place`), entfällt der leere zweite
 * Teil: Der Servertext steht dann bei den Notizen.
 */
export function gleichstandTeile(form: Maskenbeschreibung): GleichstandTeil[] {
  const bis = form.tie_breakers_until_place ?? null;
  if (bis === null) return [{ art: "alle", platz: null, kriterien: form.tie_breakers_items }];
  const teile: GleichstandTeil[] = [{ art: "bis", platz: bis, kriterien: form.tie_breakers_items }];
  const gleicherPlatz = form.note_items.some((notiz) => notiz.kind === "tie_shared_place");
  if (form.tie_breakers_after_items.length > 0 || !gleicherPlatz) {
    teile.push({ art: "ab", platz: bis + 1, kriterien: form.tie_breakers_after_items });
  }
  return teile;
}
