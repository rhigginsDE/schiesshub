import { MonitorPlay, Trophy } from "lucide-react";
import type { AppManifest } from "../app/apps";

/**
 * Alle Apps (für Nutzer: Module) der Oberfläche. Jede Station und jeder Bereich nennt im Manifest
 * seine App (`ModulManifest.app`). Die Kennungen sind dieselben wie in `GET /api/v1/apps`.
 */
export const apps: AppManifest[] = [
  {
    id: "turniere",
    namensraum: "turnier",
    icon: Trophy,
    reihenfolge: 10,
    berechtigung: "tournament.read",
  },
  { id: "anzeige", namensraum: "anzeige", icon: MonitorPlay, reihenfolge: 40 },
];
