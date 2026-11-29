import { createRoute } from "@tanstack/react-router";
import { UserPlus } from "lucide-react";
import type { ModulManifest } from "../../app/modul";
import { rootRoute } from "../../app/rootRoute";
import { AnmeldungSeite } from "./AnmeldungSeite";
import { startsEreignisse } from "./api";

export const ANMELDUNG_ID = "anmeldung";
const PFAD = "/anmeldung";

const route = createRoute({
  getParentRoute: () => rootRoute,
  path: PFAD,
  component: () => <AnmeldungSeite station={ANMELDUNG_ID} icon={UserPlus} />,
});

export const anmeldung: ModulManifest = {
  id: ANMELDUNG_ID,
  namensraum: ANMELDUNG_ID,
  app: "turniere",
  navigation: { art: "station", pfad: PFAD, icon: UserPlus, reihenfolge: 20 },
  titelTurnier: "aktiv",
  // Ansehen reicht für die Station; buchen und kassieren braucht `entry.edit`.
  berechtigung: ["entry.read", "entry.edit"],
  routen: [route],
  ereignisse: startsEreignisse,
};
