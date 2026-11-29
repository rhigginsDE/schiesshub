import { queryOptions } from "@tanstack/react-query";
import { apiGet } from "./client";
import type { components } from "./schema.gen";

/**
 * Module (Apps) und Szenenarten des Servers: `GET /apps` und `GET /displays/scene-kinds`. Ein
 * Server ohne diese Endpunkte (Fehler, 404, offline) heißt hier: alle Module an, alle Szenenarten
 * verfügbar.
 */

/** Eine App des Servers (für Nutzer: ein Modul). */
export type ServerApp = components["schemas"]["AppOut"];

/** Eine Szenenart, wie sie der Server kennt, mit ihrer Herkunft. */
export type ServerSzenenArt = components["schemas"]["SceneKindOut"];

export const appsSchluessel = {
  apps: ["apps"] as const,
  szenenArten: ["anzeige", "szenen-arten"] as const,
};

/** Nicht wiederholen: Ein Server ohne den Endpunkt antwortet beim zweiten Mal nicht anders. */
export const appsAbfrage = () =>
  queryOptions({
    queryKey: appsSchluessel.apps,
    queryFn: ({ signal }) => apiGet<ServerApp[]>("/apps", { signal }),
    retry: false,
    staleTime: 60_000,
  });

export const szenenArtenAbfrage = () =>
  queryOptions({
    queryKey: appsSchluessel.szenenArten,
    queryFn: ({ signal }) => apiGet<ServerSzenenArt[]>("/displays/scene-kinds", { signal }),
    retry: false,
    staleTime: 60_000,
  });

/**
 * Ist die App eingeschaltet? Ohne Antwort (lädt, Fehler, 404, unbekannte App) gilt sie als an:
 * Die Navigation verschwindet nie wegen eines Netzfehlers.
 */
export function appEingeschaltet(server: readonly ServerApp[] | undefined, id: string): boolean {
  if (!Array.isArray(server)) return true;
  return server.find((app) => app.id === id)?.enabled !== false;
}

/** Ist die Szenenart verfügbar? Ohne Antwort oder unbekannt: ja. */
export function szenenArtVerfuegbar(
  server: readonly ServerSzenenArt[] | undefined,
  art: string,
): boolean {
  if (!Array.isArray(server)) return true;
  return server.find((eintrag) => eintrag.kind === art)?.available !== false;
}
