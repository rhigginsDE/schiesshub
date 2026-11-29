import { createRoute } from "@tanstack/react-router";
import { ListTodo } from "lucide-react";
import type { ModulManifest } from "../../app/modul";
import { rootRoute } from "../../app/rootRoute";
import { AblaufSeite } from "./AblaufSeite";
import { TURNIERE_APP, UEBERSICHT_ID, UEBERSICHT_PFAD } from "./pfade";

const uebersichtRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: UEBERSICHT_PFAD,
  component: AblaufSeite,
});

/**
 * Übersicht des Moduls Turniere: erste Station von Turniere, Ziel der Modul-Karte auf der
 * Startseite. Zeigt den Ablauf des gewählten Turniers mit dem nächsten Schritt.
 */
export const turniere: ModulManifest = {
  id: UEBERSICHT_ID,
  namensraum: UEBERSICHT_ID,
  app: TURNIERE_APP,
  navigation: { art: "station", pfad: UEBERSICHT_PFAD, icon: ListTodo, reihenfolge: 0 },
  berechtigung: "tournament.read",
  routen: [uebersichtRoute],
  titelTurnier: "aktiv",
};
