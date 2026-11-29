import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { type ServerSzenenArt, szenenArtenAbfrage, szenenArtVerfuegbar } from "../../../api/apps";
import { useAppAn } from "../../../app/appSchalter";
import { type AppManifest, useAlleApps } from "../../../app/apps";
import { darfMit, useRechte } from "../../../app/berechtigungen";
import { type BeliebigerAnbieter, szenenAnbieter } from ".";

/**
 * Zustand einer Szenenart in dieser Oberfläche:
 * `verfuegbar`; `aus` (Modul ausgeschaltet, der Bildschirm überspringt sie); `ohne_recht` (die
 * Rolle sieht das Quellmodul nicht); `unbekannt` (der Server kennt sie, diese Oberfläche nicht).
 */
export type SzenenZustand = "verfuegbar" | "aus" | "ohne_recht" | "unbekannt";

export interface SzenenLage {
  zustand: SzenenZustand;
  anbieter: BeliebigerAnbieter | undefined;
  app: AppManifest | undefined;
  /** Was der Server zu dieser Art meldet (Standardtitel, Herkunft) */
  server: ServerSzenenArt | undefined;
}

/**
 * Lage je Szenenart aus `GET /displays/scene-kinds`, `GET /apps` und den Rechten. Scheitert eine
 * Anfrage (älterer Server, 404, offline), ist jede bekannte Art verfügbar.
 */
export function useSzenenLage(): (art: string) => SzenenLage {
  const { data } = useQuery(szenenArtenAbfrage());
  const an = useAppAn();
  const apps = useAlleApps();
  const rechte = useRechte();
  return useCallback(
    (art: string): SzenenLage => {
      const eintrag = szenenAnbieter(art);
      const server = Array.isArray(data) ? data.find((s) => s.kind === art) : undefined;
      const appId = eintrag?.app ?? server?.app;
      const app = apps.find((a) => a.id === appId);
      const zustand: SzenenZustand = !eintrag
        ? "unbekannt"
        : !szenenArtVerfuegbar(data, art) || !an(eintrag.app)
          ? "aus"
          : app?.berechtigung !== undefined && !darfMit(rechte, app.berechtigung)
            ? "ohne_recht"
            : "verfuegbar";
      return { zustand, anbieter: eintrag, app, server };
    },
    [data, an, apps, rechte],
  );
}
