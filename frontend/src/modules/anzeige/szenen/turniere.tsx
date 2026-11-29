import { LayoutGrid, ListOrdered, Medal, Radio } from "lucide-react";
import { LiveWertung, Siegerliste } from "../schirm/Rangliste";
import { StandAnzeige } from "../schirm/StandSzene";
import { StartlistenSzene } from "../schirm/Startliste";
import {
  LiveOptionen,
  SiegerOptionen,
  StandOptionen,
  StartlistenOptionen,
} from "../verwaltung/SzenenOptionen";
import { anbieter } from "./register";

/**
 * Ansichten, die das Modul Turniere für die Anzeige anmeldet (Reihenfolge = Reihenfolge im Menü
 * „Ansicht hinzufügen“). Sie liegen noch im Ordner der Anzeige, weil die Ordner erst später nach
 * Modulen geordnet werden; maßgeblich für die Herkunft ist `app`.
 */
export const TURNIER_SZENEN = [
  anbieter({
    art: "live_ranking",
    app: "turniere",
    icon: Radio,
    idStamm: "live-wertung",
    neu: (basis) => ({
      ...basis,
      kind: "live_ranking",
      competition_ids: [],
      class_ids: [],
      rows: 10,
      show_running: true,
      show_aborted: false,
    }),
    vollstaendig: (szene) => ({
      ...szene,
      title: szene.title ?? null,
      competition_ids: szene.competition_ids ?? [],
      class_ids: szene.class_ids ?? [],
    }),
    Optionen: LiveOptionen,
    Darstellung: LiveWertung,
  }),
  anbieter({
    art: "startlist",
    app: "turniere",
    icon: ListOrdered,
    idStamm: "startliste",
    neu: (basis) => ({
      ...basis,
      seconds: 15,
      kind: "startlist",
      competition_ids: [],
      range_ids: [],
      rows: 12,
      include_finished: false,
    }),
    vollstaendig: (szene) => ({
      ...szene,
      title: szene.title ?? null,
      competition_ids: szene.competition_ids ?? [],
      range_ids: szene.range_ids ?? [],
    }),
    Optionen: StartlistenOptionen,
    Darstellung: StartlistenSzene,
  }),
  anbieter({
    art: "winners",
    app: "turniere",
    icon: Medal,
    idStamm: "siegerliste",
    neu: (basis) => ({
      ...basis,
      kind: "winners",
      competition_ids: [],
      class_ids: [],
      top: 3,
      include_provisional: true,
      show_aborted: false,
    }),
    vollstaendig: (szene) => ({
      ...szene,
      title: szene.title ?? null,
      competition_ids: szene.competition_ids ?? [],
      class_ids: szene.class_ids ?? [],
    }),
    Optionen: SiegerOptionen,
    Darstellung: Siegerliste,
  }),
  anbieter({
    art: "range",
    app: "turniere",
    icon: LayoutGrid,
    idStamm: "stand",
    neu: (basis, { standId }) => ({
      ...basis,
      kind: "range",
      range_id: standId ?? "",
      next_count: 4,
      show_procedure: true,
    }),
    vollstaendig: (szene) => ({ ...szene, title: szene.title ?? null }),
    unvollstaendig: (szene) => !szene.range_id,
    Optionen: StandOptionen,
    Darstellung: StandAnzeige,
  }),
];
