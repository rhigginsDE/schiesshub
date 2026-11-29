import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { appEingeschaltet, appsAbfrage } from "../api/apps";

/**
 * Ob eine App (für Nutzer: ein Modul) auf diesem Server eingeschaltet ist, aus `GET /apps`.
 * Lädt die Liste noch oder scheitert sie (offline, 404 bei älterem Server), gilt jede App als an.
 * `null` = Plattform (System), immer an.
 */
export function useAppAn(): (app: string | null) => boolean {
  const { data } = useQuery(appsAbfrage());
  return useCallback((app: string | null) => app === null || appEingeschaltet(data, app), [data]);
}
